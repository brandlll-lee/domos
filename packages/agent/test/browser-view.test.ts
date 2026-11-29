import { afterEach, expect, test, vi } from "vitest";

const command = vi.hoisted(() => vi.fn());
vi.mock("../src/harness/browser-command.mjs", () => ({
  browserCommand: command,
}));
const entry = "../src/harness/browser-view.mjs";
const { openBrowserView } = await import(entry);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("browser frames use the current CSS viewport after a headed restart and resize", async () => {
  let socket: EventTarget | undefined;
  vi.stubGlobal(
    "WebSocket",
    class extends EventTarget {
      constructor() {
        super();
        socket = this;
        queueMicrotask(() => this.dispatchEvent(new Event("open")));
      }
      close() {}
      send() {}
    },
  );
  command.mockResolvedValueOnce({ session: "test" });
  const input = vi.fn(async (_command: Record<string, unknown>) => ({}));
  const view = await openBrowserView(
    async () => JSON.stringify({ enabled: true, port: 9222 }),
    new AbortController().signal,
    async () => {},
    input,
    "test",
  );
  if (!socket) throw new Error("Browser stream missing");
  for (const [seq, width, height] of [
    [1, 1008, 625],
    [2, 1262, 568],
  ]) {
    command.mockResolvedValueOnce({ result: [width, height] });
    socket.dispatchEvent(
      new MessageEvent("message", {
        data: JSON.stringify({
          type: "frame",
          seq,
          data: "jpeg",
          metadata: { deviceWidth: 1280, deviceHeight: 720, timestamp: seq },
        }),
      }),
    );
    expect(await view.next(new AbortController().signal)).toMatchObject({
      seq,
      width,
      height,
    });
  }
  const signal = AbortSignal.timeout(1000);
  const pointer = {
    type: "pointer",
    x: 10,
    y: 20,
    button: "left",
    modifiers: 8,
  };
  for (const event of ["down", "move", "up"])
    await view.send({ ...pointer, event }, signal);
  expect(input.mock.calls.map(([command]) => command)).toEqual([
    expect.objectContaining({ type: "mousePressed", modifiers: 8 }),
    expect.objectContaining({ type: "mouseMoved", modifiers: 8 }),
    expect.objectContaining({ type: "mouseReleased", modifiers: 8 }),
  ]);
  await view.send({ ...pointer, event: "down", modifiers: 2 }, signal);
  await view.send({ ...pointer, event: "up", modifiers: 0 }, signal);
  expect(input).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: "mouseReleased", modifiers: 0 }),
    signal,
    9222,
  );
  await view.close();
});
