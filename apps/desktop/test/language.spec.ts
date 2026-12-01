import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { test } from "./electron.ts";
import { workspacePage } from "./pages.ts";

test("new desktop installations retain the system preference after setup", async ({
  launchElectron,
}) => {
  const profile = await mkdtemp(join(tmpdir(), "domos-system-language-"));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== "ELECTRON_RUN_AS_NODE",
    ),
  );
  try {
    for (let start = 0; start < 2; start++) {
      const desktop = await launchElectron({
        executablePath: createRequire(
          new URL("../package.json", import.meta.url),
        )("electron") as string,
        args: [
          fileURLToPath(new URL("./entry.mjs", import.meta.url)),
          `--test-data-dir=${profile}`,
        ],
        env,
      });
      try {
        await expect
          .poll(() =>
            readFile(join(profile, "language.json"), "utf8").then(
              (text) => JSON.parse(text),
              () => null,
            ),
          )
          .toEqual({ preference: "system" });
      } finally {
        await desktop.close();
      }
      await writeFile(
        join(profile, "instances.json"),
        JSON.stringify({ instances: [] }),
      );
    }
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("desktop language persists across workspaces and restarts and updates native menus", async ({
  launchElectron,
}, info) => {
  test.setTimeout(90_000);
  const directory = await mkdtemp(join(tmpdir(), "domos-language-"));
  const servers = [];
  const profile = join(directory, "profile");
  await mkdir(profile);
  for (const name of ["a", "b"]) {
    const folder = join(directory, name);
    await mkdir(folder);
    const worker = fork(
      fileURLToPath(
        new URL("../../api/test/fixtures/web-server.ts", import.meta.url),
      ),
      [join(folder, "agent.sqlite"), "0", "hosting"],
      { silent: true, execArgv: [] },
    );
    worker.stdout?.resume();
    worker.stderr?.resume();
    const [ready] = await once(worker, "message");
    servers.push({
      worker,
      id: crypto.randomUUID(),
      name,
      pairing: ready.pairing as string,
      url: `http://127.0.0.1:${ready.port}`,
    });
  }
  const [a, b] = servers;
  if (!a || !b) throw new Error("Servers missing");
  await writeFile(
    join(profile, "instances.json"),
    JSON.stringify({
      instances: servers.map(({ id, name, url }) => ({
        id,
        name,
        url,
        mode: "existing",
      })),
      selected: a.id,
    }),
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== "ELECTRON_RUN_AS_NODE",
    ),
  );
  const launch = () =>
    launchElectron({
      executablePath: createRequire(
        new URL("../package.json", import.meta.url),
      )("electron") as string,
      args: [
        fileURLToPath(new URL("./entry.mjs", import.meta.url)),
        `--test-data-dir=${profile}`,
      ],
      env,
    });
  let desktop = await launch();
  try {
    const page = await workspacePage(desktop, a.url);
    await page.getByLabel("配对码", { exact: true }).fill(a.pairing);
    await page.getByRole("button", { name: "确认配对", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await expect(page.getByRole("textbox")).toBeEnabled();
    await page.locator('.panel-resizer[data-side="sidebar"]').press("Home");
    await expect(
      page.locator('.workspace-panel[data-side="sidebar"]'),
    ).not.toHaveAttribute("data-morphing");
    await expect(page.locator(".environment-trigger")).toHaveCSS(
      "width",
      "40px",
    );
    const change = await page.evaluate(() =>
      window.domosDesktop?.language("zh-TW"),
    );
    expect(change).toMatchObject({ ok: true, value: { preference: "zh-TW" } });
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
    expect(
      JSON.parse(await readFile(join(profile, "language.json"), "utf8")),
    ).toEqual({ preference: "zh-TW" });
    await page.screenshot({ path: info.outputPath("language-rail.png") });
    await expect(
      page.evaluate(() => window.domosDesktop?.language("invalid" as "en")),
    ).rejects.toThrow();
    expect(
      await desktop.evaluate(({ Menu }) =>
        Menu.getApplicationMenu()?.items.map((item) => item.label),
      ),
    ).toContain("編輯");
    await page.evaluate((id) => {
      void window.domosDesktop?.connection({ action: "select", id });
    }, b.id);
    const next = await workspacePage(desktop, b.url);
    await expect(next.locator("html")).toHaveAttribute("lang", "zh-TW");
    await next.getByLabel("配對碼", { exact: true }).fill(b.pairing);
    await next.getByRole("button", { name: "確認配對", exact: true }).click();
    await expect(next.getByRole("textbox")).toBeEnabled();
    await next.evaluate(() => {
      void window.domosDesktop?.connection({ action: "add" });
    });
    let setup: import("@playwright/test").Page | undefined;
    await expect
      .poll(() => {
        setup = desktop
          .context()
          .pages()
          .find((page) => page.url().endsWith("/setup.html"));
        return Boolean(setup);
      })
      .toBe(true);
    if (!setup) throw new Error("Setup page missing");
    await expect(setup.locator("html")).toHaveAttribute("lang", "zh-TW");
    await expect(setup.getByRole("heading", { level: 1 })).toHaveText(
      "連接另一台 Domos 電腦",
    );
    await setup.close();
    await desktop.close();
    desktop = await launch();
    const restored = await workspacePage(desktop, b.url);
    await expect(restored.locator("html")).toHaveAttribute("lang", "zh-TW");
    expect(
      await restored.evaluate(() => window.domosDesktop?.language()),
    ).toMatchObject({ ok: true, value: { preference: "zh-TW" } });
  } finally {
    await desktop.close();
    for (const { worker } of servers) {
      if (worker.exitCode === null) {
        const exited = once(worker, "exit");
        worker.disconnect();
        await exited;
      }
    }
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
