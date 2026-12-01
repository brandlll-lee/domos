import { BotAvatar } from "@domos/ui/avatar";
import {
  characterColors,
  characterNames,
  characterSeed,
} from "@domos/ui/characters";
import { useEffect, useRef } from "react";
import { copy, currentLanguage } from "./language.ts";

const characters = Object.entries(characterNames)
  .filter(([shape]) => shape !== "heart")
  .map(([shape, name], index) => ({
    name,
    seed: characterSeed(
      shape as keyof typeof characterNames,
      characterColors[(index * 5) % characterColors.length]?.color,
    ),
  }));

function hop(body: Element) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const animation of body.getAnimations()) animation.cancel();
  body.animate(
    [
      { transform: "translateY(0) scale(1)", offset: 0 },
      {
        transform: "translateY(2px) scale(1.1, 0.86)",
        offset: 0.14,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      {
        transform: "translateY(-18px) scale(0.96, 1.04)",
        offset: 0.48,
        easing: "cubic-bezier(0.5, 0, 0.75, 0.3)",
      },
      {
        transform: "translateY(0) scale(1.08, 0.92)",
        offset: 0.8,
        easing: "ease-out",
      },
      { transform: "translateY(0) scale(1)", offset: 1 },
    ],
    { duration: 640 },
  );
}

export function RoofBots() {
  const root = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    const row = root.current;
    if (!row) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let timer: number | undefined;
    const bodies = Array.from(row.querySelectorAll(".roof-bounce"));
    const schedule = () => {
      clearTimeout(timer);
      if (!visible || document.hidden || reduced.matches) {
        for (const body of bodies)
          for (const animation of body.getAnimations()) animation.cancel();
        return;
      }
      timer = window.setTimeout(
        () => {
          const bounds = row.getBoundingClientRect();
          const candidates = bodies.filter((body) => {
            const rect = body.getBoundingClientRect();
            return rect.left >= bounds.left && rect.right <= bounds.right;
          });
          const body =
            candidates[Math.floor(Math.random() * candidates.length)];
          if (body) hop(body);
          schedule();
        },
        4000 + Math.random() * 4000,
      );
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      schedule();
    });
    observer.observe(row);
    reduced.addEventListener("change", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      reduced.removeEventListener("change", schedule);
      document.removeEventListener("visibilitychange", schedule);
      for (const body of bodies)
        for (const animation of body.getAnimations()) animation.cancel();
    };
  }, []);
  return (
    <fieldset
      ref={root}
      className="roof-bots"
      aria-label={copy("屋顶上的 Bot")}
    >
      {characters.map(({ name, seed }) => (
        <button
          className="roof-bot"
          key={seed}
          type="button"
          aria-label={
            currentLanguage() === "en" ? "Make this Bot jump" : `逗逗${name}`
          }
          title={currentLanguage() === "en" ? "Make this Bot jump" : name}
          onClick={(event) => {
            const body = event.currentTarget.firstElementChild;
            if (body) hop(body);
          }}
        >
          <span className="roof-bounce">
            <BotAvatar seed={seed} size="small" interactive />
          </span>
        </button>
      ))}
    </fieldset>
  );
}
