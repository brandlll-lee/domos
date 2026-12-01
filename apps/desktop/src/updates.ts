import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { UpdateAction, UpdateState } from "@domos/hosting/desktop";
import { writeConfiguration } from "@domos/hosting/install";
import type { AppUpdater } from "electron-updater";
import { z } from "zod";

const journalSchema = z.object({
  deferredVersion: z.string().optional(),
  installingVersion: z.string().optional(),
});

export class DesktopUpdates {
  state: UpdateState;
  private journal: z.infer<typeof journalSchema> = {};
  private readonly file: string;
  private intent?: AbortController;
  private installation?: Promise<void>;
  private verified = false;
  private timer?: ReturnType<typeof setTimeout>;
  private started = false;
  private disposed = false;
  resuming = false;
  exiting = false;

  constructor(
    version: string,
    directory: string,
    private readonly updater: AppUpdater,
    private readonly lifecycle: {
      prepare(signal: AbortSignal): Promise<string | undefined>;
      stop(): Promise<void>;
      restore(): Promise<void>;
      changed(state: UpdateState): void;
    },
    notes?: string,
  ) {
    this.state = { phase: "idle", currentVersion: version, notes };
    this.file = join(directory, "updates.json");
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = version.includes("-");
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;
    updater.logger = null;
    updater.on("update-available", (info) => {
      if (this.state.phase !== "checking") return;
      const notes =
        typeof info.releaseNotes === "string"
          ? info.releaseNotes
          : info.releaseNotes?.map((entry) => entry.note).join("\n");
      this.verified = false;
      this.publish({
        phase: "available",
        version: info.version,
        notes: notes?.slice(0, 20_000),
        hidden: this.journal.deferredVersion === info.version,
      });
    });
    updater.on("update-not-available", () => {
      if (this.state.phase === "checking")
        this.publish({ phase: "latest", hidden: true });
    });
    updater.on("download-progress", (info) => {
      if (
        this.state.phase !== "downloading" &&
        this.state.phase !== "verifying"
      )
        return;
      const progress =
        info.total > 0 && Number.isFinite(info.percent)
          ? Math.max(0, Math.min(100, Math.floor(info.percent)))
          : undefined;
      this.publish({
        phase: progress === 100 ? "verifying" : "downloading",
        progress,
      });
    });
    updater.on("update-downloaded", (info) => {
      if (
        info.version !== this.state.version ||
        !["downloading", "verifying"].includes(this.state.phase)
      )
        return;
      this.verified = true;
      this.publish({ phase: "ready", progress: undefined });
    });
    updater.on("error", () => {
      if (this.state.phase === "installing") void this.failedInstall();
    });
  }

  private publish(patch: Partial<UpdateState>) {
    this.state = { ...this.state, ...patch };
    this.lifecycle.changed(this.state);
  }

  async load() {
    try {
      this.journal = journalSchema.parse(
        JSON.parse(await readFile(this.file, "utf8")),
      );
      this.resuming = this.journal.installingVersion !== undefined;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        this.publish({ phase: "error", failure: "check" });
    }
  }

  async ready() {
    if (this.disposed) return;
    if (this.journal.installingVersion)
      this.publish({
        phase:
          this.journal.installingVersion === this.state.currentVersion
            ? "complete"
            : "error",
        failure:
          this.journal.installingVersion === this.state.currentVersion
            ? undefined
            : "install",
        version: this.journal.installingVersion,
        hidden: this.journal.installingVersion === this.state.currentVersion,
      });
    if (this.started) return;
    this.started = true;
    const check = async () => {
      if (["idle", "latest", "available"].includes(this.state.phase))
        await this.action("check");
      if (this.disposed) return;
      this.timer = setTimeout(check, 6 * 60 * 60_000);
      this.timer.unref();
    };
    this.timer = setTimeout(check, 60_000);
    this.timer.unref();
  }

  async action(action: UpdateAction) {
    if (action === "state" || this.disposed) return;
    if (action === "later" && this.state.version) {
      this.journal.deferredVersion = this.state.version;
      await writeConfiguration(this.file, this.journal);
      this.publish({ hidden: true });
    } else if (action === "acknowledge" && this.state.phase === "complete") {
      delete this.journal.installingVersion;
      await writeConfiguration(this.file, this.journal);
      this.publish({ phase: "idle", hidden: true });
    } else if (
      action === "cancel" &&
      this.intent &&
      this.state.phase === "waiting"
    ) {
      this.intent.abort();
      await this.installation;
    } else if (
      action === "check" &&
      ["idle", "latest", "available", "error"].includes(this.state.phase) &&
      !this.verified
    ) {
      this.publish({
        phase: "checking",
        failure: undefined,
        reason: undefined,
      });
      try {
        await this.updater.checkForUpdates();
        if (this.state.phase === "checking")
          this.publish({ phase: "latest", hidden: true });
      } catch {
        this.publish({ phase: "error", failure: "check", hidden: false });
      }
    } else if (
      action === "download" &&
      this.state.version &&
      !this.verified &&
      ["available", "error"].includes(this.state.phase)
    ) {
      this.publish({
        phase: "downloading",
        progress: undefined,
        failure: undefined,
        hidden: false,
      });
      try {
        await this.updater.downloadUpdate();
        if (!this.verified) throw new Error("Update was not verified");
      } catch {
        this.publish({ phase: "error", failure: "download" });
        return;
      }
      await this.install();
    } else if (
      action === "install" &&
      this.state.phase === "error" &&
      !this.verified
    ) {
      await this.action("check");
    } else if (
      action === "install" &&
      this.verified &&
      ["ready", "error"].includes(this.state.phase)
    ) {
      await this.install();
    }
  }

  private install() {
    if (this.disposed) return Promise.resolve();
    this.installation ??= this.runInstallation().finally(() => {
      this.installation = undefined;
    });
    return this.installation;
  }

  private async runInstallation() {
    const intent = new AbortController();
    this.intent = intent;
    this.publish({ phase: "waiting", failure: undefined, hidden: false });
    try {
      while (true) {
        intent.signal.throwIfAborted();
        const reason = await this.lifecycle.prepare(intent.signal);
        intent.signal.throwIfAborted();
        if (!reason) break;
        this.publish({ reason });
        await wait(2000, undefined, { signal: intent.signal });
      }
      this.journal.installingVersion = this.state.version;
      await writeConfiguration(this.file, this.journal);
      intent.signal.throwIfAborted();
      this.publish({ phase: "installing", reason: undefined });
      await this.lifecycle.stop();
      intent.signal.throwIfAborted();
      this.exiting = true;
      this.updater.quitAndInstall(true, true);
    } catch {
      if (intent.signal.aborted) {
        try {
          if (this.journal.installingVersion) {
            delete this.journal.installingVersion;
            await writeConfiguration(this.file, this.journal);
          }
          await this.lifecycle.restore();
          this.publish({ phase: "ready", reason: undefined });
        } catch {
          await this.failedInstall();
        }
      } else await this.failedInstall();
    } finally {
      if (this.intent === intent) this.intent = undefined;
    }
  }

  private async failedInstall() {
    if (this.state.phase === "error" && this.state.failure === "install")
      return;
    this.publish({ phase: "error", failure: "install" });
    this.exiting = false;
    delete this.journal.installingVersion;
    await writeConfiguration(this.file, this.journal).catch(() => {});
    try {
      await this.lifecycle.restore();
    } catch (error) {
      this.publish({
        reason: error instanceof Error ? error.message : undefined,
      });
    }
  }

  async dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    this.intent?.abort();
    await this.installation;
  }
}
