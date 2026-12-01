import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AppUpdater } from "electron-updater";
import { afterEach, expect, test, vi } from "vitest";
import { DesktopUpdates } from "../src/updates.ts";

const roots: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    roots.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "domos-updates-"));
  roots.push(directory);
  const driver = Object.assign(new EventEmitter(), {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    checkForUpdates: vi.fn(async () => {
      driver.emit("update-available", {
        version: "0.1.0-alpha.2",
        releaseNotes: "A smaller update.",
      });
      return null;
    }),
    downloadUpdate: vi.fn(async () => {
      driver.emit("update-downloaded", { version: "0.1.0-alpha.2" });
      return ["installer.exe"];
    }),
    quitAndInstall: vi.fn(),
  });
  const prepare = vi.fn<(signal: AbortSignal) => Promise<string | undefined>>(
    async () => undefined,
  );
  const restore = vi.fn(async () => {});
  const stop = vi.fn(async () => {});
  const updates = new DesktopUpdates(
    "0.1.0-alpha.1",
    directory,
    driver as unknown as AppUpdater,
    {
      prepare,
      restore,
      stop,
      changed: vi.fn(),
    },
  );
  await updates.load();
  return { updates, driver, prepare, restore, stop, directory };
}

test("discovery requires a user action before download and never installs on ordinary quit", async () => {
  const { updates, driver } = await fixture();
  await updates.action("check");
  expect(updates.state.phase).toBe("available");
  expect(driver.downloadUpdate).not.toHaveBeenCalled();
  expect(driver.autoDownload).toBe(false);
  expect(driver.autoInstallOnAppQuit).toBe(false);
  expect((driver as unknown as AppUpdater).allowPrerelease).toBe(true);
  expect((driver as unknown as AppUpdater).allowDowngrade).toBe(false);
  expect(driver.quitAndInstall).not.toHaveBeenCalled();
});

test("a verified download waits for work and cancelling prevents late installation", async () => {
  vi.useFakeTimers();
  const { updates, driver, prepare, restore } = await fixture();
  prepare.mockResolvedValue("A Bot is working.");
  await updates.action("check");
  const download = updates.action("download");
  await vi.advanceTimersByTimeAsync(1);
  expect(updates.state).toMatchObject({
    phase: "waiting",
    reason: "A Bot is working.",
  });
  await updates.action("cancel");
  prepare.mockResolvedValue(undefined);
  await vi.advanceTimersByTimeAsync(5000);
  await download;
  expect(updates.state.phase).toBe("ready");
  expect(restore).toHaveBeenCalled();
  expect(driver.quitAndInstall).not.toHaveBeenCalled();
});

test("cancellation waits for an in-flight preparation before restoring the workspace", async () => {
  const { updates, driver, prepare, restore } = await fixture();
  const preparation = Promise.withResolvers<string | undefined>();
  prepare.mockReturnValue(preparation.promise);
  await updates.action("check");
  const download = updates.action("download");
  await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
  const cancellation = updates.action("cancel");
  expect(restore).not.toHaveBeenCalled();
  preparation.resolve(undefined);
  await Promise.all([download, cancellation]);
  expect(restore).toHaveBeenCalledOnce();
  expect(updates.state.phase).toBe("ready");
  expect(driver.quitAndInstall).not.toHaveBeenCalled();
});

test("an update that finishes downloading after shutdown cannot start installation", async () => {
  const { updates, driver, prepare } = await fixture();
  const transfer = Promise.withResolvers<string[]>();
  driver.downloadUpdate.mockReturnValue(transfer.promise);
  await updates.action("check");
  const download = updates.action("download");
  await updates.dispose();
  driver.emit("update-downloaded", { version: "0.1.0-alpha.2" });
  transfer.resolve(["installer.exe"]);
  await download;
  expect(prepare).not.toHaveBeenCalled();
  expect(driver.quitAndInstall).not.toHaveBeenCalled();
});

test("ordinary quit during service shutdown cancels the installer handoff", async () => {
  const { updates, driver, stop, restore, directory } = await fixture();
  const stopping = Promise.withResolvers<void>();
  stop.mockReturnValue(stopping.promise);
  await updates.action("check");
  const download = updates.action("download");
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
  const disposing = updates.dispose();
  stopping.resolve();
  await Promise.all([download, disposing]);
  expect(driver.quitAndInstall).not.toHaveBeenCalled();
  expect(restore).toHaveBeenCalledOnce();
  expect(
    JSON.parse(await readFile(join(directory, "updates.json"), "utf8"))
      .installingVersion,
  ).toBeUndefined();
});

test("repeated actions share one download and installation follows successful preparation", async () => {
  const { updates, driver, prepare, directory } = await fixture();
  await updates.action("check");
  await Promise.all([updates.action("download"), updates.action("download")]);
  expect(driver.downloadUpdate).toHaveBeenCalledTimes(1);
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(driver.quitAndInstall).toHaveBeenCalledWith(true, true);
  expect(
    JSON.parse(await readFile(join(directory, "updates.json"), "utf8"))
      .installingVersion,
  ).toBe("0.1.0-alpha.2");
});

test("preparation failure restores use and keeps the verified download for retry", async () => {
  const { updates, driver, prepare, restore } = await fixture();
  prepare.mockRejectedValueOnce(new Error("Draft save failed."));
  await updates.action("check");
  await updates.action("download");
  expect(updates.state).toMatchObject({ phase: "error", failure: "install" });
  expect(restore).toHaveBeenCalled();
  expect(driver.quitAndInstall).not.toHaveBeenCalled();
  await updates.action("install");
  expect(driver.downloadUpdate).toHaveBeenCalledTimes(1);
  expect(driver.quitAndInstall).toHaveBeenCalledTimes(1);
});

test("unknown progress stays unknown and errors cannot be replaced by late progress", async () => {
  const { updates, driver } = await fixture();
  await updates.action("check");
  driver.downloadUpdate.mockImplementation(async () => {
    driver.emit("download-progress", { total: 0, percent: 0 });
    expect(updates.state.progress).toBeUndefined();
    driver.emit("download-progress", { total: 100, percent: 100 });
    expect(updates.state.phase).toBe("verifying");
    throw new Error("Download failed.");
  });
  await updates.action("download");
  driver.emit("download-progress", { total: 100, percent: 50 });
  expect(updates.state).toMatchObject({ phase: "error", failure: "download" });
  expect(driver.quitAndInstall).not.toHaveBeenCalled();
});

test("defer survives restart and completion appears once after the new workspace is ready", async () => {
  const { updates, driver, directory, prepare, restore } = await fixture();
  await updates.action("check");
  await updates.action("later");
  await updates.action("check");
  expect(updates.state.hidden).toBe(true);
  await updates.action("download");
  const next = new DesktopUpdates(
    "0.1.0-alpha.2",
    directory,
    driver as unknown as AppUpdater,
    { prepare, restore, stop: async () => {}, changed: vi.fn() },
  );
  await next.load();
  expect(next.state.phase).toBe("idle");
  await next.ready();
  expect(next.state.phase).toBe("complete");
  await next.action("acknowledge");
  await next.ready();
  expect(next.state.phase).toBe("idle");
  next.dispose();
});

test("reopening the old version after an attempted install offers a verified retry", async () => {
  const { updates, driver, directory, prepare, restore } = await fixture();
  await updates.action("check");
  await updates.action("download");
  const reopened = new DesktopUpdates(
    "0.1.0-alpha.1",
    directory,
    driver as unknown as AppUpdater,
    {
      prepare,
      restore,
      stop: async () => {},
      changed: vi.fn(),
    },
  );
  await reopened.load();
  await reopened.ready();
  expect(reopened.state).toMatchObject({
    phase: "error",
    failure: "install",
    hidden: false,
  });
  await reopened.action("install");
  expect(reopened.state.phase).toBe("available");
  expect(driver.downloadUpdate).toHaveBeenCalledTimes(1);
  await reopened.dispose();
});
