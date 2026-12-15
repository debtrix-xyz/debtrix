"use client";

import { useEffect } from "react";

/*
 * Inertial page scroll (Lenis, MIT), as on the UI reference. Loaded after hydration, skipped under reduced motion and on touch
 * input (native scrolling there). Native scroll positions and anchors keep working; nothing depends on it.
 */
export function SmoothScroll() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(pointer: coarse)").matches) return;
    let raf = 0;
    let stop = false;
    let lenis: { raf: (t: number) => void; destroy: () => void } | null = null;
    void import("lenis").then(({ default: Lenis }) => {
      if (stop) return;
      lenis = new Lenis({ duration: 1.1, easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)) });
      const loop = (t: number) => {
        lenis?.raf(t);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      lenis?.destroy();
    };
  }, []);
  return null;
}
