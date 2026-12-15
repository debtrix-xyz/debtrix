"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    __cxMotion?: boolean;
  }
}

/*
 * Reveal-on-scroll and the portal entrances. Elements are hidden only under html.js (set before paint by MOTION_BOOT) and shown
 * here; a fallback timer shows everything if an observer never fires.
 */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    window.__cxMotion = true;
    const root = document.documentElement;
    if (!root.classList.contains("js")) return;
    const show = (el: Element) => el.classList.add("on");
    requestAnimationFrame(() => document.querySelectorAll(".cx-rise").forEach(show));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            show(e.target);
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    const watch = () => {
      document.querySelectorAll("[data-reveal]:not(.on),[data-rule]:not(.on)").forEach((el) => io.observe(el));
      document.querySelectorAll(".cx-rise:not(.on)").forEach(show);
    };
    watch();
    // Content that arrives later (live data) is picked up too.
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    const fallback = setTimeout(() => document.querySelectorAll("[data-reveal],[data-rule],.cx-rise").forEach(show), 2500);
    return () => {
      io.disconnect();
      mo.disconnect();
      clearTimeout(fallback);
    };
  }, [path]);
  return null;
}
