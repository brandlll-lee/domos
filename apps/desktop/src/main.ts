import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { updateAction } from "@domos/hosting/desktop";
import {
  type InstallProgress,
  releaseSchema,
  writeConfiguration,
} from "@domos/hosting/install";
import {
  connectionLink,
  type Instance,
  instanceSchema,
  probeInstance,
} from "@domos/hosting/instance";
import { LocalStack } from "@domos/hosting/stack";
import {
  activateLanguage,
  type LanguagePreference,
  languagePreference,
  languages,
  resolveLanguage,
  t,
} from "@domos/ui/locale";
import { themes, windowOverlay } from "@domos/ui/tokens";
import {
  app,
  type BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  shell,
  Tray,
  webContents,
} from "electron";
import { autoUpdater } from "electron-updater";
import { z } from "zod";
import { ConnectionSetup } from "./connection.ts";
import { diagnostics } from "./diagnostics.ts";
import { desktopFile, desktopFileCache } from "./files.ts";
import { LocalHost, type ServiceState } from "./host.ts";
import { applicationIcon, applicationId } from "./icons.ts";
import { maintain } from "./maintenance.ts";
import { notificationSchema, notify } from "./notifications.ts";
import { DesktopUpdates } from "./updates.ts";
import { createWindow, prepareInstance, workspaceSource } from "./windows.ts";

let quitting = false;
let current: BrowserWindow | undefined;
let host: LocalHost;
let stack: LocalStack;
let instances: Instance[] = [];
let selected: string | undefined;
let hostingDirectory: string;
let containerDirectory: string;
let tray: Tray;
let busy = false;
let connection: ConnectionSetup;
let active: Awaited<ReturnType<typeof prepareInstance>> | undefined;
let switching: AbortController | undefined;
let transition: Promise<void> = Promise.resolve();
let unread: Record<string, number> = {};
let attentionSave: Promise<unknown> = Promise.resolve();
let language: LanguagePreference = "system";
let updates: DesktopUpdates | undefined;
let preparingUpdate = false;
let fileOperations = 0;
const heldServices = new Set<LocalHost | LocalStack>();
const stoppedServices = new Set<LocalHost | LocalStack>();

async function saveWorkspace(signal: AbortSignal) {
  const contents = active?.view.webContents;
  if (!contents || contents.isDestroyed()) return;
  await new Promise<void>((resolve, reject) => {
    const id = randomUUID();
    const cleanup = () => {
      clearTimeout(timer);
      ipcMain.removeListener("desktop:saved", saved);
      signal.removeEventListener("abort", aborted);
    };
    const aborted = () => {
      cleanup();
      reject(signal.reason);
    };
    const saved = (event: Electron.IpcMainEvent, value: unknown) => {
      if (event.sender !== contents || !workspaceSource(event)) return;
      const result = z
        .object({ id: z.string(), ok: z.boolean() })
        .safeParse(value);
      if (!result.success || result.data.id !== id) return;
      cleanup();
      if (result.data.ok) resolve();
      else reject(new Error(t("草稿保存失败，请重试。")));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(t("草稿保存未完成，请重试。")));
    }, 15_000);
    ipcMain.on("desktop:saved", saved);
    signal.addEventListener("abort", aborted, { once: true });
    contents.send("desktop:save", id);
  });
}

async function restoreUpdate() {
  const errors: unknown[] = [];
  try {
    for (const service of heldServices) {
      try {
        if (stoppedServices.has(service)) {
          await service.start(() => {}, AbortSignal.timeout(120_000));
          stoppedServices.delete(service);
        }
        await service.setMaintenance(false);
        heldServices.delete(service);
      } catch (error) {
        errors.push(error);
      }
    }
  } finally {
    preparingUpdate = false;
    active?.view.webContents.send("desktop:resume");
  }
  if (errors.length)
    throw new AggregateError(errors, errors.map(String).join("\n"));
}

async function prepareUpdate(signal: AbortSignal) {
  if (busy || switching) return t("正在处理电脑操作，完成后继续更新。");
  if (fileOperations) return t("文件传输尚未结束，完成后继续更新。");
  preparingUpdate = true;
  try {
    await saveWorkspace(signal);
    signal.throwIfAborted();
    for (const service of [host, stack]) {
      if (!service.running) continue;
      try {
        await service.setMaintenance(true);
        heldServices.add(service);
      } catch (error) {
        await restoreUpdate();
        return error instanceof Error
          ? error.message
          : t("尚未确认电脑空闲，请稍后重试。");
      }
      signal.throwIfAborted();
    }
    await attentionSave;
    signal.throwIfAborted();
  } catch (error) {
    await restoreUpdate();
    throw error;
  }
}

function serviceState(state: ServiceState = host.state) {
  const instance = instances.find((item) => item.id === selected);
  if (instance?.mode === "local" && (instance.runtime ?? "native") === "native")
    if (active && !active.view.webContents.isDestroyed())
      active.view.webContents.send("desktop:service", state);
}

async function save(nextInstances = instances, nextSelected = selected) {
  await writeConfiguration(join(app.getPath("userData"), "instances.json"), {
    instances: nextInstances,
    selected: nextSelected,
    hostingDirectory,
    containerDirectory,
  });
}

function updateMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Domos",
        submenu: [
          {
            label: t("打开本机 Domos"),
            click: () => void local().catch(failure),
          },
          { label: t("连接其他电脑…"), click: () => connection.open() },
          ...instances.map((instance) => ({
            label: instance.name,
            type: "radio" as const,
            checked: instance.id === selected,
            click: () => void connect(instance).catch(failure),
          })),
          { type: "separator" as const },
          { label: t("退出 Domos"), click: () => app.quit() },
        ],
      },
      {
        label: t("编辑"),
        submenu: [
          { role: "undo", label: t("撤销") },
          { role: "redo", label: t("重做") },
          { type: "separator" },
          { role: "cut", label: t("剪切") },
          { role: "copy", label: t("复制") },
          { role: "paste", label: t("粘贴") },
          { role: "selectAll", label: t("全选") },
        ],
      },
      {
        label: t("视图"),
        submenu: [
          { role: "reload", label: t("重新加载") },
          { role: "toggleDevTools", label: t("开发者工具") },
          { type: "separator" },
          { role: "resetZoom", label: t("实际大小") },
          { role: "zoomIn", label: t("放大") },
          { role: "zoomOut", label: t("缩小") },
          { role: "togglefullscreen", label: t("全屏") },
        ],
      },
    ]),
  );
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: t("打开 Domos"),
        click: () => {
          if (current) {
            current.show();
            current.focus();
          } else connection.open();
        },
      },
      { label: t("退出并停止托管"), click: () => app.quit() },
    ]),
  );
}

function failure(error: unknown) {
  const message =
    error instanceof Error ? error.message : t("连接未完成。请重试。");
  if (!active) {
    connection.open(message);
    return;
  }
  void dialog.showMessageBox({
    type: "error",
    message,
  });
}

function connect(
  instance: Instance,
  progress: (value: InstallProgress) => void = () => {},
  signal = new AbortController().signal,
  code?: string,
) {
  if (busy) return Promise.reject(new Error(t("请等待当前操作结束。")));
  switching?.abort(new Error(t("已选择另一台电脑。")));
  const controller = new AbortController();
  switching = controller;
  const pending = transition
    .catch(() => {})
    .then(() =>
      openWorkspace(
        instance,
        progress,
        AbortSignal.any([
          signal,
          controller.signal,
          AbortSignal.timeout(300_000),
        ]),
        code,
      ),
    );
  transition = pending;
  return pending.finally(() => {
    if (switching === controller) switching = undefined;
  });
}

async function openWorkspace(
  instance: Instance,
  progress: (value: InstallProgress) => void,
  signal: AbortSignal,
  code?: string,
) {
  const started = performance.now();
  signal.throwIfAborted();
  if (active && selected === instance.id) {
    if (
      instance.mode === "local" &&
      (instance.runtime ?? "native") === "native"
    )
      await host.start(progress, signal);
    return;
  }
  let session:
    | ((currentToken?: string) => Promise<{ token: string; expires: number }>)
    | undefined;
  let url = instance.url;
  if (instance.mode === "local") {
    const target = instance.runtime === "docker" ? stack : host;
    url = (await target.start(progress, signal)).origin;
    if (updates?.resuming) await target.setMaintenance(false);
    session = (currentToken) =>
      target.pair({ installationId: instance.id, currentToken });
  } else await probeInstance(url, signal);
  signal.throwIfAborted();
  if (!current) {
    current = createWindow("./preload.cjs", undefined, false);
    current.on("closed", () => {
      switching?.abort(new Error(t("窗口已关闭。")));
      active?.dispose();
      active = undefined;
      current = undefined;
    });
  }
  const window = current;
  const destination = new URL(url);
  if (code) destination.hash = new URLSearchParams({ pair: code }).toString();
  const next = await prepareInstance(
    window,
    destination.href,
    session,
    signal,
    () => connection.hide(),
  );
  diagnostics(hostingDirectory)({
    event: "startup",
    stage: "workspace-authorized",
    elapsedMs: Math.round(performance.now() - started),
  });
  try {
    const saved = { ...instance, url };
    const nextInstances = instances.some((item) => item.id === instance.id)
      ? instances.map((item) => (item.id === instance.id ? saved : item))
      : [...instances, saved];
    signal.throwIfAborted();
    await save(nextInstances, instance.id);
    if (signal.aborted) {
      await save();
      signal.throwIfAborted();
    }
    const previous = active;
    active = next;
    instances = nextInstances;
    selected = instance.id;
    host.recoveryEnabled =
      instance.mode === "local" && (instance.runtime ?? "native") === "native";
    updateMenu();
    if (previous) {
      const contents = previous.view.webContents;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(done, 1000);
        function done() {
          clearTimeout(timer);
          ipcMain.removeListener("desktop:left", left);
          resolve();
        }
        function left(event: Electron.IpcMainEvent) {
          if (
            event.sender === contents &&
            event.senderFrame === contents.mainFrame
          )
            done();
        }
        ipcMain.on("desktop:left", left);
        contents.send("desktop:leave");
      });
    }
    next.show();
    next.view.webContents.send("desktop:activated");
    serviceState();
    if (updates) {
      next.view.webContents.send("desktop:update", updates.state);
      void updates.ready();
    }
    previous?.dispose();
  } catch (error) {
    next.dispose();
    if (active) window.focus();
    throw error;
  }
}

async function local(
  runtime: "native" | "docker" = instances.find(
    (item) => item.id === selected && item.mode === "local",
  )?.runtime ?? "native",
  progress?: (value: InstallProgress) => void,
  signal?: AbortSignal,
) {
  let instance = instances.find(
    (item) => item.mode === "local" && (item.runtime ?? "native") === runtime,
  );
  if (!instance) {
    instance = {
      id: crypto.randomUUID(),
      name: runtime === "native" ? t("这台电脑") : t("这台电脑 · Docker"),
      mode: "local",
      runtime,
      url: "http://127.0.0.1",
    };
    const next = [...instances, instance];
    await save(next);
    instances = next;
  }
  await connect(instance, progress, signal);
}

async function remote(url: string, name: string, signal: AbortSignal) {
  const link = connectionLink(url);
  const { origin } = await probeInstance(link.origin, signal);
  signal.throwIfAborted();
  let instance = instances.find((item) => item.url === origin);
  if (!instance) {
    instance = { id: crypto.randomUUID(), name, mode: "existing", url: origin };
  }
  await connect(instance, undefined, signal, link.code);
}

async function main() {
  if (app.isPackaged) {
    const profile =
      app.commandLine.getSwitchValue("user-data-dir") ||
      join(app.getPath("appData"), "@domos", "desktop");
    await mkdir(profile, { recursive: true });
    app.setPath("userData", profile);
  }
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  if (process.platform === "win32") app.setAppUserModelId(applicationId);
  await app.whenReady();
  app.dock?.setIcon(applicationIcon);
  const resource = fileURLToPath(new URL(".", import.meta.url));
  const runtime = app.isPackaged
    ? join(process.resourcesPath, "runtime")
    : join(resource, "../runtime");
  const release = releaseSchema.parse(
    JSON.parse(await readFile(join(runtime, "release.json"), "utf8")),
  );
  release.staticDir = join(runtime, release.staticDir);

  hostingDirectory = join(app.getPath("userData"), "hosting");
  containerDirectory = join(app.getPath("userData"), "container");
  try {
    unread = z
      .record(z.uuid(), z.number().int().nonnegative())
      .parse(
        JSON.parse(
          await readFile(
            join(app.getPath("userData"), "attention.json"),
            "utf8",
          ),
        ),
      );
  } catch {
    unread = {};
  }
  try {
    const stored = z
      .object({
        instances: z.array(instanceSchema),
        selected: z.uuid().optional(),
        hostingDirectory: z.string().optional(),
        containerDirectory: z.string().optional(),
      })
      .parse(
        JSON.parse(
          await readFile(
            join(app.getPath("userData"), "instances.json"),
            "utf8",
          ),
        ),
      );
    instances = stored.instances;
    language = "zh-CN";
    selected = stored.selected;
    hostingDirectory = stored.hostingDirectory ?? hostingDirectory;
    containerDirectory = stored.containerDirectory ?? containerDirectory;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      await dialog.showMessageBox({
        type: "warning",
        message: t("连接配置无法读取。请重新连接。"),
      });
  }
  try {
    const stored = JSON.parse(
      await readFile(join(app.getPath("userData"), "language.json"), "utf8"),
    );
    language = languagePreference(stored.preference);
  } catch {
    await writeConfiguration(join(app.getPath("userData"), "language.json"), {
      preference: language,
    }).catch((error) =>
      console.warn("Could not save application language", error),
    );
  }
  await activateLanguage(
    resolveLanguage(language, app.getPreferredSystemLanguages()),
  );
  host = new LocalHost(hostingDirectory, release, runtime, serviceState);
  stack = new LocalStack(containerDirectory, release);
  connection = new ConnectionSetup({
    instances: () => instances,
    selected: () => instances.find((item) => item.id === selected),
    local,
    remote,
  });
  tray = new Tray(applicationIcon.resize({ width: 20, height: 20 }));
  tray.setToolTip("Domos");
  const restore = () => {
    if (current) {
      current.show();
      current.focus();
    } else connection.open();
  };
  tray.on("click", restore);
  const handle = (
    name: string,
    run: (input: unknown) => Promise<unknown>,
    exclusive = true,
  ) =>
    ipcMain.handle(name, async (event, input) => {
      const instance = instances.find((item) => item.id === selected);
      if (
        (name === "desktop:appearance" || name === "desktop:language") &&
        workspaceSource(event)
      ) {
        return { ok: true, value: await run(input) };
      }
      if (
        !instance ||
        !current ||
        event.sender !== active?.view.webContents ||
        event.senderFrame !== active.view.webContents.mainFrame ||
        new URL(event.senderFrame.url).origin !== new URL(instance.url).origin
      )
        throw new Error(t("请求来源无效。"));
      if (
        (name === "desktop:prepare" || name === "desktop:maintain") &&
        instance.mode !== "local"
      )
        return { ok: false, error: t("请先打开本机 Domos，再管理本机托管。") };
      if (
        preparingUpdate &&
        name !== "desktop:update" &&
        name !== "desktop:state"
      )
        return { ok: false, error: t("正在准备应用更新。") };
      if (exclusive && (busy || switching))
        return { ok: false, error: t("请等待当前操作结束。") };
      if (exclusive) busy = true;
      try {
        return { ok: true, value: await run(input) };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : t("操作未完成。"),
        };
      } finally {
        if (exclusive) busy = false;
      }
    });
  handle(
    "desktop:language",
    async (input) => {
      if (input !== undefined) {
        const preference = z
          .enum(["system", ...languages.map((item) => item.id)])
          .parse(input);
        await activateLanguage(
          resolveLanguage(preference, app.getPreferredSystemLanguages()),
        );
        try {
          await writeConfiguration(
            join(app.getPath("userData"), "language.json"),
            { preference },
          );
        } catch (error) {
          await activateLanguage(
            resolveLanguage(language, app.getPreferredSystemLanguages()),
          );
          throw error;
        }
        language = preference;
        updateMenu();
        for (const contents of webContents.getAllWebContents())
          contents.send("desktop:language", language);
      }
      return { preference: language };
    },
    false,
  );
  handle(
    "desktop:appearance",
    async (input) => {
      const theme = z.enum(["light", "dark"]).parse(input);
      current?.setBackgroundColor(themes[theme].frame);
      if (process.platform === "linux")
        current?.setTitleBarOverlay({
          ...windowOverlay,
          symbolColor: themes[theme].text,
        });
    },
    false,
  );
  handle(
    "desktop:menu",
    async (input) => {
      const scope = z.literal("environment").optional().parse(input);
      const application = Menu.getApplicationMenu();
      const menu =
        scope === "environment" ? application?.items[0]?.submenu : application;
      if (current && menu)
        await new Promise<void>((resolve) =>
          menu.popup({ window: current, callback: resolve }),
        );
    },
    false,
  );
  handle(
    "desktop:file",
    async (input) => {
      const instance = instances.find((item) => item.id === selected);
      if (!current || !instance) throw new Error(t("窗口不可用。"));
      fileOperations++;
      try {
        return await desktopFile(
          current,
          instance.url,
          input,
          active?.view.webContents,
        );
      } finally {
        fileOperations--;
      }
    },
    false,
  );
  handle(
    "desktop:update",
    async (input) => {
      const action = updateAction.parse(input);
      if (!updates) return null;
      if (action === "release") {
        await shell.openExternal(
          "https://github.com/brandlll-lee/domos/releases",
        );
        return updates.state;
      }
      if (action !== "state") await updates.action(action);
      return updates.state;
    },
    false,
  );
  handle("desktop:file-cache", async (input) => {
    const action = z.enum(["usage", "clear"]).parse(input);
    const instance = instances.find((item) => item.id === selected);
    if (!instance) throw new Error(t("电脑不可用。"));
    return desktopFileCache(instance.url, action);
  });
  handle("desktop:prepare", async () => {
    if (!release.workImage)
      throw new Error(t("此开发包未包含 Docker 发布清单。请使用正式发布包。"));
    return { image: release.workImage, proxyImage: release.proxyImage };
  });
  handle(
    "desktop:state",
    async () => ({
      instances: instances.map(({ id, name, mode, runtime }) => ({
        id,
        name,
        mode,
        runtime,
        unread: unread[id] ?? 0,
      })),
      selected,
      running: host.running || stack.running,
      mode: instances.find((item) => item.id === selected)?.mode,
      runtime:
        instances.find((item) => item.id === selected)?.runtime ?? "native",
      service: instances.some(
        (item) =>
          item.id === selected &&
          item.mode === "local" &&
          (item.runtime ?? "native") === "native",
      )
        ? host.state
        : undefined,
    }),
    false,
  );
  handle(
    "desktop:unread",
    async (input) => {
      const count = z
        .number()
        .int()
        .nonnegative()
        .max(1_000_000_000)
        .parse(input);
      if (!selected) throw new Error(t("工作区不可用。"));
      unread[selected] = count;
      app.setBadgeCount(
        Object.entries(unread)
          .filter(([id]) => instances.some((item) => item.id === id))
          .reduce((sum, [, count]) => sum + count, 0),
      );
      attentionSave = attentionSave
        .catch(() => {})
        .then(() =>
          writeConfiguration(
            join(app.getPath("userData"), "attention.json"),
            unread,
          ),
        );
      await attentionSave;
    },
    false,
  );
  handle(
    "desktop:notify",
    async (input) => {
      const value = notificationSchema.parse(input);
      const instance = instances.find((item) => item.id === selected);
      if (!instance) throw new Error(t("工作区不可用。"));
      if (current?.isFocused() && current.isVisible() && !current.isMinimized())
        return { shown: false };
      return notify(instance.id, value, () => {
        void (async () => {
          const saved = instances.find((item) => item.id === instance.id);
          if (!saved) throw new Error(t("电脑连接已移除。"));
          await connect(saved);
          current?.show();
          current?.focus();
          active?.view.webContents.send("desktop:chat-target", value);
        })().catch(failure);
      });
    },
    false,
  );
  handle(
    "desktop:connection",
    async (input) => {
      const value = z
        .discriminatedUnion("action", [
          z.object({ action: z.literal("select"), id: z.uuid() }),
          z.object({ action: z.literal("remove"), id: z.uuid() }),
          z.object({ action: z.literal("add") }),
          z.object({ action: z.literal("cancel") }),
          z.object({ action: z.literal("recover") }),
        ])
        .parse(input);
      if (value.action === "add") return connection.open("", false, true);
      if (value.action === "cancel")
        return switching?.abort(new Error(t("连接已取消。")));
      if (value.action === "recover") {
        const current = instances.find((item) => item.id === selected);
        if (
          current?.mode !== "local" ||
          (current.runtime ?? "native") !== "native"
        )
          throw new Error(t("当前工作区不使用本机服务。"));
        if (busy || switching) throw new Error(t("请等待当前操作结束。"));
        busy = true;
        try {
          await host.start(() => {}, AbortSignal.timeout(90_000));
        } finally {
          busy = false;
        }
        return;
      }
      const instance = instances.find((item) => item.id === value.id);
      if (!instance) throw new Error(t("连接不存在。请刷新后重试。"));
      if (value.action === "select") return connect(instance);
      if (instance.id === selected) throw new Error(t("请先切换到其他电脑。"));
      if (instance.mode === "local") throw new Error(t("本机连接需要保留。"));
      if (switching || busy) throw new Error(t("请等待当前操作结束。"));
      if (!current) throw new Error(t("窗口不可用。"));
      busy = true;
      try {
        const confirmed = await dialog.showMessageBox(current, {
          type: "question",
          message: t("移除“{0}”的连接？", [instance.name]),
          detail: t("这不会删除该电脑上的 Bot、聊天或文件。"),
          buttons: [t("取消"), t("移除连接")],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (confirmed.response !== 1) return;
        const nextInstances = instances.filter(
          (item) => item.id !== instance.id,
        );
        await save(nextInstances);
        instances = nextInstances;
        updateMenu();
      } finally {
        busy = false;
      }
    },
    false,
  );
  ipcMain.on("desktop:connected", (event) => {
    if (event.sender === active?.view.webContents && workspaceSource(event))
      event.sender.send("desktop:activated");
  });
  handle("desktop:maintain", async (input) => {
    const container =
      instances.find((item) => item.id === selected)?.runtime === "docker";
    const result = await maintain(container ? stack : host, input);
    if (result?.directory) {
      if (container) {
        containerDirectory = result.directory;
        stack = new LocalStack(containerDirectory, release);
      } else {
        hostingDirectory = result.directory;
        host = new LocalHost(hostingDirectory, release, runtime, serviceState);
      }
      await save();
    }
    return result;
  });
  updateMenu();
  app.on("second-instance", restore);
  app.on("activate", restore);
  app.on("window-all-closed", () => {
    if (!quitting && !host.running && !stack.running) app.quit();
  });
  app.on("before-quit", (event) => {
    if (quitting) return;
    if (updates?.exiting) {
      quitting = true;
      tray.destroy();
      return;
    }
    event.preventDefault();
    quitting = true;
    tray.destroy();
    void (async () => {
      await updates?.dispose();
      await Promise.allSettled([host.stop(), stack.stop()]);
      app.quit();
    })();
  });
  if (app.isPackaged && process.platform === "win32") {
    updates = new DesktopUpdates(
      app.getVersion(),
      app.getPath("userData"),
      autoUpdater,
      {
        prepare: prepareUpdate,
        async stop() {
          for (const service of heldServices) {
            stoppedServices.add(service);
            await service.stop();
          }
        },
        restore: restoreUpdate,
        changed: (state) => {
          if (active && !active.view.webContents.isDestroyed())
            active.view.webContents.send("desktop:update", state);
        },
      },
      await readFile(join(resource, "release-notes.md"), "utf8"),
    );
    await updates.load();
  }
  const saved = instances.find((item) => item.id === selected);
  if (saved?.mode === "local") connection.open("", true);
  else if (saved) {
    try {
      await connect(saved);
    } catch (error) {
      failure(error);
    }
  } else connection.open();
}

main().catch(() => {
  dialog.showErrorBox(t("Domos 启动失败"), t("请检查安装文件和目录权限。"));
  app.quit();
});
