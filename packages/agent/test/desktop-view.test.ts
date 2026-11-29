import { expect, test, vi } from "vitest";

const entry = "../src/harness/desktop-view.mjs";
const { openDesktopView } = await import(entry);

test("a cancelled desktop gesture cannot become a late click", async () => {
  const callTool = vi.fn(async () => ({ isError: false }));
  const view = openDesktopView({ callTool }, "test");
  const signal = AbortSignal.timeout(1000);
  const pointer = {
    type: "pointer",
    x: 10,
    y: 10,
    button: "left",
    deltaX: 0,
    deltaY: 0,
  };
  await view.send({ ...pointer, event: "down" }, signal);
  await view.send({ ...pointer, event: "cancel" }, signal);
  await view.send({ ...pointer, event: "up" }, signal);
  expect(callTool).not.toHaveBeenCalled();
  await view.send({ ...pointer, event: "down" }, signal);
  await view.send({ type: "back" }, signal);
  await view.send({ ...pointer, event: "up" }, signal);
  expect(callTool).not.toHaveBeenCalled();
  await view.send({ ...pointer, event: "down" }, signal);
  await view.send({ ...pointer, event: "up" }, signal);
  expect(callTool).toHaveBeenCalledWith("click", expect.any(String), {
    signal,
  });
  await view.close();
});

test.each([
  [400, 0, [["right", 10]]],
  [-400, 0, [["left", 10]]],
  [
    0,
    -2200,
    [
      ["up", 50],
      ["up", 5],
    ],
  ],
  [
    400,
    2200,
    [
      ["right", 10],
      ["down", 50],
      ["down", 5],
    ],
  ],
  [0, 10000, Array.from({ length: 5 }, () => ["down", 50])],
  [0, 0, []],
])(
  "desktop scroll preserves both axes and native tick limits (%s, %s)",
  async (deltaX, deltaY, expected) => {
    const calls: { direction: string; amount: number }[] = [];
    const view = openDesktopView(
      {
        callTool: async (_name: string, args: string) => {
          calls.push(JSON.parse(args));
          return { isError: false };
        },
      },
      "scroll",
    );
    await view.send(
      { type: "pointer", event: "scroll", x: 10, y: 20, deltaX, deltaY },
      AbortSignal.timeout(1000),
    );
    expect(calls.map(({ direction, amount }) => [direction, amount])).toEqual(
      expected,
    );
    await view.close();
  },
);

test("desktop scroll cancellation stops remaining native calls", async () => {
  const controller = new AbortController();
  const callTool = vi.fn(async () => {
    controller.abort(new Error("stopped"));
    return { isError: false };
  });
  const view = openDesktopView({ callTool }, "scroll");
  await expect(
    view.send(
      {
        type: "pointer",
        event: "scroll",
        x: 10,
        y: 20,
        deltaX: 0,
        deltaY: 10000,
      },
      controller.signal,
    ),
  ).rejects.toThrow("stopped");
  expect(callTool).toHaveBeenCalledTimes(1);
  await view.close();
});

test("desktop clicks and drags retain held modifiers", async () => {
  const callTool = vi.fn(async (_name: string, _args: string) => ({
    isError: false,
  }));
  const view = openDesktopView({ callTool }, "pointer");
  const signal = AbortSignal.timeout(1000);
  const pointer = {
    type: "pointer",
    x: 10,
    y: 20,
    button: "left",
    modifiers: 15,
  };
  await view.send({ ...pointer, event: "down" }, signal);
  await view.send({ ...pointer, event: "up" }, signal);
  await view.send({ ...pointer, event: "down" }, signal);
  await view.send({ ...pointer, event: "up", x: 50, modifiers: 0 }, signal);
  expect(
    callTool.mock.calls.map(([name, args]) => [name, JSON.parse(String(args))]),
  ).toEqual([
    [
      "click",
      expect.objectContaining({ modifier: ["alt", "ctrl", "cmd", "shift"] }),
    ],
    [
      "drag",
      expect.objectContaining({ modifier: ["alt", "ctrl", "cmd", "shift"] }),
    ],
  ]);
  await view.close();
});

test("closing a desktop view waits for capture and ends only its session once", async () => {
  const capture = Promise.withResolvers<{
    isError: boolean;
    images: { dataBase64: string; mimeType: string }[];
    structuredJson: string;
  }>();
  const callTool = vi.fn(async (name: string) =>
    name === "get_desktop_state" ? capture.promise : { isError: false },
  );
  const view = openDesktopView({ callTool }, "owned-view");
  const next = view.next(AbortSignal.timeout(1000));
  const failed = expect(next).rejects.toThrow("画面连接已断开");
  const closed = view.close();
  expect(callTool).toHaveBeenCalledTimes(1);
  capture.resolve({
    isError: false,
    images: [{ dataBase64: "image", mimeType: "image/png" }],
    structuredJson: '{"screenshot_width":10,"screenshot_height":10}',
  });
  await Promise.all([closed, failed]);
  await view.close();
  expect(callTool.mock.calls.map(([name]) => name)).toEqual([
    "get_desktop_state",
    "end_session",
  ]);
  expect(callTool).toHaveBeenLastCalledWith(
    "end_session",
    JSON.stringify({ session: "owned-view" }),
    expect.any(Object),
  );
});

test("desktop session close failures remain visible", async () => {
  const view = openDesktopView(
    { callTool: async () => ({ isError: true, text: "session unavailable" }) },
    "owned-view",
  );
  await expect(view.close()).rejects.toThrow("session unavailable");
});
