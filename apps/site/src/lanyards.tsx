import { type CSSProperties, useEffect, useRef } from "react";
import { copy, useLanguage } from "./language.ts";

export const badges = [
  {
    name: "Momo",
    role: "视觉设计师",
    agent: "Claude Code",
    color: "#ed88ac",
    image: "/badges/momo.webp",
  },
  {
    name: "Pip",
    role: "软件工程师",
    agent: "Codex",
    color: "#a38bea",
    image: "/badges/pip.webp",
  },
  {
    name: "Olive",
    role: "研究员",
    agent: "Pi",
    color: "#a4c65f",
    image: "/badges/olive.webp",
  },
  {
    name: "Nova",
    role: "产品经理",
    agent: "Cursor",
    color: "#70c7d5",
    image: "/badges/nova.webp",
  },
] as const;

export function Lanyards() {
  const language = useLanguage();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = root.current;
    if (!container) return;
    const animated = matchMedia(
      "(min-width: 1200px) and (prefers-reduced-motion: no-preference)",
    );
    let dispose: (() => void) | undefined;
    let generation = 0;
    const update = async () => {
      const current = ++generation;
      dispose?.();
      dispose = undefined;
      container.dataset.ready = "false";
      container.dataset.animating = "false";
      container.dataset.mode = animated.matches ? "loading" : "static";
      if (!animated.matches) return;
      try {
        const [{ mountLanyards }] = await Promise.all([
          import("./lanyard-motion.ts"),
          ...Array.from(container.querySelectorAll("img"), (image) =>
            image.decode(),
          ),
        ]);
        if (current !== generation) return;
        dispose = mountLanyards(container);
      } catch {
        if (current === generation) container.dataset.mode = "static";
      }
    };
    void update();
    animated.addEventListener("change", update);
    return () => {
      generation++;
      dispose?.();
      animated.removeEventListener("change", update);
    };
  }, []);
  return (
    <div className="hero-lanyards" ref={root} aria-hidden="true">
      <svg className="lanyard-straps" aria-hidden="true">
        {badges.map((badge) => (
          <path key={badge.name} stroke={badge.color} />
        ))}
      </svg>
      {badges.map((badge, index) => (
        <div
          className="lanyard-poster"
          key={badge.name}
          data-badge={index}
          style={{ "--badge-color": badge.color } as CSSProperties}
        >
          <img
            src={
              language === "en"
                ? badge.image.replace(".webp", "-en.webp")
                : badge.image
            }
            alt={`${badge.name} · ${copy(badge.role)} · ${badge.agent}`}
            width="512"
            height="720"
          />
        </div>
      ))}
    </div>
  );
}
