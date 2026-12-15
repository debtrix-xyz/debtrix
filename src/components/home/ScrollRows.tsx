"use client";

import { useEffect, useRef } from "react";

/*
 * Two rows of names that slide in opposite directions as the page scrolls (UI reference). Under reduced motion they stay put.
 */
export function ScrollRows({ a, b }: { a: React.ReactNode[]; b: React.ReactNode[] }) {
  const box = useRef<HTMLDivElement>(null);
  const r1 = useRef<HTMLDivElement>(null);
  const r2 = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const tick = () => {
      raf = 0;
      const el = box.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const k = (window.innerHeight - rect.top) / (window.innerHeight + rect.height); // 0..1 while crossing the viewport
      const x = (Math.max(0, Math.min(1, k)) - 0.5) * 260;
      if (r1.current) r1.current.style.transform = `translate3d(${-120 - x}px,0,0)`;
      if (r2.current) r2.current.style.transform = `translate3d(${-260 + x}px,0,0)`;
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    tick();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div ref={box} className="dx-rows" data-testid="scroll-rows">
      <div ref={r1} className="dx-row">
        {[...a, ...a].map((n, i) => (
          <span key={i} aria-hidden={i >= a.length ? true : undefined}>
            {n}
          </span>
        ))}
      </div>
      <div ref={r2} className="dx-row">
        {[...b, ...b].map((n, i) => (
          <span key={i} aria-hidden={i >= b.length ? true : undefined}>
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}
