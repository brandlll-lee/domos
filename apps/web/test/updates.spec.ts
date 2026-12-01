import type { UpdateState } from "@domos/hosting/desktop";
import { expect } from "@playwright/test";
import { test } from "./fixtures/service.ts";

test("updates share state across the sidebar and settings and preserve the draft", async ({
  service,
  page,
}, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    let state: import("@domos/hosting/desktop").UpdateState = {
      phase: "available",
      currentVersion: "0.1.0-alpha.1",
      version: "0.1.0-alpha.2",
      notes: "- Improved updates.\n- Saved drafts.",
    };
    const send = (next: Partial<typeof state>) => {
      state = { ...state, ...next };
      window.dispatchEvent(new CustomEvent("domos:update", { detail: state }));
    };
    Object.assign(window, { reviewUpdate: send });
    window.domosDesktop = {
      platform: "win32",
      state: async () => ({
        ok: true,
        value: { instances: [], running: true },
      }),
      language: async () => ({ ok: true, value: { preference: "zh-CN" } }),
      appearance: async () => ({ ok: true }),
      connected: async () => {},
      unread: async () => ({ ok: true }),
      menu: async () => ({ ok: true }),
      prepare: async () => ({ ok: true, value: { image: "test" } }),
      notify: async () => ({ ok: true, value: { shown: false } }),
      connection: async () => ({ ok: true }),
      pairing: () => {},
      cancelConnection: () => {},
      fileCache: async () => ({
        ok: true,
        value: { bytes: 0, reclaimableBytes: 0, clearedBytes: 0 },
      }),
      file: async () => ({ ok: true, value: { cancelled: true } }),
      maintain: async () => ({ ok: true, value: { message: "" } }),
      update: async (action) => {
        if (action === "download") send({ phase: "downloading", progress: 34 });
        if (action === "cancel") send({ phase: "ready" });
        if (action === "later") send({ hidden: true });
        return { ok: true, value: state };
      },
    };
  });
  const change = (state: Partial<UpdateState>) =>
    page.evaluate((state) => {
      (
        window as unknown as { reviewUpdate(state: Partial<UpdateState>): void }
      ).reviewUpdate(state);
    }, state);
  const settle = () =>
    page.evaluate(async () => {
      await Promise.all(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.effect?.getTiming().iterations !== Infinity,
          )
          .map((animation) => animation.finished.catch(() => {})),
      );
    });
  await page.goto(service.url);
  const composer = page.getByRole("textbox", { name: "消息", exact: true });
  await composer.fill("更新时保留这份草稿");
  const original = await composer.elementHandle();
  const card = page.locator(".update-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS("padding", "12px");
  await expect(card).toHaveCSS("border-radius", "12px");
  const update = card.getByRole("button", { name: "更新并重启", exact: true });
  await update.hover();
  await expect(update).toHaveCSS("opacity", "1");
  await page.screenshot({ path: info.outputPath("update-available.png") });
  await update.click();
  await expect(card.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "34",
  );
  await expect(composer).toHaveText("更新时保留这份草稿");
  expect(await original?.evaluate((node) => node.isConnected)).toBe(true);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "设置", exact: true }).click();
  await expect(
    page.locator(".update-detail").getByRole("progressbar"),
  ).toHaveAttribute("aria-valuenow", "34");
  const notes = page.getByRole("button", { name: "版本说明", exact: true });
  await notes.focus();
  await page.keyboard.press("Enter");
  await expect(notes).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".release-notes-content")).toContainText(
    "Improved updates.",
  );
  await expect(page.locator(".release-notes-content li")).toHaveCount(2);
  await change({
    phase: "waiting",
    progress: undefined,
    reason: "文件传输尚未结束，完成后继续更新。",
  });
  await expect(notes).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".update-detail")).toContainText(
    "文件传输尚未结束",
  );
  await page
    .locator(".update-detail")
    .getByRole("button", { name: "取消自动安装" })
    .click();
  await expect(card).toContainText("更新已准备好");
  await settle();
  await page.screenshot({ path: info.outputPath("update-settings.png") });
  for (const [id, name] of [
    ["en", "English"],
    ["zh-TW", "繁體中文"],
    ["es", "Español"],
    ["fr", "Français"],
    ["de", "Deutsch"],
    ["ja", "日本語"],
    ["ko", "한국어"],
    ["zh-CN", "简体中文"],
  ] as const) {
    await page.locator(".settings-card .picker-trigger").first().click();
    await page.getByRole("option", { name, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", id);
    for (const [theme, index] of [
      ["dark", 2],
      ["light", 1],
    ] as const) {
      await page.locator(".settings-card .picker-trigger").nth(1).click();
      await page
        .locator(".picker-popup[data-open]")
        .getByRole("option")
        .nth(index)
        .click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.locator(".update-settings").scrollIntoViewIfNeeded();
      await settle();
      expect(
        await page
          .locator(".update-settings")
          .evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`update-settings-${id}-${theme}.png`),
      });
    }
  }
  await page.getByRole("button", { name: "关闭设置", exact: true }).click();
  await page.getByRole("separator", { name: "调整联系人宽度" }).dblclick();
  await expect(
    page.getByRole("button", { name: "查看应用更新", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "查看应用更新", exact: true }).click();
  await expect(page.locator(".update-popover .update-card")).toBeVisible();
  await settle();
  await page.screenshot({ path: info.outputPath("update-compact.png") });
  await page.keyboard.press("Escape");
  await expect(page.locator(".update-popover")).toBeHidden();
  await expect(composer).toHaveText("更新时保留这份草稿");
  await change({ phase: "downloading", hidden: false, progress: undefined });
  await page.getByRole("button", { name: "查看应用更新", exact: true }).click();
  await expect(page.getByRole("progressbar")).not.toHaveAttribute(
    "aria-valuenow",
  );
  await change({ phase: "error", failure: "download" });
  await expect(page.locator(".update-card")).toContainText("下载中断");
  await page.keyboard.press("Escape");
  await change({ phase: "installing" });
  await expect(
    page.getByRole("heading", { name: "正在更新 Domos" }),
  ).toBeVisible();
  await expect(page.locator(".preparing-computer")).toBeVisible();
  await expect(composer).toHaveText("更新时保留这份草稿");
  await settle();
  await page.screenshot({ path: info.outputPath("update-installing.png") });
});
