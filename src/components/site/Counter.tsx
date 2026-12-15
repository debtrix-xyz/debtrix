"use client";

import NumberFlow from "@number-flow/react";
import { useEffect, useRef, useState } from "react";

/*
 * A real number that rolls its digits into place when it comes into view (the reference's counter motion). The value is
 * rendered on the server too, so the number is there without JavaScript; with motion it starts from 0 once visible.
 */
export function Counter({ value, format, className = "", testid }: { value: number; format: Intl.NumberFormatOptions; className?: string; testid?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<number>(value);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return;
    setArmed(true);
    setShown(0);
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        requestAnimationFrame(() => setShown(value));
        io.disconnect();
      }
    });
    io.observe(el);
    const fallback = setTimeout(() => setShown(value), 2500);
    return () => {
      io.disconnect();
      clearTimeout(fallback);
    };
  }, [value]);
  return (
    <span ref={ref} className={className} data-testid={testid} data-value={value}>
      {armed ? (
        <NumberFlow value={shown} format={format as never} locales="en-US" transformTiming={{ duration: 900, easing: "cubic-bezier(0.2, 0, 0, 1)" }} spinTiming={{ duration: 900, easing: "cubic-bezier(0.2, 0, 0, 1)" }} />
      ) : (
        new Intl.NumberFormat("en-US", format).format(value)
      )}
    </span>
  );
}
