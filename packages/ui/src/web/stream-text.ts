import { useEffect, useRef, useState } from "react";

export function advanceText(
  shown: number,
  velocity: number,
  target: number,
  seconds: number,
) {
  if (shown >= target) return { shown: target, velocity: 0 };
  velocity += (Math.min(2000, (target - shown) / 0.16) - velocity) * 0.15;
  shown = Math.min(target, shown + velocity * Math.min(0.05, seconds));
  return target - shown < 0.001
    ? { shown: target, velocity: 0 }
    : { shown, velocity };
}

export function useStreamText(text: string, streaming: boolean) {
  const [shown, setShown] = useState(text);
  const previous = useRef(text);
  const cursor = useRef({ shown: text.length, velocity: 0, emittedAt: 0 });

  useEffect(() => {
    const append = text.startsWith(previous.current);
    previous.current = text;
    let frame = 0;
    let lastFrame = performance.now();
    const finish = () => {
      cancelAnimationFrame(frame);
      cursor.current = { shown: text.length, velocity: 0, emittedAt: 0 };
      setShown(text);
    };
    if (!streaming || !append || document.hidden) {
      finish();
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) {
      finish();
      return;
    }
    const advance = (now: number) => {
      const next = advanceText(
        cursor.current.shown,
        cursor.current.velocity,
        text.length,
        (now - lastFrame) / 1000,
      );
      lastFrame = now;
      Object.assign(cursor.current, next);
      if (next.shown === text.length) {
        finish();
        return;
      }
      if (now - cursor.current.emittedAt >= 40) {
        let end = Math.floor(next.shown);
        const last = text.charCodeAt(end - 1);
        if (last >= 0xd800 && last <= 0xdbff) end--;
        setShown(text.slice(0, end));
        cursor.current.emittedAt = now;
      }
      frame = requestAnimationFrame(advance);
    };
    const visibility = () => {
      if (document.hidden || reduced.matches) finish();
    };
    if (cursor.current.shown < text.length)
      frame = requestAnimationFrame(advance);
    reduced.addEventListener("change", visibility);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", visibility);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [text, streaming]);

  return streaming && text.startsWith(shown) ? shown : text;
}
