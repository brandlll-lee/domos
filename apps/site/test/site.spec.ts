import { expect, test } from "@playwright/test";
import { release } from "../src/release.ts";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0.75;
    localStorage.setItem("domos:site-language", "zh-CN");
  });
});

test("each agent exposes its sample model catalogue", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/preview.html?tour=agents&lang=zh-CN");
  for (const provider of [
    "codex",
    "claude",
    "opencode",
    "cursor",
    "pi",
    "antigravity",
  ]) {
    await page.getByRole("tab", { name: provider, exact: true }).click();
    await expect
      .poll(() => page.getByRole("option").count())
      .toBeGreaterThanOrEqual(8);
  }
});

test("language switches the page and display video and persists", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?lang=zh-CN#features");
  await expect(page).toHaveTitle("Domos｜开源的 Bot 协作空间");
  const description = page.locator('meta[name="description"]');
  const shareTitle = page.locator('meta[property="og:title"]');
  const shareDescription = page.locator('meta[property="og:description"]');
  const chineseDescription =
    "把你的 Codex、Claude Code、Grok、Cursor、OpenCode、Antigravity、Devin 等 AI Agent 带进 Domos，让 Bot 随时随地一起工作。";
  const englishTitle = "Domos — An Open-Source Workspace for Your Bots";
  const englishDescription =
    "Bring Codex, Claude Code, Grok, Cursor, OpenCode, Antigravity, Devin, and other AI agents into Domos. Let your bots work together, anytime, anywhere.";
  const initialHtml = await (await page.request.get("/")).text();
  expect(initialHtml).toContain("<title>Domos｜开源的 Bot 协作空间</title>");
  expect(initialHtml).toContain(
    `name="description" content="${chineseDescription}"`,
  );
  await expect(description).toHaveAttribute("content", chineseDescription);
  await expect(shareDescription).toHaveAttribute("content", chineseDescription);
  await page.getByRole("button", { name: "应用语言", exact: true }).click();
  await page.getByRole("menuitem", { name: "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle(englishTitle);
  await expect(shareTitle).toHaveAttribute("content", englishTitle);
  await expect(description).toHaveAttribute("content", englishDescription);
  await expect(shareDescription).toHaveAttribute("content", englishDescription);
  await expect(
    page.getByRole("heading", { name: "Your agents. All your work." }),
  ).toBeVisible();
  const video = page.locator("#features video");
  await expect(video).toHaveAttribute("src", /en-desktop-agents\.mp4$/);
  await page
    .locator("#features")
    .getByRole("tab", { name: "Memory", exact: true })
    .click();
  await expect(video).toHaveAttribute("src", /en-desktop-memory\.mp4$/);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle(englishTitle);
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitem", { name: "简体中文", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page).toHaveTitle("Domos｜开源的 Bot 协作空间");
  await expect(description).toHaveAttribute("content", chineseDescription);
  await expect(
    page.getByRole("heading", { name: "你的 Agent，接上你的工作。" }),
  ).toBeVisible();
});

test("preview retains a cached page and releases a discarded page", async ({
  page,
}) => {
  await page.goto("/preview.html?lang=zh-CN");
  await expect(page.locator(".workspace")).toBeVisible();
  await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await expect(page.locator(".workspace")).toBeVisible();
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect(page.locator("#root")).toBeEmpty();
  await page.goto("/preview.html?tour=agents&lang=zh-CN");
  await expect(page.getByRole("heading", { name: "选择模型" })).toBeVisible();
  await page.evaluate(() =>
    window.postMessage(
      {
        type: "domos-demo",
        action: "visibility",
        visible: true,
        autoplay: true,
      },
      location.origin,
    ),
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-demo-step",
    /models-/,
  );
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect(page.locator("#root")).toBeEmpty();
  await expect(page.locator(".demo-cursor")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute(
    "data-demo-step",
    "paused",
  );
});

test("offscreen product releases its view and restores the conversation draft", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?lang=zh-CN");
  await page.locator("#product").scrollIntoViewIfNeeded();
  const frame = page.frameLocator("#product iframe");
  const input = frame.getByRole("textbox", { name: "消息", exact: true });
  await input.fill("保留这条草稿");
  const origin = await frame
    .locator("html")
    .evaluate(() => performance.timeOrigin);
  await page.locator("#features").scrollIntoViewIfNeeded();
  await expect(frame.locator("#root")).toBeEmpty();
  await page.locator("#product").scrollIntoViewIfNeeded();
  await expect(input).toHaveText("保留这条草稿");
  expect(
    await frame.locator("html").evaluate(() => performance.timeOrigin),
  ).toBe(origin);
});

test("roof characters hop independently and keep the window still", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const roof = page.getByRole("group", { name: "屋顶上的 Bot" });
  const buttons = roof.getByRole("button");
  await expect(buttons).toHaveCount(14);
  await expect(roof.locator(".bot-avatar").first()).toHaveCSS("width", "28px");
  expect(
    await roof
      .locator(".character")
      .first()
      .evaluate((element) => element.getAnimations({ subtree: true }).length),
  ).toBe(0);
  const positions = await buttons.evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().left),
  );
  const start = Math.min(...positions);
  const spacing = (Math.max(...positions) - start) / 13;
  positions.forEach((left, index) => {
    expect(Math.abs(left - start - index * spacing)).toBeLessThan(1);
  });
  const windowTop = await page
    .locator(".product-window")
    .evaluate((element) => element.getBoundingClientRect().top);
  const first = buttons.first();
  await first.click();
  await expect
    .poll(() =>
      first
        .locator(".roof-bounce")
        .evaluate((element) => element.getAnimations().length),
    )
    .toBe(1);
  await expect
    .poll(() =>
      buttons
        .nth(1)
        .locator(".roof-bounce")
        .evaluate((element) => element.getAnimations().length),
    )
    .toBe(0);
  expect(
    await page
      .locator(".product-window")
      .evaluate((element) => element.getBoundingClientRect().top),
  ).toBe(windowTop);
  await expect
    .poll(() =>
      first
        .locator(".roof-bounce")
        .evaluate((element) => element.getAnimations().length),
    )
    .toBe(0);
  await first.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      first
        .locator(".roof-bounce")
        .evaluate((element) => element.getAnimations().length),
    )
    .toBe(1);
  await expect
    .poll(() =>
      first
        .locator(".roof-bounce")
        .evaluate((element) => element.getAnimations().length),
    )
    .toBe(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await first.press("Space");
  expect(
    await first
      .locator(".roof-bounce")
      .evaluate((element) => element.getAnimations().length),
  ).toBe(0);
  await page.setViewportSize({ width: 320, height: 844 });
  await buttons.last().focus();
  await expect(buttons.last()).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("roof motion pauses outside the viewport and with reduced motion", async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.classList.contains("roof-bounce"))
        this.setAttribute(
          "data-hops",
          String(Number(this.getAttribute("data-hops")) + 1),
        );
      return animate.apply(this, args);
    };
  });
  await page.goto("/");
  const roof = page.getByRole("group", { name: "屋顶上的 Bot" });
  await roof.scrollIntoViewIfNeeded();
  await expect(roof).toBeInViewport();
  await page.clock.fastForward(8100);
  await expect(roof.locator("[data-hops]")).toHaveCount(1);
  const hops = () =>
    roof
      .locator(".roof-bounce")
      .evaluateAll((elements) =>
        elements.reduce(
          (sum, element) => sum + Number(element.getAttribute("data-hops")),
          0,
        ),
      );
  const before = await hops();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.fastForward(16_000);
  expect(await hops()).toBe(before);
  await expect(roof.locator(".roof-bounce")).toHaveCount(14);
  expect(
    await roof.evaluate(
      (element) => element.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0);
  await page.locator("#download").scrollIntoViewIfNeeded();
  await expect(roof).not.toBeInViewport();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.fastForward(16_000);
  expect(await hops()).toBe(before);
});

test("hero badges keep the page usable", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page.locator(".hero-lanyards[data-mode='animated']"),
  ).toHaveCount(1);
  await expect(page.locator(".hero-lanyards canvas")).toHaveCount(0);
  await expect(page.locator(".hero-lanyards")).toHaveAttribute(
    "data-ready",
    "true",
  );
  for (const role of ["视觉设计师", "软件工程师", "研究员", "产品经理"]) {
    await expect(
      page.locator(`.lanyard-poster img[alt*='${role}']`),
    ).toHaveCount(1);
  }
  await expect
    .poll(async () => {
      await page.mouse.move(108, 250);
      await page.mouse.down();
      const dragging = await page
        .locator(".hero-lanyards")
        .getAttribute("data-dragging");
      if (dragging !== "true") await page.mouse.up();
      return dragging;
    })
    .toBe("true");
  await expect(page.locator(".hero-lanyards")).toHaveAttribute(
    "data-dragging",
    "true",
  );
  await page.mouse.move(180, 300, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".hero-lanyards")).toHaveAttribute(
    "data-dragging",
    "false",
  );
  await page.getByRole("link", { name: "下载 Windows 版" }).first().click();
  await expect(page).toHaveURL(/#download$/);
  await expect(page.locator(".hero-lanyards")).toHaveAttribute(
    "data-animating",
    "false",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".hero-lanyards")).toHaveAttribute(
    "data-mode",
    "static",
  );
  await expect(page.locator(".lanyard-poster")).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  expect(errors).toEqual([]);
});

test("cold entry has one motion surface and defers the full workspace", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  let releaseMotion: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    releaseMotion = resolve;
  });
  await page.route(
    /\/assets\/lanyard-(scene|motion)-.*\.js$/,
    async (route) => {
      await ready;
      await route.continue();
    },
  );
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".lanyard-poster").first()).toBeHidden();
    await expect(page.locator("#product iframe")).toHaveCount(0);
    await expect(page.locator(".product-poster")).toBeVisible();
  } finally {
    releaseMotion();
  }
  await expect(page.locator(".hero-lanyards")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await page.locator("#product").scrollIntoViewIfNeeded();
  await expect(
    page.frameLocator("#product iframe").locator(".workspace"),
  ).toBeVisible();
});

test("the product page leads to the real workspace and released installer", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "带进 Domos",
  );
  await expect(page.locator(".brand img").first()).toHaveAttribute(
    "src",
    "/icon.png",
  );
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "跳到正文" })).toBeFocused();
  await expect(page.locator("#features [role=tab]")).toHaveCount(7);
  await page.locator("#product").scrollIntoViewIfNeeded();
  const workspace = page.frameLocator("iframe[title='Domos 桌面端交互演示']");
  await expect(workspace.locator(".workspace")).toBeVisible();
  expect(
    await page
      .locator("#product")
      .evaluate((element) => element.children.length),
  ).toBe(2);
  await expect(
    workspace.getByRole("article", { name: "Pip 的回复" }),
  ).toContainText("搜索页做好了");
  await workspace.getByRole("link", { name: "Momo", exact: true }).click();
  await workspace.getByRole("link", { name: /选一个项目管理工具/ }).click();
  await expect(
    workspace.getByRole("textbox", { name: "消息", exact: true }),
  ).toHaveAttribute("data-placeholder", /Momo/);
  await workspace
    .getByRole("textbox", { name: "消息", exact: true })
    .fill("比较适合小团队的工具");
  await workspace.getByRole("button", { name: "发送", exact: true }).click();
  await expect(
    workspace.getByRole("button", { name: "停止生成", exact: true }),
  ).toBeVisible();
  await workspace
    .getByRole("button", { name: "停止生成", exact: true })
    .click();
  await expect(page.locator("#faq .disclosure-heading")).toHaveText([
    "除了聊天，Bot 还能做什么？",
    "可以用我现有的 Agent 吗？",
    "换一台电脑，还能接着用吗？",
    "怎么开始？",
  ]);
  await page.getByText("怎么开始？", { exact: true }).click();
  await expect(page.locator("#faq")).toContainText("Windows 11 x64");
  await expect(page.locator("#download a.cta")).toHaveAttribute(
    "href",
    release.installer,
  );
  await expect(page.locator("#download")).toContainText("尚未签名");
  expect(errors).toEqual([]);
});

test("layout keeps reference dimensions and fits small screens", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  expect(
    await page
      .locator(".site-header")
      .evaluate((element) => element.getBoundingClientRect().height),
  ).toBe(64);
  expect(
    await page
      .locator("#product")
      .evaluate((element) => element.getBoundingClientRect().width),
  ).toBe(1152);
  expect(
    await page.locator("#features > h2").evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.x;
    }),
  ).toBe(144);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#product").scrollIntoViewIfNeeded();
  const workspace = page.frameLocator("iframe[title='Domos 桌面端交互演示']");
  await expect(
    workspace.getByRole("article", { name: "Pip 的回复" }).last(),
  ).toContainText("搜索页做好了");
  await expect(
    workspace.getByRole("button", { name: "停止生成", exact: true }),
  ).toHaveCount(0);
});
