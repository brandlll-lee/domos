import { setTimeout } from "node:timers/promises";

const modifiers = (bits) =>
  [
    [1, "alt"],
    [2, "ctrl"],
    [4, "cmd"],
    [8, "shift"],
  ]
    .filter(([bit]) => bits & bit)
    .map(([, key]) => key);

export function openDesktopView(driver, id) {
  let seq = 0;
  let waiting;
  let pointer;
  let closed = false;
  let closing;
  const pending = new Set();
  async function request(name, args, signal) {
    signal.throwIfAborted();
    const operation = driver.callTool(name, JSON.stringify(args), { signal });
    pending.add(operation);
    try {
      const result = await operation;
      if (result.isError)
        throw new Error(result.text || "电脑输入未确认。请检查画面。");
      return result;
    } finally {
      pending.delete(operation);
    }
  }
  async function call(name, args, signal) {
    if (closed) throw new Error("画面连接已断开。");
    return request(
      name,
      {
        ...args,
        session: id,
        target: { kind: "desktop", display_id: "primary" },
      },
      signal,
    );
  }
  return {
    async next(signal) {
      signal.throwIfAborted();
      if (closed) throw new Error("画面连接已断开。");
      if (waiting) {
        const abort = () => waiting?.reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        try {
          await waiting.promise;
        } finally {
          signal.removeEventListener("abort", abort);
        }
        await setTimeout(500, undefined, { signal });
      }
      signal.throwIfAborted();
      if (closed) throw new Error("画面连接已断开。");
      const result = await request(
        "get_desktop_state",
        { session: id, max_image_dimension: 1920 },
        signal,
      );
      if (closed) throw new Error("画面连接已断开。");
      const image = result.images[0];
      if (!image) throw new Error(result.text || "当前图形会话无法提供画面。");
      const state = JSON.parse(result.structuredJson ?? "{}");
      waiting = Promise.withResolvers();
      void waiting.promise.catch(() => {});
      return {
        seq: ++seq,
        data: image.dataBase64,
        mimeType: image.mimeType,
        width: state.screenshot_width,
        height: state.screenshot_height,
        timestamp: Date.now(),
      };
    },
    async send(message, signal) {
      if (closed) throw new Error("画面连接已断开。");
      if (
        message.type === "back" ||
        (message.type === "pointer" && message.event === "cancel")
      ) {
        pointer = undefined;
        return;
      }
      if (message.type === "ack") {
        if (message.seq !== seq) throw new Error("画面确认已失效。");
        waiting?.resolve();
      } else if (message.type === "text")
        await call("type_text", { text: message.text }, signal);
      else if (message.type === "key") {
        const keys = modifiers(message.modifiers);
        if (keys.length)
          await call("hotkey", { keys: [...keys, message.key] }, signal);
        else await call("press_key", { key: message.key }, signal);
      } else if (message.type === "pointer") {
        if (message.event === "down") pointer = message;
        if (message.event === "up") {
          const start = pointer;
          pointer = undefined;
          if (!start) return;
          if (Math.hypot(start.x - message.x, start.y - message.y) > 3)
            await call(
              "drag",
              {
                from_x: start.x,
                from_y: start.y,
                to_x: message.x,
                to_y: message.y,
                button: message.button,
                modifier: modifiers(start.modifiers),
              },
              signal,
            );
          else
            await call(
              "click",
              {
                x: message.x,
                y: message.y,
                button: message.button,
                modifier: modifiers(message.modifiers),
              },
              signal,
            );
        }
        if (message.event === "move" && !pointer)
          await call("move_cursor", { x: message.x, y: message.y }, signal);
        if (message.event === "scroll") {
          for (const [delta, negative, positive] of [
            [message.deltaX, "left", "right"],
            [message.deltaY, "up", "down"],
          ]) {
            if (!delta) continue;
            let remaining = Math.max(1, Math.round(Math.abs(delta) / 40));
            while (remaining > 0) {
              const amount = Math.min(50, remaining);
              await call(
                "scroll",
                {
                  x: message.x,
                  y: message.y,
                  direction: delta < 0 ? negative : positive,
                  amount,
                },
                signal,
              );
              remaining -= amount;
            }
          }
        }
      }
    },
    close() {
      if (closing) return closing;
      closed = true;
      waiting?.reject(new Error("画面连接已断开。"));
      closing = (async () => {
        await Promise.allSettled([...pending]);
        await request(
          "end_session",
          { session: id },
          AbortSignal.timeout(10000),
        );
      })();
      return closing;
    },
  };
}
