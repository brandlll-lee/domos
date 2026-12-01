import { expect, test } from "@playwright/test";

test("recorded dark surfaces retain their color in the browser", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?lang=en#features");
  const video = page.locator("#features video");
  await expect(video).toHaveJSProperty("readyState", 4);
  const pixel = await video.evaluate((element: HTMLVideoElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(element, 10, 10, 1, 1, 0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
  });
  for (const channel of pixel) {
    expect(channel).toBeGreaterThanOrEqual(8);
    expect(channel).toBeLessThanOrEqual(17);
  }
});

test("feature tour plays a display video and keeps the main demo interactive", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?lang=en#features");
  const tour = page.locator("#features");
  await expect(tour.locator("iframe")).toHaveCount(0);
  const video = tour.locator("video");
  await expect(video).toBeVisible();
  await expect(video).toHaveJSProperty("paused", false);
  await expect(video).toHaveJSProperty("readyState", 4);
  await expect(video).toHaveJSProperty("muted", true);
  await expect(video).toHaveJSProperty("controls", false);
  const bounds = await video.boundingBox();
  expect(bounds).not.toBeNull();
  if (bounds)
    await page.mouse.click(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
  await expect(video).toHaveJSProperty("paused", false);
  await video.evaluate((element: HTMLVideoElement) => {
    element.currentTime = element.duration - 0.2;
  });
  await expect(page.locator("#tour-tab-computers")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.locator("#tour-tab-memory").click();
  await expect(video).toHaveAttribute("src", /en-desktop-memory\.mp4$/);
  await expect(video).toHaveJSProperty("readyState", 4);
  await video.evaluate((element: HTMLVideoElement) => {
    element.currentTime = element.duration - 0.2;
  });
  await expect(video).toHaveJSProperty("ended", true);
  await expect(page.locator("#tour-tab-memory")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.locator("#product").scrollIntoViewIfNeeded();
  const input = page
    .frameLocator("#product iframe")
    .getByRole("textbox", { name: "Message", exact: true });
  await input.fill("A real interactive demo");
  await expect(input).toHaveText("A real interactive demo");
});

test("feature video pauses offscreen and resumes at its reading position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?lang=en#features");
  const video = page.locator("#features video");
  await expect(video).toHaveJSProperty("paused", false);
  await page.locator("#download").scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty("paused", true);
  const time = await video.evaluate(
    (element: HTMLVideoElement) => element.currentTime,
  );
  await page.waitForTimeout(300);
  expect(
    await video.evaluate((element: HTMLVideoElement) => element.currentTime),
  ).toBe(time);
  await page.locator("#features").scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty("paused", false);
  expect(
    await video.evaluate((element: HTMLVideoElement) => element.currentTime),
  ).toBeGreaterThanOrEqual(time);
});

test("a selection during video loading releases the previous media", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  let release = () => {};
  const loading = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/en-desktop-agents.mp4", async (route) => {
    await loading;
    await route.continue().catch(() => {});
  });
  const request = page.waitForRequest("**/en-desktop-agents.mp4");
  await page.goto("/?lang=en#features", { waitUntil: "domcontentloaded" });
  await request;
  const old = await page.locator("#features video").elementHandle();
  await page.locator("#tour-tab-memory").click();
  await expect(page.locator("#features video")).toHaveAttribute(
    "src",
    /en-desktop-memory\.mp4$/,
  );
  release();
  await expect(page.locator("#features video")).toHaveCount(1);
  expect(
    await old?.evaluate((element: HTMLVideoElement) => ({
      connected: element.isConnected,
      paused: element.paused,
      source: element.getAttribute("src"),
    })),
  ).toEqual({ connected: false, paused: true, source: null });
  await expect(page.locator(".tour-screen")).toHaveAttribute(
    "data-ready",
    "true",
  );
});

for (const language of ["zh-CN", "en"]) {
  for (const mobile of [false, true]) {
    test(`${language} ${mobile ? "phone" : "desktop"} loads only the selected display`, async ({
      page,
    }) => {
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      const requests: string[] = [];
      page.on("request", (request) => requests.push(request.url()));
      await page.goto(`/?lang=${language}#features`);
      const video = page.locator("#features video");
      for (const scene of [
        "agents",
        "computers",
        "execution",
        "files",
        "memory",
        "team",
        "routines",
      ]) {
        await page.locator(`#tour-tab-${scene}`).click();
        await expect(video).toHaveAttribute(
          "src",
          new RegExp(
            `${language}-${mobile ? "mobile" : "desktop"}-${scene}\\.mp4$`,
          ),
        );
        await expect(video).toHaveJSProperty("readyState", 4);
        await expect(video).toHaveJSProperty("paused", true);
        await expect(page.locator(".tour-screen")).toHaveAttribute(
          "data-ready",
          "true",
        );
      }
      expect(requests.some((url) => url.includes("preview.html"))).toBe(false);
      expect(
        requests.some(
          (url) =>
            /\/tours\/.*\.mp4$/.test(url) &&
            !url.includes(`${language}-${mobile ? "mobile" : "desktop"}-`),
        ),
      ).toBe(false);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(mobile ? 390 : 1440);
    });
  }
}
