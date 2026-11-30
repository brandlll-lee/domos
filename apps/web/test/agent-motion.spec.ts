import { expect } from "@playwright/test";
import { test } from "./fixtures/service.ts";

const run = {
  turnId: "motion",
  provider: "pi",
  model: "test",
  status: "running",
  startedAt: Date.now(),
};
const user = {
  id: "motion-user",
  turnId: "motion",
  role: "user",
  stopped: false,
  content: [{ type: "text", key: "input", text: "检查报告" }],
};
const answer = (text: string, pending = true) => ({
  id: "motion-answer",
  turnId: "motion",
  role: "assistant",
  stopped: false,
  pending,
  content: [{ type: "text", key: "text", text }],
});

test.beforeEach(async ({ service, page }) => {
  await service.control({ records: [user], run });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
});

test("Agent live presence stays in place while new tool rows grow", async ({
  service,
  page,
}, info) => {
  const group = page.locator('[data-run-id="motion"]');
  const presence = group.locator(".agent-turn-heading .working-presence");
  await expect(presence).toHaveCount(1);
  await expect(presence.locator(".bot-avatar")).toBeVisible();
  await expect(page.locator(".agent-turn-stop")).toHaveCount(0);
  const top = (await presence.boundingBox())?.y;
  await presence.evaluate((node) => Reflect.set(window, "livePresence", node));
  await page.evaluate(() => {
    Reflect.set(window, "toolFrames", []);
    Reflect.set(window, "sampleTools", true);
    const sample = () => {
      const row = document.querySelector(".agent-work-entry");
      if (row)
        Reflect.get(window, "toolFrames").push(
          row.getBoundingClientRect().height,
        );
      if (Reflect.get(window, "sampleTools")) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  const tool = {
    id: "motion-tool",
    turnId: "motion",
    role: "assistant",
    stopped: false,
    content: [
      {
        type: "toolCall",
        key: "read",
        id: "read",
        name: "read_file",
        arguments: { path: "report.md" },
      },
    ],
  };
  await service.control({ records: [user], drafts: [tool], run });
  await expect(presence).toContainText("正在读取");
  await expect(group.locator(".agent-work-entry")).toBeVisible();
  await expect
    .poll(() =>
      group
        .locator(".agent-work-entry")
        .evaluate((node) => node.getAnimations().length),
    )
    .toBe(0);
  const frames = await page.evaluate(() => {
    Reflect.set(window, "sampleTools", false);
    return Reflect.get(window, "toolFrames") as number[];
  });
  expect(new Set(frames.map(Math.round)).size).toBeGreaterThan(3);
  await info.attach("tool-heights", {
    body: JSON.stringify(frames),
    contentType: "application/json",
  });
  expect(
    await presence.evaluate(
      (node) => node === Reflect.get(window, "livePresence"),
    ),
  ).toBe(true);
  expect((await presence.boundingBox())?.y).toBeCloseTo(top ?? 0, 0);
  await page.screenshot({ path: info.outputPath("live-presence.png") });
  await service.control("gate");
  await page
    .getByRole("textbox", { name: "消息", exact: true })
    .fill("开始检查");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await service.control("wait-model");
  const stop = page.waitForRequest((request) =>
    request.url().endsWith("/rpc/stop"),
  );
  await page
    .locator(".composer-area")
    .getByRole("button", { name: "停止生成", exact: true })
    .click();
  await stop;
  await service.control({
    records: [user, tool],
    drafts: [],
    run: { ...run, status: "stopped", endedAt: Date.now() },
  });
  await expect(presence).toHaveCount(0);
  await expect(page.locator('[data-run-id="motion"]')).toContainText("已停止");
});

test("Agent reveals received text progressively and settles immediately", async ({
  service,
  page,
}, info) => {
  await service.control({ records: [user], drafts: [answer("序言。")], run });
  const text = page.locator('[data-message-id="motion-answer"] .markdown');
  await expect(text).toHaveText("序言。");
  await text.evaluate((node) => {
    const frames: { text: string; at: number }[] = [];
    Reflect.set(window, "textFrames", frames);
    new MutationObserver(() =>
      frames.push({ text: node.textContent ?? "", at: performance.now() }),
    ).observe(node, { characterData: true, subtree: true, childList: true });
  });
  const content = `序言。${"检查😀报告。".repeat(45)}`;
  await service.control({ records: [user], drafts: [answer(content)], run });
  await expect(text).toHaveText(content);
  const frames = await page.evaluate(
    () => Reflect.get(window, "textFrames") as { text: string; at: number }[],
  );
  expect(new Set(frames.map((frame) => frame.text)).size).toBeGreaterThan(3);
  for (const frame of frames) {
    expect(content.startsWith(frame.text)).toBe(true);
    expect(frame.text.isWellFormed()).toBe(true);
  }
  await info.attach("text-cadence", {
    body: JSON.stringify(frames),
    contentType: "application/json",
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await service.control({
    records: [user],
    drafts: [answer(`${content}直接显示。`)],
    run,
  });
  await expect(text).toHaveText(`${content}直接显示。`);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await service.control({
    records: [user],
    drafts: [answer(`${content}${"尾部".repeat(400)}`)],
    run,
  });
  await service.control({
    records: [user, answer(`${content}结束。`, false)],
    drafts: [],
    run: { ...run, status: "ended", endedAt: Date.now() },
  });
  await expect(text).toHaveText(`${content}结束。`);
  await expect(text).not.toHaveAttribute("data-streaming");
  await page.reload();
  await expect(text).toHaveText(`${content}结束。`);
});
