import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 850 });
  await page.addInitScript(() => {
    Math.random = () => 0.75;
  });
});

test("sample conversations show product interactions and retain their answers", async ({
  page,
}) => {
  await page.goto("/preview.html#bot/1/11");
  await expect(
    page.getByText("这次调研优先看什么？", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "开发效率", exact: true }).click();
  await expect(
    page.getByText("按开发效率继续整理。", { exact: true }),
  ).toBeVisible();
  await page.goto("/preview.html#bot/2/21");
  await expect(page.getByText("运行项目测试", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "批准", exact: true }).click();
  await expect(
    page.getByText("测试已完成：6 项通过。", { exact: true }),
  ).toBeVisible();
  await page.goto("/preview.html#bot/3/32");
  await expect(page.getByText("连接示例服务", { exact: true })).toBeVisible();
  await page.getByLabel("演示密钥").fill("demo-key");
  await page.getByRole("button", { name: "保存并继续", exact: true }).click();
  await expect(
    page.getByText("示例服务已连接。", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "demo-key",
  );
});

test("sample media and browser takeover use the product viewers", async ({
  page,
}) => {
  await page.goto("/preview.html#bot/3/31");
  await expect(
    page.getByRole("img", { name: "发布配图.png", exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-file-id="intro.wav"]')).toBeVisible();
  await expect(page.locator('[data-file-id="preview.mp4"]')).toBeVisible();
  await expect(page.locator('[data-file-id="brief.md"]')).toBeVisible();
  await page
    .getByRole("button", { name: "播放 提示音.wav", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "暂停 提示音.wav", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "暂停 提示音.wav", exact: true })
    .click();
  await page
    .getByRole("button", { name: "预览 产品预览.mp4", exact: true })
    .click();
  await expect(page.locator("video.file-media")).toHaveJSProperty(
    "readyState",
    4,
  );
  await page.keyboard.press("Escape");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "另存为 发布简报.md", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe("brief.md");
  await page.goto("/preview.html#bot/1/12");
  await page.getByRole("button", { name: "接管", exact: true }).click();
  await expect(
    page.getByRole("img", { name: /浏览器|电脑画面/ }),
  ).toBeVisible();
  const screen = page.getByRole("img", { name: "工作电脑画面", exact: true });
  const before = await screen.getAttribute("src");
  await screen.click();
  await expect(screen).not.toHaveAttribute("src", before ?? "");
  await page
    .getByRole("region", { name: "接管请求", exact: true })
    .getByRole("button", { name: "完成并继续", exact: true })
    .click();
  await expect(
    page.getByText("验证完成，已继续读取页面。", { exact: true }),
  ).toBeVisible();
  await page.goto("/preview.html#bot/2/22");
  await page.getByRole("button", { name: "接管", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "工作电脑画面", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("region", { name: "接管请求", exact: true })
    .getByRole("button", { name: "完成并继续", exact: true })
    .click();
  await expect(
    page.getByText("项目简报已确认，可以继续整理。", { exact: true }),
  ).toBeVisible();
});

test("each conversation keeps its presentation, draft and answer during navigation", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let count = 0;
    Math.random = () => (++count % 2 ? 0.25 : 0.75);
  });
  await page.goto("/preview.html#bot/1/11");
  const workspace = page.locator(".workspace");
  const first = await workspace.getAttribute("data-mode");
  await page.getByRole("button", { name: "开发效率", exact: true }).click();
  await page
    .getByRole("textbox", { name: "消息", exact: true })
    .fill("保留这份草稿");
  await page.getByRole("link", { name: /接着浏览网页/ }).click();
  await expect(workspace).toHaveAttribute(
    "data-mode",
    first === "im" ? "agent" : "im",
  );
  await page.getByRole("link", { name: /一起选调研方向/ }).click();
  await expect(workspace).toHaveAttribute("data-mode", first ?? "");
  await expect(
    page.getByRole("textbox", { name: "消息", exact: true }),
  ).toHaveText("保留这份草稿");
  await expect(
    page.getByText("按开发效率继续整理。", { exact: true }),
  ).toBeVisible();
});

test("the production workspace uses isolated demo data", async ({ page }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (/\/(rpc|hosting)\//.test(request.url())) requests.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1360, height: 850 });
  await page.goto("/preview.html");
  await expect(page.locator(".workspace")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(
    page.getByRole("button", { name: "Bot详情", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".sidebar")).toContainText("Momo");
  await expect(page.getByRole("article", { name: "Pip 的回复" })).toContainText(
    "搜索页做好了",
  );
  const work = page.getByRole("region", { name: "回合工作记录" });
  await expect(work).toHaveCount(1);
  expect(
    await work.evaluate((element) => {
      const reply = document.querySelector('article[aria-label="Pip 的回复"]');
      return (
        reply &&
        Boolean(
          element.compareDocumentPosition(reply) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        )
      );
    }),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "项目文件", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "消息", exact: true })
    .fill("检查搜索功能");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /^读取「search.ts」/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "停止生成", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "停止生成", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.getByRole("button", { name: "Bot详情", exact: true }).click();
  await page.getByRole("button", { name: "项目文件", exact: true }).click();
  await page.getByRole("button", { name: "src", exact: true }).click();
  await page.getByRole("button", { name: "search.ts", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "项目文件", exact: true }),
  ).toContainText("toLocaleLowerCase");

  await page.getByRole("button", { name: "用户菜单", exact: true }).click();
  await page.getByRole("menuitem", { name: "切换到 IM 聊天" }).click();
  await expect(page.locator(".workspace")).toHaveAttribute("data-mode", "im");
  await page.getByRole("button", { name: "切换电脑：本机" }).click();
  await page.getByRole("menuitem", { name: /工作室电脑/ }).click();
  await expect(page.locator(".sidebar")).toContainText("Nova");
  await expect(page.locator(".sidebar")).not.toContainText("Pip");
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("new conversations use the real composer and streaming renderer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 850 });
  await page.goto("/preview.html");
  await page.getByRole("link", { name: "Pip", exact: true }).hover();
  await page.getByRole("button", { name: "为 Pip 新建会话" }).click();
  await page
    .getByRole("textbox", { name: "消息", exact: true })
    .fill("请检查代码");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /^读取「search.ts」/ }),
  ).toBeVisible();
  const reply = page.getByRole("article", { name: "Pip 的回复" }).last();
  await expect(reply).toContainText("搜索页做好了", { timeout: 10_000 });
  expect((await reply.innerText()).length).toBeLessThan(200);
  await expect(reply).toContainText("查看实现", { timeout: 10_000 });
  await expect(page.getByRole("button", { name: "停止生成" })).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
