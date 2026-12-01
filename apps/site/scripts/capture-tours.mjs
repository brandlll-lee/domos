import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";
import { tourScenes } from "../src/tour-scenes.ts";

const run = promisify(execFile);
const binary = process.argv[2] ?? "agent-browser";
const selected = new Set(process.argv.slice(3));
const session = "domos-tour-capture";
const cli = (...args) => run(binary, ["--session", session, ...args]);
const output = fileURLToPath(new URL("../public/tours/", import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), "domos-tour-"));
assert(
  !relative(await realpath(tmpdir()), await realpath(temporary)).startsWith(
    "..",
  ),
);
await mkdir(output, { recursive: true });
await cli("open", "about:blank");
const { stdout } = await cli("--json", "get", "cdp-url");
const browser = await chromium.connectOverCDP(JSON.parse(stdout).data.cdpUrl);
const page = browser.contexts()[0].pages()[0];
assert(page);
const cdp = await page.context().newCDPSession(page);
await page.addInitScript(() => {
  Math.random = () => 0.75;
  window.captureReady = false;
  window.captureDone = false;
  window.capturePlaying = false;
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.type === "domos-demo-ready") {
      window.captureReady = true;
      if (window.capturePlaying)
        window.postMessage(
          {
            type: "domos-demo",
            action: "visibility",
            visible: true,
            autoplay: true,
          },
          location.origin,
        );
    }
    if (event.data?.type === "domos-demo-complete") window.captureDone = true;
  });
});
try {
  for (const language of ["zh-CN", "en"]) {
    for (const [layout, viewport] of Object.entries({
      desktop: { width: 1024, height: 604 },
      mobile: { width: 520, height: 520 },
    })) {
      await page.setViewportSize(viewport);
      for (const scene of tourScenes) {
        const name = `${language}-${layout}-${scene.id}`;
        if (selected.size && !selected.has(name)) continue;
        const errors = [];
        const onError = (error) => errors.push(error.message);
        page.on("pageerror", onError);
        await page.goto("about:blank");
        await cdp.send("Storage.clearDataForOrigin", {
          origin: "http://127.0.0.1:4180",
          storageTypes: "local_storage,indexeddb",
        });
        await page.goto(
          `http://127.0.0.1:4180/preview.html?tour=${scene.id}&lang=${language}`,
        );
        await page.waitForFunction(() => window.captureReady);
        if (scene.id === "files")
          assert.equal(
            await page
              .locator('[contenteditable="true"][role="textbox"]')
              .innerText(),
            "",
          );
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(
            Array.from(document.images, (image) =>
              image.decode().catch(() => {}),
            ),
          );
        });
        const poster = join(temporary, `${name}.png`);
        const framesDirectory = join(temporary, name);
        await mkdir(framesDirectory);
        await page.screenshot({ path: poster });
        const frames = [];
        const writes = [];
        const capture = ({ data, metadata, sessionId }) => {
          const file = `${String(frames.length).padStart(6, "0")}.jpg`;
          frames.push({ file, time: metadata.timestamp });
          writes.push(
            writeFile(join(framesDirectory, file), Buffer.from(data, "base64")),
          );
          void cdp.send("Page.screencastFrameAck", { sessionId });
        };
        cdp.on("Page.screencastFrame", capture);
        await cdp.send("Page.startScreencast", {
          format: "jpeg",
          quality: 100,
          everyNthFrame: 1,
        });
        await page.evaluate(() => {
          window.capturePlaying = true;
          window.postMessage(
            {
              type: "domos-demo",
              action: "visibility",
              visible: true,
              autoplay: true,
            },
            location.origin,
          );
        });
        await page.waitForFunction(
          () =>
            window.captureDone ||
            document.documentElement.dataset.demoStep === "error",
          undefined,
          { timeout: 90_000 },
        );
        assert.equal(
          await page.locator("html").getAttribute("data-demo-step"),
          "complete",
          name,
        );
        await cdp.send("Page.stopScreencast");
        cdp.off("Page.screencastFrame", capture);
        await Promise.all(writes);
        assert(frames.length > 12, `${name}: missing animation frames`);
        assert.deepEqual(errors, [], name);
        page.off("pageerror", onError);
        const timeline = frames
          .flatMap((frame, index) => [
            `file '${frame.file}'`,
            `duration ${Math.max(0.001, (frames[index + 1]?.time ?? frame.time + 1 / 60) - frame.time)}`,
          ])
          .join("\n");
        const manifest = join(framesDirectory, "frames.ffconcat");
        await writeFile(
          manifest,
          `${timeline}\nfile '${frames.at(-1).file}'\n`,
        );
        await run("ffmpeg", [
          "-y",
          "-loglevel",
          "error",
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          manifest,
          "-vf",
          "fps=60,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p",
          "-c:v",
          "libx264",
          "-preset",
          "fast",
          "-crf",
          "18",
          "-color_range",
          "tv",
          "-colorspace",
          "bt709",
          "-color_primaries",
          "bt709",
          "-color_trc",
          "bt709",
          "-an",
          "-movflags",
          "+faststart",
          join(output, `${name}.mp4`),
        ]);
        await run("ffmpeg", [
          "-y",
          "-loglevel",
          "error",
          "-i",
          poster,
          "-c:v",
          "libwebp",
          "-lossless",
          "1",
          join(output, `${name}.webp`),
        ]);
        console.log(`Captured ${name}: ${frames.length} source frames`);
        assert.equal(relative(temporary, framesDirectory), name);
        await rm(framesDirectory, { recursive: true });
      }
    }
  }
} finally {
  await browser.close();
  await cli("close").catch(() => {});
  await rm(temporary, { recursive: true, force: true });
}
