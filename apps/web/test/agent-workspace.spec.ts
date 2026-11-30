import { expect } from "@playwright/test";
import { test } from "./fixtures/service.ts";

test("Agent live work and text keep their nodes and reading position", async ({
  service,
  page,
}, info) => {
  const run = {
    turnId: "stable",
    provider: "pi",
    model: "test",
    status: "running",
    startedAt: Date.now(),
  };
  const user = {
    id: "stable-user",
    turnId: "stable",
    role: "user",
    stopped: false,
    content: [{ type: "text", key: "user", text: "检查报告" }],
  };
  const tool = {
    id: "stable-tool",
    turnId: "stable",
    role: "assistant",
    stopped: false,
    content: [
      {
        type: "toolCall",
        key: "stable-call",
        id: "stable-call",
        name: "read_file",
        arguments: { path: "report.md" },
      },
    ],
  };
  const prefix = "已完成第一项检查。\n\n";
  const answer = (text: string, pending = true) => ({
    id: "stable-answer",
    turnId: "stable",
    role: "assistant",
    stopped: false,
    pending,
    content: [{ type: "text", key: "stable-text", text }],
  });
  await service.control({
    records: [{ ...tool, id: "old-tool", turnId: "old", stopped: true }, user],
    drafts: [],
    run,
  });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  const group = page.locator('[data-run-id="stable"]');
  await expect(group).toBeVisible();
  await expect(page.locator('[data-run-id="old"]')).toHaveCount(0);
  await group.evaluate((node) => {
    Reflect.set(window, "stableWork", node);
    Reflect.set(window, "workEntries", []);
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "agent-work-enter")
        Reflect.get(window, "workEntries").push(event.animationName);
    });
  });
  await service.control({ records: [user], drafts: [tool], run });
  await expect(group.locator(".agent-work-entry")).toHaveCount(1);
  expect(
    await group.evaluate((node) => node === Reflect.get(window, "stableWork")),
  ).toBe(true);
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "workEntries").length))
    .toBe(1);
  await group
    .locator(".agent-work-entry")
    .evaluate((node) => Reflect.set(window, "stableStep", node));
  const reconnected = page.waitForResponse((response) =>
    response.url().endsWith("/rpc/changes"),
  );
  await service.control("disconnect-clients");
  await reconnected;
  await expect(group.locator(".working-presence")).toContainText("正在读取");
  expect(
    await group.evaluate((node) => node === Reflect.get(window, "stableWork")),
  ).toBe(true);
  expect(
    await page.evaluate(() => Reflect.get(window, "workEntries").length),
  ).toBe(1);
  await service.control({
    records: [user],
    drafts: [tool, answer(`${prefix}正在读取。`)],
    run,
  });
  const reply = page.locator('[data-message-id="stable-answer"]');
  await expect(reply).toContainText("正在读取");
  expect(
    await group.evaluate((node) => node === Reflect.get(window, "stableWork")),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("live-tools.png") });
  expect(
    await group
      .locator(".agent-work-entry")
      .evaluate((node) => node === Reflect.get(window, "stableStep")),
  ).toBe(true);
  await reply
    .locator(".markdown > p")
    .first()
    .evaluate((node) => Reflect.set(window, "stableParagraph", node));
  const long = `${prefix}${"正文持续更新，已经阅读的内容保持原位。".repeat(100)}`;
  await service.control({ records: [user], drafts: [tool, answer(long)], run });
  await expect(reply).toContainText("正文持续更新");
  expect(
    await reply
      .locator(".markdown > p")
      .first()
      .evaluate((node) => node === Reflect.get(window, "stableParagraph")),
  ).toBe(true);
  await group
    .locator(".agent-turn-heading > .disclosure > .disclosure-heading")
    .first()
    .click();
  await expect(group.locator(".agent-work-entry")).toHaveCount(0);
  await service.control({
    records: [user],
    drafts: [tool, answer(`${long}\n\n## 结果\n\n正在汇总。`)],
    run,
  });
  await expect(reply).toContainText("正在汇总");
  await expect(group.locator(".agent-work-entry")).toHaveCount(0);
  await group
    .locator(".agent-turn-heading > .disclosure > .disclosure-heading")
    .first()
    .click();
  await expect(group.locator(".agent-work-entry")).toHaveCount(1);
  expect(
    await page.evaluate(() => Reflect.get(window, "workEntries").length),
  ).toBe(1);
  await expect
    .poll(() =>
      group
        .locator(".disclosure-panel")
        .first()
        .evaluate((node) => node.getAnimations().length),
    )
    .toBe(0);
  await reply.locator(".markdown > p").first().scrollIntoViewIfNeeded();
  const viewport = page.locator(".transcript");
  await viewport.evaluate((node) => {
    const paragraph = Reflect.get(window, "stableParagraph") as HTMLElement;
    node.scrollTop +=
      paragraph.getBoundingClientRect().top -
      node.getBoundingClientRect().top -
      130;
  });
  await expect(
    page.getByRole("button", { name: /返回最新|新消息/ }),
  ).toBeVisible();
  const before = (await reply.locator(".markdown > p").first().boundingBox())
    ?.y;
  await page.evaluate(() => {
    Reflect.set(window, "streamFrames", []);
    Reflect.set(window, "sampleStream", true);
    const sample = () => {
      const node = Reflect.get(window, "stableParagraph") as HTMLElement;
      Reflect.get(window, "streamFrames").push({
        top: node.getBoundingClientRect().top,
        transition: !!document.activeViewTransition,
        scroll: document.querySelector(".transcript")?.scrollTop,
        height: document.querySelector(".transcript")?.scrollHeight,
        streaming: node.closest(".message")?.hasAttribute("data-streaming"),
      });
      if (Reflect.get(window, "sampleStream")) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  for (let index = 0; index < 4; index++) {
    await service.control({
      records: [user],
      drafts: [
        tool,
        answer(`${long}\n\n## 结果\n\n${"增量正文。".repeat(index + 1)}`),
      ],
      run,
    });
    await expect(reply).toContainText("增量正文。".repeat(index + 1));
  }
  await service.control({
    records: [user, tool, answer(`${long}\n\n## 结果\n\n检查结束。`, false)],
    drafts: [],
    run: { ...run, status: "ended", endedAt: Date.now() },
  });
  await expect(reply.locator(".message-footer")).toHaveCount(1);
  await expect(group.locator(".agent-work-entry")).toHaveCount(1);
  await expect(reply.locator(".markdown")).not.toHaveAttribute(
    "data-streaming",
    "true",
  );
  const frames = await page.evaluate(() => {
    Reflect.set(window, "sampleStream", false);
    return Reflect.get(window, "streamFrames") as {
      top: number;
      transition: boolean;
    }[];
  });
  expect(frames.length).toBeGreaterThan(0);
  await info.attach("stream-frames", {
    body: JSON.stringify({ before, frames }),
    contentType: "application/json",
  });
  expect(
    Math.max(...frames.map((frame) => Math.abs(frame.top - (before ?? 0)))),
    JSON.stringify({
      before,
      frames: [...new Set(frames.map((frame) => JSON.stringify(frame)))],
    }),
  ).toBeLessThanOrEqual(2);
  expect(frames.some((frame) => frame.transition)).toBe(false);
  await page.screenshot({ path: info.outputPath("stable-stream.png") });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await group
      .locator(".agent-work-entry")
      .evaluate((node) => getComputedStyle(node).animationName),
  ).toBe("none");
  await page.addInitScript(() => {
    Reflect.set(window, "workEntries", []);
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "agent-work-enter")
        Reflect.get(window, "workEntries").push(event.animationName);
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await expect(group).toContainText("工作了");
  await expect(group.locator(".agent-work-entry")).toHaveCount(0);
  await group.getByRole("button", { name: /工作了/ }).click();
  await expect(group.locator(".agent-work-entry")).toHaveCount(1);
  expect(
    await page.evaluate(() => Reflect.get(window, "workEntries").length),
  ).toBe(0);
});

test("Agent work disclosure preserves its position during expansion", async ({
  service,
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 600 });
  await service.control({
    records: [
      ...Array.from({ length: 20 }, (_, index) => ({
        id: `tool-${index}`,
        turnId: "work",
        role: "assistant",
        stopped: false,
        content: [
          {
            type: "toolCall",
            key: `tool-${index}`,
            id: `tool-${index}`,
            name: "read_file",
            arguments: { path: `file-${index}.ts` },
          },
        ],
      })),
      {
        id: "answer",
        turnId: "work",
        role: "assistant",
        stopped: false,
        content: [{ type: "text", key: "answer", text: "检查已结束。" }],
      },
    ],
    run: {
      turnId: "work",
      provider: "codex",
      model: "test",
      startedAt: 1,
      endedAt: 1001,
      status: "ended",
    },
  });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  await page.evaluate(() => document.activeViewTransition?.finished);
  const trigger = page
    .locator(".agent-turn-work")
    .getByRole("button", { name: /工作了/ });
  const top = (await trigger.boundingBox())?.y;
  await trigger.click();
  await expect(page.locator(".agent-work-entry")).toHaveCount(20);
  await expect(page.locator(".agent-work-steps")).toHaveCSS(
    "overflow-y",
    "visible",
  );
  await expect(page.locator(".agent-work-steps")).toHaveCSS(
    "max-height",
    "none",
  );
  await expect
    .poll(async () => (await trigger.boundingBox())?.y)
    .toBeCloseTo(top ?? 0, 0);
  await trigger.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".agent-work-entry")).toHaveCount(0);
  await expect
    .poll(async () => (await trigger.boundingBox())?.y)
    .toBeCloseTo(top ?? 0, 0);
});

test("Agent streams text and tool states in order before completion", async ({
  service,
  page,
}, info) => {
  const turnId = "live-turn";
  const startedAt = Date.now();
  const run = {
    turnId,
    provider: "pi",
    model: "test",
    startedAt,
    status: "running",
  };
  const text = (value: string, pending = true) => ({
    id: "live-text",
    turnId,
    role: "assistant",
    pending,
    stopped: false,
    content: [{ type: "text", key: "live-text", text: value }],
  });
  const tool = {
    id: "live-tool",
    turnId,
    role: "assistant",
    stopped: false,
    content: [
      {
        type: "toolCall",
        key: "live-tool",
        id: "read",
        name: "read_file",
        arguments: { path: "report.md" },
      },
    ],
  };
  await service.control({ records: [], drafts: [tool, text("正在检查")], run });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  const reply = page.locator('[data-message-id="live-text"]');
  const step = page.locator(".agent-work-entry");
  await expect(reply).toContainText("正在检查");
  await expect(step).toBeVisible();
  await expect(step).toHaveAttribute("data-state", "running");
  await expect(step).toContainText("report.md");
  await expect(step.locator(".agent-work-icon")).toHaveAttribute(
    "data-kind",
    "read",
  );
  await expect(reply.locator(".message-footer")).toHaveCount(0);
  await expect(page.locator(".working-presence")).toHaveCount(1);
  await page.screenshot({
    path: info.outputPath("streaming.png"),
    animations: "disabled",
  });
  await service.control({
    records: [],
    drafts: [tool, text("正在检查报告，已找到两处变化。")],
    run,
  });
  await expect(reply).toContainText("已找到两处变化");
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 IM 聊天" }).click();
  await expect(reply).toHaveCount(0);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await expect(reply).toContainText("已找到两处变化");
  const result = {
    id: "result",
    turnId,
    role: "toolResult",
    stopped: false,
    toolCallId: "read",
    toolStatus: "done",
    content: [],
  };
  const secondTool = {
    ...tool,
    id: "second-tool",
    content: [
      {
        type: "toolCall",
        key: "edit",
        id: "edit",
        name: "write_file",
        arguments: { path: "report.md" },
      },
    ],
  };
  const secondReply = (pending: boolean) => ({
    ...text("报告已更新。", pending),
    id: "second-text",
  });
  const records = [tool, result, text("已找到两处变化。", false), secondTool];
  await service.control({
    records: [],
    drafts: [...records, secondReply(true)],
    run,
  });
  await expect(step).toHaveCount(2);
  await expect(step.first()).toHaveAttribute("data-state", "done");
  await expect(step.last()).toHaveAttribute("data-state", "running");
  await expect(step.last().locator(".agent-work-icon")).toHaveAttribute(
    "data-kind",
    "edit",
  );
  await expect(page.locator('[data-message-id="second-text"]')).toBeVisible();
  expect(
    await page
      .locator(".agent-turn-work, .message.assistant")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-message-id") ?? "work"),
      ),
  ).toEqual(["work", "live-text", "work", "second-text"]);
  await page.screenshot({
    path: info.outputPath("streaming-ordered.png"),
    animations: "disabled",
  });
  await service.control({
    records: [],
    drafts: [
      ...records,
      { ...result, id: "edit-result", toolCallId: "edit" },
      secondReply(false),
    ],
    run: { ...run, status: "ended", endedAt: startedAt + 3000 },
  });
  await expect(reply.locator(".message-footer")).toHaveCount(0);
  await expect(
    page.locator('[data-message-id="second-text"] .message-footer'),
  ).toHaveCount(1);
  await expect(step).toHaveCount(2);
  await page
    .locator(".agent-turn-work")
    .first()
    .getByRole("button", { name: /工作了/ })
    .click();
  await expect(step).toHaveCount(1);
  await expect(step).toHaveAttribute("data-state", "done");
});

test("Agent replies keep one final footer and interleave compact work groups", async ({
  service,
  page,
}, info) => {
  const startedAt = 1796000000000;
  const text = (id: string, value: string) => ({
    id,
    turnId: "ordered",
    role: "assistant",
    stopped: false,
    content: [{ type: "text", key: id, text: value }],
  });
  const tool = (id: string, name: string, command: string) => ({
    id,
    turnId: "ordered",
    role: "assistant",
    stopped: false,
    content: [{ type: "toolCall", key: id, id, name, arguments: { command } }],
  });
  const result = (id: string) => ({
    id: `${id}-result`,
    turnId: "ordered",
    role: "toolResult",
    stopped: false,
    toolCallId: id,
    content: [{ type: "text", key: id, text: `${id} 已通过` }],
  });
  const run = {
    turnId: "ordered",
    provider: "codex",
    model: "test",
    startedAt,
    endedAt: startedAt + 65000,
    status: "ended",
  };
  await service.control({
    records: [
      { ...text("input", "检查启动和布局"), role: "user" },
      tool("startup", "powershell", "pnpm test startup"),
      result("startup"),
      text("progress-one", "启动检查已通过，继续检查布局。"),
      tool("layout", "commandExecution", "pnpm test layout"),
      result("layout"),
      text("progress-two", "布局检查已通过，正在整理结果。"),
      text("final", "启动与布局均已检查。"),
    ],
    run,
  });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  const messages = page.locator(".messages");
  await expect(
    messages.locator(".message.assistant .message-footer"),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-message-id="final"] .message-footer'),
  ).toBeVisible();
  for (const id of ["progress-one", "progress-two"])
    await expect(
      page.locator(`[data-message-id="${id}"] .message-footer`),
    ).toHaveCount(0);
  await expect(messages.locator(".agent-turn-work")).toHaveCount(2);
  expect(
    await messages
      .locator(".agent-turn-work, .message.assistant")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-message-id") ?? "work"),
      ),
  ).toEqual(["work", "progress-one", "work", "progress-two", "final"]);
  const groups = messages.locator(".agent-turn-work");
  await groups
    .first()
    .getByRole("button", { name: /工作了/ })
    .click();
  await expect(
    groups.first().getByText("运行命令", { exact: true }),
  ).toBeVisible();
  await expect(
    groups.first().locator('[title="commandExecution"]'),
  ).toHaveCount(0);
  await groups
    .last()
    .getByRole("button", { name: /1 项活动/ })
    .click();
  const row = groups.last().locator(".agent-work-entry");
  const trigger = row.getByRole("button", { name: /运行命令/ });
  await expect(row.locator(".agent-work-icon")).toHaveAttribute(
    "data-kind",
    "terminal",
  );
  await expect(row.locator('[title="commandExecution"]')).toBeVisible();
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(trigger).toHaveCSS("border-top-width", "0px");
  expect((await trigger.boundingBox())?.height).toBeLessThanOrEqual(26);
  await expect(row).not.toContainText("耗时未知");
  await expect(row).not.toContainText("历史记录");
  await trigger.click();
  await expect(row.getByText("layout 已通过", { exact: true })).toBeVisible();
  await trigger.click();
  await expect(row.getByText("layout 已通过", { exact: true })).toBeHidden();
  await trigger.focus();
  await trigger.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(row.getByText("layout 已通过", { exact: true })).toBeVisible();
  await trigger.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(row.getByText("layout 已通过", { exact: true })).toBeHidden();
  await trigger.evaluate((node) => node.blur());
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.screenshot({
      path: info.outputPath(`ordered-${theme}.png`),
      animations: "disabled",
    });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("消息", { exact: true })).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("ordered-narrow.png"),
    animations: "disabled",
  });
  await service.control({
    records: [],
    run: { ...run, status: "running", endedAt: undefined },
  });
  await expect(
    messages.locator(".message.assistant .message-footer"),
  ).toHaveCount(0);
  await expect(messages.locator(".working-presence")).toHaveCount(1);
  await service.control({ records: [], run });
  await expect(
    messages.locator(".message.assistant .message-footer"),
  ).toHaveCount(1);
});

test("Agent keeps long confirmed replies and reading position through live updates", async ({
  service,
  page,
}, info) => {
  await page.setViewportSize({ width: 1360, height: 650 });
  await service.control({ history: 12 });
  const text = Array.from(
    { length: 30 },
    (_, index) => `第 ${index + 1} 项：保留完整工作结果。`,
  ).join("\n\n");
  await service.control({ content: text });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  const input = page.getByLabel("消息", { exact: true });
  await input.fill("输出完整报告");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  const answer = page.locator(".message.assistant").last();
  await expect(answer.locator(".message-body")).toHaveText(text, {
    timeout: 20000,
  });
  await expect(
    answer.getByRole("button", { name: "展开", exact: true }),
  ).toHaveCount(0);
  await expect(answer.locator(".message-body")).toHaveCSS("max-height", "none");
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 IM 聊天" }).click();
  await answer.getByRole("button", { name: "展开", exact: true }).click();
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await expect(
    answer.getByRole("button", { name: "收起", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 IM 聊天" }).click();
  await expect(
    answer.getByRole("button", { name: "展开", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page.locator(".transcript").evaluate((node) => {
    node.scrollTop = 50;
  });
  const anchor = await page
    .locator(".transcript")
    .evaluate((node) => node.scrollTop);
  await service.control({
    records: [
      {
        id: "background",
        turnId: "background",
        role: "assistant",
        timestamp: Date.now(),
        content: [{ type: "text", key: "result", text: "后台检查已结束。" }],
        stopped: false,
      },
    ],
  });
  await expect(
    page.getByRole("button", { name: "有新消息", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.locator(".transcript").evaluate((node) => node.scrollTop))
    .toBe(anchor);
  await page.getByRole("button", { name: "有新消息", exact: true }).click();
  await expect(
    page.locator('.message[data-message-id="background"]'),
  ).toBeInViewport();
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.screenshot({
    path: info.outputPath("long-reply.png"),
    animations: "disabled",
  });
  await page.reload();
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-mode",
    "agent",
  );
  await expect(
    page.locator('.message[data-message-id="background"]'),
  ).toHaveCount(1);
});

test("Agent native subagents keep their state, evidence and shared Stop", async ({
  service,
  page,
}, info) => {
  const startedAt = Date.now() - 20000;
  const records = [
    {
      id: "agents-user",
      turnId: "agents",
      role: "user",
      timestamp: startedAt,
      content: [{ type: "text", key: "input", text: "并行检查布局与测试" }],
      stopped: false,
    },
    {
      id: "agents-call",
      turnId: "agents",
      role: "assistant",
      timestamp: startedAt + 1000,
      native: {
        type: "collabAgentToolCall",
        receiverThreadIds: ["layout-agent", "tests-agent"],
        agentsStates: {
          "layout-agent": { status: "running" },
          "tests-agent": {
            status: "completed",
            message: "测试已通过",
            durationMs: 4500,
          },
        },
      },
      content: [
        {
          type: "toolCall",
          key: "spawn",
          id: "spawn",
          name: "spawnAgent",
          arguments: {},
        },
      ],
      stopped: false,
    },
    {
      id: "agents-answer",
      turnId: "agents",
      role: "assistant",
      timestamp: startedAt + 2000,
      content: [
        { type: "text", key: "answer", text: "已启动布局与测试检查。" },
      ],
      stopped: false,
    },
  ];
  const run = {
    turnId: "agents",
    provider: "codex",
    model: "test",
    startedAt,
    status: "running",
  };
  await service.control({ records, run });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  const work = page.locator('[data-run-id="agents"]');
  const agents = work.locator(".agent-subagents");
  await service.control("gate");
  await page
    .getByRole("textbox", { name: "消息", exact: true })
    .fill("开始检查");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await service.control("wait-model");
  await service.control({ records, run });
  await expect(agents).toContainText("2 个子任务");
  await expect(agents).toContainText("1 个进行中");
  await agents.locator("summary").first().click();
  await expect(agents.getByText("进行中", { exact: true })).toBeVisible();
  await expect(agents.getByText("已完成", { exact: true })).toBeVisible();
  await agents.locator(".agent-subagent").last().locator("summary").click();
  await expect(agents.getByText("测试已通过", { exact: true })).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({
    path: info.outputPath("subagents-running.png"),
    animations: "disabled",
  });
  const stopping = page.waitForRequest((request) =>
    request.url().endsWith("/rpc/stop"),
  );
  await page
    .locator(".composer-area")
    .getByRole("button", { name: "停止生成", exact: true })
    .click();
  await stopping;
  await service.control({
    records: [],
    run: { ...run, status: "stopped", endedAt: Date.now() },
  });
  await expect(
    work.getByRole("button", { name: "停止执行", exact: true }),
  ).not.toBeVisible();
  await expect(work).toContainText("已停止");
  await expect(agents).not.toContainText("1 个进行中");
  await expect(agents).toContainText("状态待核对");
});

test("Agent turn summaries disclose original work and retain confirmed text", async ({
  service,
  page,
}, info) => {
  const startedAt = 1796000000000;
  await service.control({
    records: [
      {
        id: "work-user",
        turnId: "work",
        role: "user",
        timestamp: startedAt,
        content: [{ type: "text", key: "input", text: "检查发布流程" }],
        stopped: false,
      },
      {
        id: "work-tool",
        turnId: "work",
        role: "assistant",
        timestamp: startedAt + 1000,
        content: [
          {
            type: "toolCall",
            key: "call",
            id: "build",
            name: "commandExecution",
            arguments: { command: "pnpm build" },
          },
        ],
        stopped: false,
      },
      {
        id: "work-result",
        turnId: "work",
        role: "toolResult",
        toolCallId: "build",
        timestamp: startedAt + 3000,
        content: [{ type: "text", key: "result", text: "Build succeeded" }],
        stopped: false,
      },
      {
        id: "work-answer",
        turnId: "work",
        role: "assistant",
        timestamp: startedAt + 65000,
        content: [{ type: "text", key: "answer", text: "发布检查已完成。" }],
        stopped: false,
      },
    ],
    run: {
      turnId: "work",
      provider: "codex",
      model: "test",
      startedAt,
      endedAt: startedAt + 65000,
      status: "ended",
    },
  });
  await page.goto(service.url);
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  const work = page.locator(".agent-turn-work");
  await expect(work).toContainText("工作了 1分05秒");
  await expect(
    page.locator(".messages").getByText("发布检查已完成。", { exact: true }),
  ).toBeVisible();
  await expect(work.getByText("运行命令", { exact: true })).not.toBeVisible();
  await work.getByRole("button", { name: /工作了/ }).click();
  await work.getByText("运行命令", { exact: true }).click();
  const node = await work.locator(".agent-work-icon").boundingBox();
  const title = await work.getByText("运行命令", { exact: true }).boundingBox();
  if (!node || !title) throw new Error("Work row missing");
  expect(title.x).toBeGreaterThan(node.x + node.width);
  await expect(
    work.getByText("Build succeeded", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("work-expanded.png"),
    animations: "disabled",
  });
  await work.getByRole("button", { name: /工作了/ }).click();
  await expect(
    page.locator(".messages").getByText("发布检查已完成。", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("work-collapsed.png"),
    animations: "disabled",
  });
});

test("Agent messages align with the composer and keep compact message actions", async ({
  service,
  page,
  context,
}, info) => {
  await service.control({
    records: [
      {
        id: "layout-user",
        turnId: "layout",
        role: "user",
        timestamp: 1796000000000,
        content: [
          { type: "text", key: "input", text: "检查桌面发布前的功能与测试。" },
        ],
        stopped: false,
      },
      {
        id: "layout-answer",
        turnId: "layout",
        role: "assistant",
        timestamp: 1796000065000,
        content: [
          {
            type: "text",
            key: "answer",
            text: "已检查启动、会话和附件。\n\n- 会话保留草稿和历史。\n- 界面支持 IM 与 Agent。",
          },
        ],
        stopped: false,
      },
    ],
  });
  await page.goto(service.url);
  const identity = await page.locator(".chat-identity").boundingBox();
  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 Agent 工作台" }).click();
  await expect
    .poll(() => page.locator(".chat-identity").boundingBox())
    .toEqual(identity);
  await page
    .locator("#bot-details")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  const messages = page.locator(".messages");
  const input = page.getByLabel("消息", { exact: true });
  await expect(page.locator("#bot-details")).toBeHidden();
  await page.evaluate(() => document.activeViewTransition?.finished);
  await expect(messages).toHaveCSS("max-width", "736px");
  const user = page.locator(".message.user .message-bubble");
  const answer = page.locator(".message.assistant");
  const column = await messages.boundingBox();
  const bubble = await user.boundingBox();
  if (!column || !bubble) throw new Error("Message bounds missing");
  expect(bubble.x + bubble.width).toBeCloseTo(column.x + column.width, 0);
  expect(bubble.width).toBeLessThanOrEqual(column.width * 0.8);
  await expect(user).toHaveCSS("border-radius", "16px");
  await expect(answer.locator(".message-bubble")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  await expect(answer.locator(".message-footer")).toBeVisible();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await answer.getByRole("button", { name: "复制消息", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("已检查启动");
  await answer.getByRole("button", { name: "引用消息", exact: true }).click();
  await expect(page.locator(".composer-area")).toContainText("已检查启动");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.screenshot({
      path: info.outputPath(`messages-${theme}.png`),
      animations: "disabled",
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(input).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("messages-narrow.png"),
    animations: "disabled",
  });
});
