import { execFileSync } from "node:child_process";
import { afterEach, expect, test, vi } from "vitest";
import {
  avatarImageStatus,
  prepareAvatarImages,
  retryAvatarImages,
  useAvatarImages,
} from "../src/web/avatar-images.ts";

const effects = vi.hoisted(() => [] as (() => undefined | (() => void))[]);
vi.mock("react", () => ({
  useEffect: (effect: () => undefined | (() => void)) => effects.push(effect),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) =>
    snapshot(),
}));

test("avatar decoders retain their image until decoding settles", () => {
  execFileSync(
    process.execPath,
    [
      "--expose-gc",
      "--input-type=module",
      "-e",
      `
        import assert from "node:assert/strict";
        const { prepareAvatarImages } = await import(${JSON.stringify(new URL("../src/web/avatar-images.ts", import.meta.url).href)});
        let finish;
        let image;
        globalThis.window = globalThis;
        globalThis.Image = class {
          constructor() { image = new WeakRef(this); }
          decode() { return new Promise(resolve => { finish = resolve; }); }
        };
        const pending = prepareAvatarImages(["/decoding"]);
        async function collect() {
          for (let i = 0; i < 3; i++) {
            await new Promise(setImmediate);
            globalThis.gc();
          }
        }
        await collect();
        assert.ok(image.deref(), "A decoding image must remain alive");
        finish();
        await pending;
        await collect();
        assert.equal(image.deref(), undefined, "A decoded image must be reclaimable");
      `,
    ],
    { stdio: "pipe" },
  );
});

test("idle avatar reads stay bounded while a slow decode can still finish", async () => {
  vi.stubGlobal("window", globalThis);
  const slow = Promise.withResolvers<void>();
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decode() {
        return this.src === "/bounded/slow" ? slow.promise : Promise.resolve();
      }
    },
  );
  const pending = prepareAvatarImages(["/bounded/slow"]);
  const urls = Array.from({ length: 160 }, (_, i) => `/bounded/${i}`);
  expect(await prepareAvatarImages(urls)).toEqual(urls.map(() => "ready"));
  expect(avatarImageStatus("/bounded/0")).toBeUndefined();
  expect(avatarImageStatus("/bounded/159")).toBe("ready");
  expect(avatarImageStatus("/bounded/slow")).toBe("loading");
  slow.resolve();
  await pending;
  expect(avatarImageStatus("/bounded/slow")).toBe("ready");
});

test("mounted avatars survive cache pressure and become reclaimable on unmount", async () => {
  vi.stubGlobal("window", globalThis);
  let failed = false;
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decode() {
        if (this.src === "/mounted/avatar" && !failed) {
          failed = true;
          return Promise.reject(new Error("Temporary read failure"));
        }
        return Promise.resolve();
      }
    },
  );
  useAvatarImages(["/mounted/avatar"]);
  const unmount = effects.pop()?.();
  await prepareAvatarImages(["/mounted/avatar"]);
  await retryAvatarImages(["/mounted/avatar"]);
  await prepareAvatarImages(
    Array.from({ length: 160 }, (_, i) => `/mounted/${i}`),
  );
  expect(avatarImageStatus("/mounted/avatar")).toBe("ready");
  unmount?.();
  await prepareAvatarImages(
    Array.from({ length: 160 }, (_, i) => `/released/${i}`),
  );
  expect(avatarImageStatus("/mounted/avatar")).toBeUndefined();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("hidden pages resume the decode deadline when visible", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const document = Object.assign(new EventTarget(), { hidden: true });
  vi.stubGlobal("document", document);
  const decode = Promise.withResolvers<void>();
  vi.stubGlobal(
    "Image",
    class {
      decode() {
        return decode.promise;
      }
    },
  );
  const pending = prepareAvatarImages(["/hidden/avatar"]);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(avatarImageStatus("/hidden/avatar")).toBe("loading");
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(14_999);
  expect(avatarImageStatus("/hidden/avatar")).toBe("loading");
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(avatarImageStatus("/hidden/avatar")).toBe("failed");
  decode.resolve();
  await Promise.resolve();
  expect(avatarImageStatus("/hidden/avatar")).toBe("ready");
  expect(vi.getTimerCount()).toBe(0);
});

test("avatar preparation shares reads, bounds waits and retries failed images", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const reads: {
    src: string;
    decode: ReturnType<typeof Promise.withResolvers<void>>;
  }[] = [];
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      pending = Promise.withResolvers<void>();
      constructor() {
        reads.push({
          get src() {
            return image.src;
          },
          decode: this.pending,
        });
        const image = this;
      }
      decode() {
        return this.pending.promise;
      }
    },
  );
  const first = prepareAvatarImages(["/audit/ready", "/audit/slow"]);
  const shared = prepareAvatarImages(["/audit/ready"]);
  expect(reads).toHaveLength(2);
  reads[0]?.decode.resolve();
  await shared;
  expect(avatarImageStatus("/audit/ready")).toBe("ready");
  await vi.advanceTimersByTimeAsync(15_000);
  await first;
  expect(avatarImageStatus("/audit/slow")).toBe("failed");
  expect(reads[1]?.src).toBe("/audit/slow");
  reads[1]?.decode.resolve();
  await Promise.resolve();
  expect(avatarImageStatus("/audit/slow")).toBe("ready");
  reads[0]?.decode.reject(new Error("Already decoded"));
  const failed = prepareAvatarImages(["/audit/failed"]);
  reads[2]?.decode.reject(new Error("Image unavailable"));
  await failed;
  expect(avatarImageStatus("/audit/failed")).toBe("failed");
  const retried = retryAvatarImages(["/audit/ready", "/audit/failed"]);
  expect(reads).toHaveLength(4);
  reads[3]?.decode.resolve();
  await retried;
  reads[1]?.decode.resolve();
  await Promise.resolve();
  expect(avatarImageStatus("/audit/failed")).toBe("ready");
  expect(vi.getTimerCount()).toBe(0);
});
