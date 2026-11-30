import { EventEmitter } from "node:events";
import { expect, onTestFinished, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<
    string,
    (
      event: { sender: unknown; senderFrame: unknown },
      value?: unknown,
    ) => unknown
  >(),
}));
vi.mock("electron", () => ({
  ipcMain: {
    handle: (
      name: string,
      handler: (
        event: { sender: unknown; senderFrame: unknown },
        value?: unknown,
      ) => unknown,
    ) => mocks.handlers.set(name, handler),
  },
  nativeTheme: {
    on: vi.fn(),
    removeListener: vi.fn(),
    shouldUseDarkColors: true,
  },
  shell: { openExternal: vi.fn() },
}));
vi.mock("../src/windows.ts", () => ({
  createWindow: () => window,
}));

import { ConnectionSetup } from "../src/connection.ts";

let window: ReturnType<typeof createWindow>;
function createWindow() {
  const webContents = Object.assign(new EventEmitter(), {
    send: vi.fn(),
    setWindowOpenHandler: vi.fn(),
    mainFrame: { url: new URL("../src/setup.html", import.meta.url).href },
  });
  return Object.assign(new EventEmitter(), {
    webContents,
    setSize: vi.fn(),
    setMinimumSize: vi.fn(),
    setBackgroundColor: vi.fn(),
    setTitleBarOverlay: vi.fn(),
    loadFile: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    isDestroyed: () => false,
    close: vi.fn(),
  });
}

test.each(["linux", "win32", "darwin"])(
  "saved local startup starts before the renderer and shares its cancellation on %s",
  async (platform) => {
    const descriptor = Object.getOwnPropertyDescriptor(process, "platform");
    if (!descriptor) throw new Error("Process platform descriptor missing");
    Object.defineProperty(process, "platform", { value: platform });
    onTestFinished(() => {
      Object.defineProperty(process, "platform", descriptor);
    });
    window = createWindow();
    const local = vi.fn(
      (_runtime, _progress, signal: AbortSignal) =>
        new Promise<void>((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new Error("Cancelled")),
            {
              once: true,
            },
          );
        }),
    );
    const setup = new ConnectionSetup({
      instances: () => [],
      selected: () => undefined,
      local,
      remote: vi.fn(),
    });
    setup.open("", true);
    expect(local).toHaveBeenCalledTimes(1);
    const event = {
      sender: window.webContents,
      senderFrame: window.webContents.mainFrame,
    };
    const submit = mocks.handlers.get("setup:submit");
    const cancel = mocks.handlers.get("setup:cancel");
    if (!submit || !cancel) throw new Error("Setup handlers missing");
    const result = submit(event, { mode: "local", runtime: "native" });
    expect(local).toHaveBeenCalledTimes(1);
    cancel(event);
    await expect(result).resolves.toMatchObject({ ok: false, cancelled: true });
    expect(local).toHaveBeenCalledTimes(1);
  },
);

test.each(["linux", "win32", "darwin"])(
  "a startup failure reaches the renderer and permits retry on %s",
  async (platform) => {
    const descriptor = Object.getOwnPropertyDescriptor(process, "platform");
    if (!descriptor) throw new Error("Process platform descriptor missing");
    Object.defineProperty(process, "platform", { value: platform });
    onTestFinished(() => {
      Object.defineProperty(process, "platform", descriptor);
    });
    window = createWindow();
    const local = vi
      .fn()
      .mockRejectedValueOnce(new Error("Service unavailable"))
      .mockResolvedValueOnce(undefined);
    const setup = new ConnectionSetup({
      instances: () => [],
      selected: () => undefined,
      local,
      remote: vi.fn(),
    });
    setup.open("", true);
    await vi.waitFor(() => expect(window.show).toHaveBeenCalled());
    const event = {
      sender: window.webContents,
      senderFrame: window.webContents.mainFrame,
    };
    const submit = mocks.handlers.get("setup:submit");
    if (!submit) throw new Error("Setup handler missing");
    const input = { mode: "local", runtime: "native" };
    await expect(submit(event, input)).resolves.toMatchObject({
      ok: false,
      error: "Service unavailable",
    });
    expect(local).toHaveBeenCalledTimes(1);
    await expect(submit(event, input)).resolves.toEqual({ ok: true });
    expect(local).toHaveBeenCalledTimes(2);
    expect(window.close).toHaveBeenCalledOnce();
  },
);
