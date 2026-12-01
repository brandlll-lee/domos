import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect } from "@playwright/test";
import { stringify } from "yaml";
import { test } from "./electron.ts";

test("the Windows updater selects release channels and verifies downloaded bytes", async ({
  launchElectron,
}) => {
  test.skip(process.platform !== "win32", "Windows installer updates");
  const directory = await mkdtemp(join(tmpdir(), "domos-update-feed-"));
  const require = createRequire(import.meta.url);
  const browserRequire = createRequire(
    require.resolve("@playwright/test/package.json"),
  );
  const loader = join(
    dirname(browserRequire.resolve("playwright-core/package.json")),
    "lib/server/electron/loader.js",
  );
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify({
      name: "domos-update-test",
      version: "0.1.0-alpha.1",
      main: "main.cjs",
    }),
  );
  await writeFile(
    join(directory, "main.cjs"),
    `require(${JSON.stringify(loader)}); globalThis.UpdateDriver = require(${JSON.stringify(require.resolve("electron-updater"))}).NsisUpdater; const { app, BrowserWindow } = require('electron'); app.setPath('userData', ${JSON.stringify(directory)}); app.whenReady().then(() => new BrowserWindow({show:false}));`,
  );
  await writeFile(
    join(directory, "dev-app-update.yml"),
    "updaterCacheDirName: downloads\n",
  );
  let version = "0.1.0-alpha.2";
  let missing = false;
  let damaged = false;
  const bytes = Buffer.from("Windows update transport fixture");
  const requested: string[] = [];
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    requested.push(path);
    if (path.endsWith(".atom")) {
      response.end(
        `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Update</title><link href="http://localhost/test/app/releases/tag/v${version}"/><content>Release notes</content></entry></feed>`,
      );
    } else if (
      !missing &&
      path.endsWith(version.includes("-") ? "/alpha.yml" : "/latest.yml")
    ) {
      response.end(
        stringify({
          version,
          files: [
            {
              url: "Domos.exe",
              size: bytes.length,
              sha512: createHash("sha512").update(bytes).digest("base64"),
            },
          ],
          releaseDate: "2026-12-01T00:00:00.000Z",
        }),
      );
    } else if (!missing && path.endsWith("/Domos.exe")) {
      response.end(damaged ? Buffer.from("damaged update") : bytes);
    } else {
      response.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing test server address");
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  delete env.ELECTRON_RUN_AS_NODE;
  env.LOCALAPPDATA = join(directory, "cache");
  const desktop = await launchElectron({
    executablePath: require("electron") as string,
    args: [directory],
    env,
  });
  try {
    const updater = await desktop.evaluateHandle(
      async ({ app }, input) => {
        await app.whenReady();
        const { UpdateDriver } = globalThis as unknown as {
          UpdateDriver: typeof import("electron-updater").NsisUpdater;
        };
        const updater = new UpdateDriver({
          provider: "github",
          owner: "test",
          repo: "app",
          host: input.host,
          protocol: "http",
        });
        updater.forceDevUpdateConfig = true;
        updater.autoDownload = false;
        updater.autoInstallOnAppQuit = false;
        updater.allowDowngrade = false;
        updater.disableWebInstaller = true;
        updater.disableDifferentialDownload = true;
        updater.logger = null;
        updater.on("error", () => {});
        return updater;
      },
      {
        host: `127.0.0.1:${address.port}`,
      },
    );
    expect(
      await updater.evaluate(
        async (updater) =>
          (await updater.checkForUpdates())?.updateInfo.version,
      ),
    ).toBe(version);
    expect(requested.some((path) => path.endsWith("/alpha.yml"))).toBe(true);
    expect(requested.some((path) => path.endsWith("/Domos.exe"))).toBe(false);
    const files = await updater.evaluate((updater) => updater.downloadUpdate());
    if (!files[0]) throw new Error("Update download returned no file");
    expect(await readFile(files[0])).toEqual(bytes);
    version = "0.1.0";
    expect(
      await updater.evaluate(
        async (updater) =>
          (await updater.checkForUpdates())?.updateInfo.version,
      ),
    ).toBe(version);
    expect(requested.some((path) => path.endsWith("/latest.yml"))).toBe(true);
    version = "0.0.9";
    expect(
      await updater.evaluate(
        async (updater) => (await updater.checkForUpdates())?.downloadPromise,
      ),
    ).toBeUndefined();
    version = "0.1.0-alpha.1";
    expect(
      await updater.evaluate(
        async (updater) => (await updater.checkForUpdates())?.downloadPromise,
      ),
    ).toBeUndefined();
    version = "0.1.0-alpha.3";
    damaged = true;
    await updater.evaluate((updater) => updater.checkForUpdates());
    await expect(
      updater.evaluate((updater) => updater.downloadUpdate()),
    ).rejects.toThrow(/checksum mismatch/);
    missing = true;
    await expect(
      updater.evaluate((updater) => updater.checkForUpdates()),
    ).rejects.toThrow(/404|Cannot find/);
  } finally {
    await desktop.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(directory, { recursive: true, force: true });
  }
});
