import { useEffect, useRef, type ReactNode } from "react";

/**
 * Ambient pointer-reactive background layer.
 * Updates CSS custom properties directly on the DOM node inside rAF
 * for smooth 60fps hover feedback across the whole page with zero React re-renders.
 */
export function InteractiveCursorField({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let rafId = 0;
    let latestX = -999;
    let latestY = -999;

    const flush = () => {
      el.style.setProperty("--cc-page-x", `${latestX}px`);
      el.style.setProperty("--cc-page-y", `${latestY}px`);
      rafId = 0;
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const rect = el.getBoundingClientRect();
      latestX = e.clientX - rect.left;
      latestY = e.clientY - rect.top;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handleLeave = () => {
      latestX = -999;
      latestY = -999;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    el.addEventListener("pointermove", handleMove, { passive: true });
    el.addEventListener("pointerleave", handleLeave, { passive: true });
    return () => {
      el.removeEventListener("pointermove", handleMove);
      el.removeEventListener("pointerleave", handleLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative overflow-x-clip">
      <div
        aria-hidden="true"
        className="cc-page-cursor-glow pointer-events-none absolute inset-0 z-0 transition-opacity duration-300"
      />
      <div
        aria-hidden="true"
        className="cc-page-cursor-grid pointer-events-none absolute inset-0 z-0 opacity-75"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
