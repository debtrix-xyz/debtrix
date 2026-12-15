"use client";

import { useEffect, useRef } from "react";

/*
 * Hero art, drawn for this site with three.js: a block of collateral made of small cubes. Cubes on one face loosen, drift out
 * and fade (a position being liquidated), then return to the block; the whole block turns slowly and leans toward the pointer.
 * Loaded only when the hero is on screen, paused off screen and in a hidden tab; under reduced motion one still frame is drawn.
 * Without JS or WebGL the still image under the canvas stays.
 */
export function VoxelField() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let dispose: (() => void) | null = null;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || dispose || cancelled) return;
        void start(el).then((d) => {
          if (cancelled) d();
          else dispose = d;
        });
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      dispose?.();
    };
  }, []);
  return (
    <div ref={host} className="dx-voxel" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hero-voxel.webp" alt="" width={663} height={974} decoding="async" />
    </div>
  );
}

async function start(el: HTMLDivElement): Promise<() => void> {
  const THREE = await import("three");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer: import("three").WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    return () => {};
  }
  const canvas = renderer.domElement;
  el.prepend(canvas);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  camera.position.set(0, 0, 58);
  scene.fog = new THREE.Fog(0x000000, 50, 78);

  // Block of cells inside a rounded, uneven volume.
  type Cell = { home: import("three").Vector3; dir: import("three").Vector3; loose: boolean; phase: number; speed: number; size: number; tone: number };
  const cells: Cell[] = [];
  const rnd = mulberry(7);
  const N = 9;
  for (let x = -N; x <= N; x++)
    for (let y = -N; y <= N; y++)
      for (let z = -N; z <= N; z++) {
        const r = Math.sqrt((x / 1.15) ** 2 + (y / 0.85) ** 2 + z ** 2);
        const edge = N - 1.5 + rnd() * 2.4;
        if (r > edge || r < edge - 2.2) continue; // a shell: only the surface is visible anyway
        if (rnd() < 0.42) continue; // a porous block, not a wall
        const home = new THREE.Vector3(x, y, z).multiplyScalar(1.02);
        const loose = x > 2 && y < 3 && rnd() < 0.55;
        const dir = new THREE.Vector3(1.2 + rnd() * 1.4, -0.6 + rnd() * 1.6, rnd() - 0.4).normalize();
        cells.push({ home, dir, loose, phase: rnd(), speed: 0.05 + rnd() * 0.07, size: loose ? 0.35 + rnd() * 0.3 : 0.5 + rnd() * 0.22, tone: rnd() });
      }
  // Free particles already out in the field.
  for (let i = 0; i < 420; i++) {
    const home = new THREE.Vector3(4 + rnd() * 6, -6 + rnd() * 14, -6 + rnd() * 12);
    const dir = new THREE.Vector3(1 + rnd(), -0.5 + rnd(), rnd() - 0.5).normalize();
    cells.push({ home, dir, loose: true, phase: rnd(), speed: 0.03 + rnd() * 0.05, size: 0.18 + rnd() * 0.3, tone: rnd() });
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.1, transparent: true });
  const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
  const lime = new THREE.Color("#ccff00");
  const pale = new THREE.Color("#f2ffc4");
  const deep = new THREE.Color("#3d5200");
  const c = new THREE.Color();
  cells.forEach((cell, i) => {
    c.copy(cell.tone < 0.45 ? deep : lime).lerp(pale, cell.loose ? cell.tone * 0.6 : cell.tone * 0.25);
    mesh.setColorAt(i, c);
  });
  const group = new THREE.Group();
  group.add(mesh);
  group.rotation.set(0.35, -0.6, 0.08);
  scene.add(group);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-20, 30, 40);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xccff00, 1.2);
  rim.position.set(30, -10, -20);
  scene.add(rim);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const e = new THREE.Euler();
  const pointer = { x: 0, y: 0 };
  const onMove = (ev: PointerEvent) => {
    pointer.x = ev.clientX / window.innerWidth - 0.5;
    pointer.y = ev.clientY / window.innerHeight - 0.5;
  };
  window.addEventListener("pointermove", onMove, { passive: true });

  function layout(t: number) {
    cells.forEach((cell, i) => {
      let k = 0;
      if (cell.loose) {
        const life = (t * cell.speed + cell.phase) % 1; // 0..1 cycle: rest, leave, return
        k = life < 0.35 ? 0 : life < 0.85 ? (life - 0.35) / 0.5 : 1 - (life - 0.85) / 0.15;
        k = k * k * (3 - 2 * k);
      }
      p.copy(cell.home).addScaledVector(cell.dir, k * 14);
      e.set(k * 2.2 + cell.phase, k * 1.7, 0);
      q.setFromEuler(e);
      const sz = cell.size * (1 - k * 0.55);
      s.set(sz, sz, sz);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  function size() {
    const w = el.clientWidth || 1;
    const h = el.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  size();
  const ro = new ResizeObserver(size);
  ro.observe(el);

  let raf = 0;
  let visible = true;
  const t0 = performance.now();
  const frame = () => {
    const t = (performance.now() - t0) / 1000;
    layout(t);
    group.rotation.y = -0.6 + t * 0.06 + pointer.x * 0.25;
    group.rotation.x = 0.35 + pointer.y * 0.18;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver((en) => {
    visible = en.some((x) => x.isIntersecting);
    run();
  });
  io.observe(el);
  const run = () => {
    cancelAnimationFrame(raf);
    if (!reduced && visible && document.visibilityState === "visible") raf = requestAnimationFrame(frame);
  };
  document.addEventListener("visibilitychange", run);
  layout(reduced ? 6 : 0);
  renderer.render(scene, camera);
  canvas.classList.add("on");
  run();
  return () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    document.removeEventListener("visibilitychange", run);
    window.removeEventListener("pointermove", onMove);
    geo.dispose();
    mat.dispose();
    renderer.dispose();
    canvas.remove();
  };
}

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
