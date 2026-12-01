import { tourScenes } from "../tour-scenes.ts";

const currentTour = () =>
  tourScenes.find(
    (scene) => scene.id === new URLSearchParams(location.search).get("tour"),
  );
export let tour = currentTour();
export function readTour() {
  tour = currentTour();
}

let visible = parent === window;
const visibility = new EventTarget();

export function setPlaybackVisible(value: boolean) {
  if (value === visible) return;
  visible = value;
  document.documentElement.dataset.demoPlaying = String(value);
  visibility.dispatchEvent(new Event("change"));
}

export function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let remaining = ms;
    let started = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      clearTimeout(timer);
      visibility.removeEventListener("change", update);
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      reject(signal.reason);
    };
    const update = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        remaining -= performance.now() - started;
        timer = undefined;
      }
      if (!visible) return;
      started = performance.now();
      timer = setTimeout(
        () => {
          cleanup();
          resolve();
        },
        Math.max(0, remaining),
      );
    };
    visibility.addEventListener("change", update);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    else update();
  });
}

export function onElement(
  selector: string,
  action: (element: HTMLElement) => void,
) {
  const apply = () => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element?.getBoundingClientRect().width) return false;
    action(element);
    return true;
  };
  if (apply()) return () => {};
  const observer = new MutationObserver(() => {
    if (apply()) observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
