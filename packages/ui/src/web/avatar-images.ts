import { useEffect, useSyncExternalStore } from "react";

const images = new Map<
  string,
  {
    status: "loading" | "ready" | "failed";
    done: Promise<void>;
    pending: boolean;
  }
>();
const listeners = new Set<() => void>();
const readers = new Map<string, number>();

function trimImages() {
  let idle = [...images].filter(
    ([url, entry]) => !entry.pending && !readers.has(url),
  ).length;
  for (const [url, entry] of images) {
    if (idle <= 128) break;
    if (entry.pending || readers.has(url)) continue;
    images.delete(url);
    idle--;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const avatarImageStatus = (url: string) => images.get(url)?.status;

export function prepareAvatarImages(urls: readonly string[]) {
  return Promise.all(
    urls.map((url) => {
      const pending = images.get(url);
      if (pending) {
        images.delete(url);
        images.set(url, pending);
        return pending.done.then(() => pending.status);
      }
      const image = new Image();
      // Chromium can defer low-priority images behind long-lived workspace streams.
      image.fetchPriority = "high";
      image.src = url;
      const entry: NonNullable<ReturnType<typeof images.get>> = {
        status: "loading",
        pending: true,
        done: new Promise<void>((resolve) => {
          const page = globalThis.document;
          let timer = window.setTimeout(expire, 15_000);
          function expire() {
            if (page?.hidden) page.addEventListener("visibilitychange", resume);
            else finish("failed");
          }
          function resume() {
            if (page?.hidden) return;
            page?.removeEventListener("visibilitychange", resume);
            timer = window.setTimeout(expire, 15_000);
          }
          function finish(status: "ready" | "failed") {
            if (entry.status === "ready" || images.get(url) !== entry) return;
            window.clearTimeout(timer);
            page?.removeEventListener("visibilitychange", resume);
            images.delete(url);
            images.set(url, entry);
            settle(status);
            resolve();
          }
          void image.decode().then(
            () => {
              entry.pending = false;
              finish("ready");
              trimImages();
            },
            () => {
              entry.pending = false;
              finish("failed");
              trimImages();
            },
          );
        }),
      };
      function settle(status: "ready" | "failed") {
        entry.status = status;
        for (const listener of listeners) listener();
      }
      images.set(url, entry);
      return entry.done.then(() => entry.status);
    }),
  );
}

export function retryAvatarImages(urls: readonly string[]) {
  for (const url of urls)
    if (avatarImageStatus(url) === "failed") images.delete(url);
  const pending = prepareAvatarImages(urls);
  for (const listener of listeners) listener();
  return pending;
}

export function useAvatarImages(urls: readonly string[]) {
  const status = useSyncExternalStore(
    subscribe,
    () => {
      if (
        urls.some((url) => {
          const current = avatarImageStatus(url);
          return !current || current === "loading";
        })
      )
        return "loading";
      return urls.some((url) => avatarImageStatus(url) === "failed")
        ? "failed"
        : "ready";
    },
    () => "ready",
  );
  useEffect(() => {
    for (const url of urls) readers.set(url, (readers.get(url) ?? 0) + 1);
    void prepareAvatarImages(urls);
    return () => {
      for (const url of urls) {
        const count = (readers.get(url) ?? 1) - 1;
        if (count) readers.set(url, count);
        else readers.delete(url);
      }
      trimImages();
    };
  }, [urls]);
  return status;
}
