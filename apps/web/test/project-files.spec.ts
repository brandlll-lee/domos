import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import { expect } from "@playwright/test";
import type { AppRouter } from "../../api/src/router.ts";
import { chooseDetail, openDetails } from "./fixtures/chat-ui.ts";
import { test } from "./fixtures/service.ts";

test("project files browse source and retain code references in a chat draft", async ({
  page,
  service,
}, info) => {
  const client: RouterClient<AppRouter> = createORPCClient(
    new RPCLink({ url: `${service.url}/rpc` }),
  );
  const bot = (await client.bots.list())[0];
  if (!bot) throw new Error("Bot required");
  const project = await client.files.projectList({ botId: bot.id });
  await mkdir(join(project.directory, "src"), { recursive: true });
  await writeFile(
    join(project.directory, "src", "login.ts"),
    "export function login(password: string) {\n  return password.length > 0;\n}\n",
  );
  await page.goto(service.url);
  await chooseDetail(await openDetails(page), "项目文件");
  const panel = page.getByRole("region", { name: "项目文件" });
  await panel.getByRole("button", { name: "src", exact: true }).click();
  await panel.getByRole("button", { name: "login.ts", exact: true }).click();
  await expect(panel.locator(".project-code code")).toContainText(
    "password.length",
  );
  const input = page.getByRole("textbox", { name: "消息", exact: true });
  await input.fill("请检查这段代码");
  const source = await panel.locator(".project-code code").boundingBox();
  if (!source) throw new Error("Source required");
  await page.mouse.move(source.x + 1, source.y + 5);
  await page.mouse.down();
  await page.mouse.move(source.x + 8, source.y + 49, { steps: 6 });
  await page.mouse.up();
  await panel.getByRole("button", { name: "引用到聊天", exact: true }).click();
  await expect(
    panel.getByRole("button", { name: "引用到聊天", exact: true }),
  ).toHaveCount(0);
  await expect(input).toContainText("请检查这段代码");
  await expect(input.locator("[data-inline-token]")).toContainText(
    "src/login.ts:",
  );
  await page.reload();
  await expect(input).toContainText("请检查这段代码");
  await expect(input.locator("[data-inline-token]")).toContainText(
    "src/login.ts:",
  );
  await expect(panel.locator(".project-code code")).toContainText(
    "password.length",
  );
  await writeFile(
    join(project.directory, "src", "login.ts"),
    "export const updated = true;",
  );
  await expect(panel.locator(".project-code code")).toContainText(
    "updated = true",
  );
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect
    .poll(async () =>
      (await client.get({ botId: bot.id })).messages.some((message) =>
        message.materials?.context.some(
          (item) =>
            item.type === "text" && item.text.includes("password.length"),
        ),
      ),
    )
    .toBe(true);
  await page.screenshot({ path: info.outputPath("project-source.png") });
});

test("chat source links open the owning project file at its line", async ({
  page,
  service,
}) => {
  const client: RouterClient<AppRouter> = createORPCClient(
    new RPCLink({ url: `${service.url}/rpc` }),
  );
  const bot = (await client.bots.list())[0];
  if (!bot) throw new Error("Bot required");
  const project = await client.files.projectList({ botId: bot.id });
  await writeFile(
    join(project.directory, "source.ts"),
    Array.from(
      { length: 100 },
      (_, index) => `export const value${index} = ${index};`,
    ).join("\n"),
  );
  const uri = pathToFileURL(join(project.directory, "source.ts")).href;
  await service.control({ content: `[查看源码](${uri}#L80)` });
  await page.goto(service.url);
  await page
    .getByRole("textbox", { name: "消息", exact: true })
    .fill("显示文件引用");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await page.getByRole("link", { name: "查看源码" }).click();
  await expect(page.locator(".project-code code")).toContainText("value99");
  await expect
    .poll(() =>
      page.locator(".project-source-scroll").evaluate((node) => node.scrollTop),
    )
    .toBeGreaterThan(1000);
});

test("project panel retains its source across widths, languages and repeated opens", async ({
  page,
  service,
}, info) => {
  const client: RouterClient<AppRouter> = createORPCClient(
    new RPCLink({ url: `${service.url}/rpc` }),
  );
  const bot = (await client.bots.list())[0];
  if (!bot) throw new Error("Bot required");
  const project = await client.files.projectList({ botId: bot.id });
  await writeFile(
    join(project.directory, "source.ts"),
    Array.from({ length: 80 }, (_, i) => `export const item${i} = ${i};`).join(
      "\n",
    ),
  );
  await page.setViewportSize({ width: 1800, height: 960 });
  await page.goto(service.url);
  await chooseDetail(await openDetails(page), "项目文件");
  const panel = page.locator(".project-panel");
  await panel.getByRole("button", { name: "source.ts", exact: true }).click();
  await expect(panel.locator("code")).toContainText("item79");
  const handle = page.getByRole("separator", { name: "调整详情宽度" });
  for (const width of [320, 384, 640]) {
    const box = await handle.boundingBox();
    if (!box) throw new Error("Resize handle required");
    const current = Number(await handle.getAttribute("aria-valuenow"));
    await page.mouse.move(box.x + box.width / 2, box.y + 150);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + current - width, box.y + 150);
    await page.mouse.up();
    await expect(handle).toHaveAttribute("aria-valuenow", String(width));
    if (width < 600)
      await expect(panel.locator(".project-explorer")).toBeHidden();
    else
      await expect(panel.locator(".project-explorer")).toHaveCSS(
        "width",
        "240px",
      );
    await page.screenshot({
      path: info.outputPath(`project-width-${width}.png`),
    });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const language of [
    "en",
    "zh-TW",
    "es",
    "fr",
    "de",
    "ja",
    "ko",
    "zh-CN",
  ]) {
    await page.evaluate((value) => {
      localStorage.setItem("domos:language:v1", value);
      dispatchEvent(
        new StorageEvent("storage", {
          key: "domos:language:v1",
          newValue: value,
        }),
      );
    }, language);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(panel.locator("code")).toContainText(
      "export const item79 = 79;",
    );
    await page.screenshot({
      path: info.outputPath(`project-language-${language}.png`),
    });
  }
  await panel.locator(".project-source-scroll").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(
    panel.getByRole("button", { name: "引用到聊天", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    panel.getByRole("button", { name: "引用到聊天", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  const session = await page.context().newCDPSession(page);
  const heap = async () => {
    await session.send("HeapProfiler.collectGarbage");
    return (await session.send("Runtime.getHeapUsage")).usedSize;
  };
  const before = await heap();
  for (let i = 0; i < 10; i++) {
    await page
      .getByRole("complementary")
      .getByRole("button", { name: "关闭", exact: true })
      .click();
    await expect(panel).toHaveCount(0);
    await page.getByRole("button", { name: "Bot详情", exact: true }).click();
    await expect(panel.locator("code")).toContainText("item79");
    await expect(panel.locator("code")).toHaveCount(1);
  }
  const growth = (await heap()) - before;
  await writeFile(
    info.outputPath("project-heap.json"),
    JSON.stringify({ opens: 10, retainedBytes: growth }),
  );
  await info.attach("project-heap", {
    body: JSON.stringify({ opens: 10, retainedBytes: growth }),
    contentType: "application/json",
  });
  expect(growth).toBeLessThan(8 * 1024 * 1024);
});

test("project source search keeps the narrow panel readable in both themes", async ({
  page,
  service,
}, info) => {
  const client: RouterClient<AppRouter> = createORPCClient(
    new RPCLink({ url: `${service.url}/rpc` }),
  );
  const bot = (await client.bots.list())[0];
  if (!bot) throw new Error("Bot required");
  const project = await client.files.projectList({ botId: bot.id });
  await writeFile(
    join(project.directory, "hello.ts"),
    "export const title = '你好';",
  );
  await page.goto(service.url);
  await chooseDetail(await openDetails(page), "项目文件");
  const panel = page.getByRole("region", { name: "项目文件" });
  await panel.getByRole("searchbox", { name: "搜索项目文件" }).fill("hello");
  await panel.getByRole("button", { name: "hello.ts", exact: true }).click();
  await expect(panel.locator(".project-code code")).toContainText("你好");
  for (const theme of ["dark", "light"]) {
    await page.evaluate(
      (value) => document.documentElement.setAttribute("data-theme", value),
      theme,
    );
    await page.screenshot({ path: info.outputPath(`project-${theme}.png`) });
  }
  await panel.getByRole("button", { name: "返回目录" }).click();
  await expect(
    panel.getByRole("searchbox", { name: "搜索项目文件" }),
  ).toHaveValue("hello");
});
