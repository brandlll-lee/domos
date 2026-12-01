import { Tabs } from "@domos/ui/tabs";
import { BrainIcon } from "@phosphor-icons/react/dist/csr/Brain";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { DesktopIcon } from "@phosphor-icons/react/dist/csr/Desktop";
import { FilesIcon } from "@phosphor-icons/react/dist/csr/Files";
import { GlobeIcon } from "@phosphor-icons/react/dist/csr/Globe";
import { RobotIcon } from "@phosphor-icons/react/dist/csr/Robot";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/csr/UsersThree";
import { useEffect, useRef, useState } from "react";
import { copy, useLanguage } from "./language.ts";
import { type TourScene, tourScenes } from "./tour-scenes.ts";

const icons = [
  RobotIcon,
  DesktopIcon,
  GlobeIcon,
  FilesIcon,
  BrainIcon,
  UsersThreeIcon,
  ClockIcon,
];

function TourVideo({
  source,
  visible,
  reduced,
  onEnded,
}: {
  source: string;
  visible: boolean;
  reduced: boolean;
  onEnded: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (visible && !reduced) void video.play().catch(() => {});
    else video.pause();
  }, [visible, reduced]);
  useEffect(() => {
    const video = ref.current;
    return () => {
      if (!video) return;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, []);
  return (
    <div className="tour-screen" data-ready={ready}>
      <video
        ref={ref}
        src={`${source}.mp4`}
        poster={`${source}.webp`}
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        disableRemotePlayback
        tabIndex={-1}
        aria-label={copy("Domos 功能演示")}
        onLoadedData={() => setReady(true)}
        onEnded={onEnded}
      />
    </div>
  );
}

export function FeatureTour() {
  const language = useLanguage();
  const [selected, setSelected] = useState<TourScene>(tourScenes[0]);
  const [scene, setScene] = useState(selected);
  const [visible, setVisible] = useState(false);
  const [activated, setActivated] = useState(false);
  const [manual, setManual] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [mobile, setMobile] = useState(false);
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const source = `/tours/${language}-${mobile ? "mobile" : "desktop"}-${scene.id}`;

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const screen = matchMedia("(max-width: 767px)");
    const update = () => {
      setReduced(motion.matches);
      setMobile(screen.matches);
    };
    update();
    motion.addEventListener("change", update);
    screen.addEventListener("change", update);
    return () => {
      motion.removeEventListener("change", update);
      screen.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    if (location.hash === "#features")
      element.scrollIntoView({ behavior: "instant" });
    const observer = new IntersectionObserver(
      ([entry]) => {
        const shown = Boolean(entry?.isIntersecting) && !document.hidden;
        setVisible(shown);
        if (shown) setActivated(true);
      },
      { threshold: 0.15 },
    );
    const update = () => {
      const shown =
        !document.hidden &&
        element.getBoundingClientRect().bottom > 0 &&
        element.getBoundingClientRect().top < innerHeight;
      setVisible(shown);
      if (shown) setActivated(true);
    };
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    if (scene === selected) return;
    if (reduced || !body.current) {
      setScene(selected);
      return;
    }
    const animation = body.current.animate(
      [
        { opacity: 1, transform: "translateX(0)" },
        { opacity: 0, transform: "translateX(-12px)" },
      ],
      { duration: 180, easing: "ease-out", fill: "forwards" },
    );
    animation.onfinish = () => {
      setScene(selected);
      animation.cancel();
    };
    return () => animation.cancel();
  }, [selected, scene, reduced]);

  return (
    <section id="features" className="feature-tour wrap" ref={root}>
      <h2>{copy("你的 Agent，接上你的工作。")}</h2>
      <Tabs.Root
        value={selected.id}
        onValueChange={(value) => {
          const next = tourScenes.find((item) => item.id === value);
          if (next) {
            setManual(true);
            setSelected(next);
          }
        }}
      >
        <div className="tour-tabs-scroll">
          <Tabs.List className="tour-tabs" aria-label={copy("Domos 核心功能")}>
            {tourScenes.map((item, index) => {
              const Icon = icons[index] ?? RobotIcon;
              return (
                <Tabs.Tab
                  key={item.id}
                  value={item.id}
                  id={`tour-tab-${item.id}`}
                  aria-controls="tour-panel"
                  className="tour-tab"
                  onClick={() => setManual(true)}
                >
                  <Icon size={15} />
                  {copy(item.label)}
                </Tabs.Tab>
              );
            })}
            <Tabs.Indicator className="tour-tab-indicator" />
          </Tabs.List>
        </div>
        <div
          id="tour-panel"
          role="tabpanel"
          aria-labelledby={`tour-tab-${scene.id}`}
          className="tour-body"
          ref={body}
        >
          <div className="tour-copy" key={scene.id}>
            <h3>{copy(scene.title)}</h3>
            <p>{copy(scene.description)}</p>
          </div>
          <div className="tour-stage">
            {activated && (
              <TourVideo
                key={source}
                source={source}
                visible={visible}
                reduced={reduced}
                onEnded={() => {
                  if (!manual && !reduced && visible)
                    setSelected(
                      tourScenes[
                        (tourScenes.indexOf(scene) + 1) % tourScenes.length
                      ] ?? tourScenes[0],
                    );
                }}
              />
            )}
          </div>
        </div>
      </Tabs.Root>
    </section>
  );
}
