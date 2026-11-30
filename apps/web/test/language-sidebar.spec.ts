import { writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { openSettings } from "./fixtures/chat-ui.ts";
import { test } from "./fixtures/service.ts";

test("compact rail keeps navigation and Bot conversations in forty pixel targets", async ({
  service,
  page,
}) => {
  await page.goto(service.url);
  await expect(page.getByLabel("消息", { exact: true })).toBeEnabled();
  await page.locator('.panel-resizer[data-side="sidebar"]').press("Home");
  const rail = page.locator('.workspace-panel[data-side="sidebar"]');
  await expect(rail).not.toHaveAttribute("data-morphing");
  await expect(rail).toHaveCSS("width", "64px");
  for (const selector of [
    ".environment-trigger",
    ".sidebar-toolbar button",
    ".bot-menu-trigger",
    ".sidebar-footer button",
  ]) {
    for (const target of await rail.locator(selector).all()) {
      await expect(target).toHaveCSS("width", "40px");
      await expect(target).toHaveCSS("height", "40px");
    }
  }
  await rail.locator(".bot-menu-trigger").first().click();
  await expect(
    page.getByRole("menuitem", { name: "新建会话", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await rail.locator("#settings-trigger").click();
  await expect(
    page.getByRole("menuitem", { name: "设置", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "test-results/rail-final.png" });
});

test("language changes preserve the workspace, drafts and source content", async ({
  service,
  page,
}) => {
  test.setTimeout(90_000);
  await service.control({
    content: `原始用户资料 remains unchanged\n\n${Array.from({ length: 40 }, (_, index) => `原始资料 ${index}。保持原文与阅读位置。`).join("\n\n")}`,
  });
  await page.goto(service.url);
  const input = page.getByLabel("消息", { exact: true });
  await expect(input).toBeEnabled();
  await input.fill("请保留原文");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(
    page
      .getByRole("log")
      .getByText("原始用户资料 remains unchanged", { exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  await input.fill("草稿 draft {0}");
  await expect(
    page.getByRole("button", { name: "发送", exact: true }),
  ).toBeEnabled();
  const original = await input.elementHandle();
  const reading = page.locator(".transcript-scroll .scroll-viewport");
  await reading.evaluate((node) => {
    node.scrollTop = 120;
  });
  const readingTop = await reading.evaluate((node) => node.scrollTop);
  await openSettings(page);
  for (const [id, name, label] of [
    ["en", "English", "Language"],
    ["zh-TW", "繁體中文", "應用語言"],
    ["es", "Español", "Idioma"],
    ["fr", "Français", "Langue"],
    ["de", "Deutsch", "Sprache"],
    ["ja", "日本語", "言語"],
    ["ko", "한국어", "언어"],
    ["zh-CN", "简体中文", "应用语言"],
  ] as const) {
    await page.locator(".settings-card .picker-trigger").first().click();
    await page.getByRole("option", { name, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", id);
    await expect(page.locator(".settings-main")).toContainText(label);
    expect(await original?.evaluate((node) => node.isConnected)).toBe(true);
    expect(await original?.textContent()).toBe("草稿 draft {0}");
    for (const [theme, index] of [
      ["light", 1],
      ["dark", 2],
    ] as const) {
      await page.locator(".settings-card .picker-trigger").nth(1).click();
      await page
        .locator(".picker-popup[data-open]")
        .getByRole("option")
        .nth(index)
        .click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      for (const close of await page.locator(".attention-close").all())
        await close.click();
      await page.screenshot({
        path: `test-results/language-${id}-${theme}.png`,
        animations: "disabled",
      });
    }
  }
  await page.getByRole("button", { name: "返回对话", exact: true }).click();
  await expect(input).toHaveText("草稿 draft {0}");
  expect(await reading.evaluate((node) => node.scrollTop)).toBeCloseTo(
    readingTop,
    0,
  );
  await expect(
    page
      .getByRole("log")
      .getByText("原始用户资料 remains unchanged", { exact: true }),
  ).toBeVisible();
  await openSettings(page);
  await page.getByRole("combobox", { name: "应用语言", exact: true }).click();
  await page.getByRole("option", { name: "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("textbox")).toHaveText("草稿 draft {0}");
});

test("rail prototypes use the same actions and report frame timing", async ({
  service,
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto(service.url);
  await expect(page.getByLabel("消息", { exact: true })).toBeEnabled();
  await page.locator('.panel-resizer[data-side="sidebar"]').press("Home");
  await expect(
    page.locator('.workspace-panel[data-side="sidebar"]'),
  ).not.toHaveAttribute("data-morphing");
  const results = [];
  for (const width of [64, 72]) {
    await page.addStyleTag({
      content: `.workspace[data-sidebar-compact]{--sidebar-width:${width}px!important}`,
    });
    await page.screenshot({ path: `test-results/rail-prototype-${width}.png` });
    const measure = await page.evaluate(async () => {
      const frames: number[] = [];
      let previous = performance.now();
      for (let i = 0; i < 60; i++) {
        const now = await new Promise<number>((resolve) =>
          requestAnimationFrame(resolve),
        );
        frames.push(now - previous);
        previous = now;
        const button = document.querySelector<HTMLButtonElement>(
          ".sidebar-toolbar button",
        );
        button?.focus();
      }
      frames.sort((a, b) => a - b);
      return {
        median: frames[30],
        p95: frames[57],
        targets: document.querySelectorAll(".sidebar button").length,
      };
    });
    await page.locator("#settings-trigger").click();
    await expect(
      page.getByRole("menuitem", { name: "设置", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    results.push({ width, ...measure });
  }
  await writeFile(
    "test-results/rail-prototypes.json",
    JSON.stringify(results, null, 2),
  );
});

test("language load failure retains the current page and can be retried", async ({
  service,
  page,
}) => {
  await page.goto(service.url);
  await expect(page.getByLabel("消息", { exact: true })).toBeEnabled();
  await openSettings(page);
  await page.route("**/assets/fr-*.js", (route) => route.abort());
  await page.getByRole("combobox", { name: "应用语言", exact: true }).click();
  await page.getByRole("option", { name: "Français", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("alert")).toContainText("语言加载失败");
  await expect(
    page.getByRole("combobox", { name: "应用语言", exact: true }),
  ).toBeEnabled();
  await page.unroute("**/assets/fr-*.js");
  await page.getByRole("combobox", { name: "应用语言", exact: true }).click();
  await page.getByRole("option", { name: "Français", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});

test("touch opens Bot conversations from the compact rail", async ({
  service,
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1360, height: 900 },
  });
  try {
    await context.addInitScript(() => {
      localStorage.setItem("domos:language:v1", "zh-CN");
      localStorage.setItem(
        "domos:layout:v1",
        JSON.stringify({ collapsed: true }),
      );
    });
    const page = await context.newPage();
    await page.goto(service.url);
    await expect(page.getByLabel("消息", { exact: true })).toBeEnabled();
    await page.locator(".bot-menu-trigger").first().tap();
    await expect(
      page.getByRole("menuitem", { name: "新建会话", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("new installations follow system language and existing installations retain Chinese", async ({
  service,
  browser,
}) => {
  for (const [system, installed, expected] of [
    ["de-DE", false, "de"],
    ["ar-SA", false, "en"],
    ["zh-HK", false, "zh-TW"],
    ["de-DE", true, "zh-CN"],
  ] as const) {
    const context = await browser.newContext({ locale: system });
    try {
      if (installed)
        await context.addInitScript(() =>
          localStorage.setItem("domos:theme:v1", "dark"),
        );
      const page = await context.newPage();
      await page.goto(service.url);
      await expect(page.locator("html")).toHaveAttribute("lang", expected);
      await expect(page.getByRole("textbox")).toBeEnabled();
    } finally {
      await context.close();
    }
  }
});

test("compact navigation supports RTL geometry and reduced motion", async ({
  service,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(service.url);
  await expect(page.getByLabel("消息", { exact: true })).toBeEnabled();
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await page.locator('.panel-resizer[data-side="sidebar"]').press("Home");
  const rail = page.locator('.workspace-panel[data-side="sidebar"]');
  const railBox = await rail.boundingBox();
  const botBox = await rail.locator(".bot-menu-trigger").first().boundingBox();
  expect(
    railBox &&
      botBox &&
      Math.abs(botBox.x + botBox.width / 2 - railBox.x - railBox.width / 2),
  ).toBeLessThan(1);
  await rail.locator(".bot-menu-trigger").first().click();
  await expect(
    page.getByRole("menuitem", { name: "新建会话", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/rail-rtl.png" });
});
