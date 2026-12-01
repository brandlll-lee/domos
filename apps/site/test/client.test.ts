import { afterEach, beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.useFakeTimers();
  const window = Object.assign(new EventTarget(), { fetch });
  vi.stubGlobal("window", window);
  vi.stubGlobal("parent", window);
  vi.stubGlobal("location", new URL("http://localhost/preview.html?lang=en"));
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.stubGlobal("document", { documentElement: { lang: "", dataset: {} } });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("streams tool changes without publishing unchanged Bot directories", async () => {
  const { client, directory, observePreview } = await import(
    "../src/preview/client.ts"
  );
  const store = observePreview(directory);
  const changed = vi.fn();
  const unsubscribe = store.subscribe(changed);
  await client.send({
    botId: 2,
    text: "Check the project",
    requestId: "stream",
  });
  expect(store.snapshot().items.find((bot) => bot.id === 2)?.busy).toBe(true);
  changed.mockClear();
  try {
    await vi.advanceTimersByTimeAsync(900);
    expect(changed).not.toHaveBeenCalled();
  } finally {
    unsubscribe();
    await client.stop({ botId: 2 });
  }
});

it("publishes immutable preview snapshots and releases subscriptions", async () => {
  const { client, observePreview, view } = await import(
    "../src/preview/client.ts"
  );
  const store = observePreview(() => view(2));
  const initial = store.snapshot();
  const listener = vi.fn();
  const unsubscribe = store.subscribe(listener);
  await client.send({
    botId: 2,
    text: "Review the project",
    requestId: "snapshot",
  });
  expect(store.snapshot().busy).toBe(true);
  expect(initial.busy).toBe(false);
  expect(initial.messages).not.toBe(store.snapshot().messages);
  expect(initial.messages[0]).toBe(store.snapshot().messages[0]);
  unsubscribe();
  listener.mockClear();
  await client.stop({ botId: 2 });
  expect(listener).not.toHaveBeenCalled();
  expect(store.snapshot().busy).toBe(true);
});

it("reconciles replaced fields, removed records and in-place edits", async () => {
  const { observePreview } = await import("../src/preview/client.ts");
  const first = { text: "first" };
  let source: { rows: { text: string }[]; old?: boolean; next?: boolean } = {
    rows: [first, { text: "second" }],
    old: true,
  };
  const store = observePreview(() => source);
  const initial = store.snapshot();
  first.text = "edited";
  source.rows.pop();
  source = { rows: source.rows, next: true };
  const unsubscribe = store.subscribe(() => {});
  expect(store.snapshot()).toEqual({ rows: [{ text: "edited" }], next: true });
  expect(initial).toEqual({
    rows: [{ text: "first" }, { text: "second" }],
    old: true,
  });
  unsubscribe();
});
