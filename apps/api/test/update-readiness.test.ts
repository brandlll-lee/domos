import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  busy: false,
  held: false,
  working: false,
  write: async () => {},
  stream: undefined as ReadableStream<Uint8Array> | undefined,
}));
vi.mock("@domos/agent/chat", () => ({
  openChat: async () => ({
    computer: {
      get busy() {
        return fixture.busy;
      },
      node: async () => ({ id: "test" }),
    },
    engines: {
      maintenance: async (held?: boolean) => {
        if (held && fixture.working) throw new Error("Bot is working");
        if (held !== undefined) fixture.held = held;
        return fixture.held;
      },
    },
    close: async () => {},
  }),
}));
vi.mock("../src/app.ts", async () => {
  const { Hono } = await import("hono");
  return {
    createApp: () =>
      new Hono()
        .post("/rpc/write", async () => {
          await fixture.write();
          return Response.json({ ok: true });
        })
        .get("/files/test", () => new Response(fixture.stream)),
  };
});

import { openHostedRuntime } from "../src/hosting/runtime.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  fixture.busy = fixture.held = fixture.working = false;
  fixture.write = async () => {};
  fixture.stream = undefined;
});

test("maintenance waits for writes, file streams, control and tasks, then blocks new work", async () => {
  const directory = await mkdtemp(join(tmpdir(), "domos-update-ready-"));
  const config = join(directory, "config.json");
  await writeFile(config, JSON.stringify({ dataDir: join(directory, "data") }));
  vi.stubEnv("DOMOS_CONFIG", config);
  const runtime = await openHostedRuntime();
  try {
    const session = await runtime.pairDesktop({
      installationId: crypto.randomUUID(),
    });
    const request = (path: string, method = "GET") =>
      runtime.app.request(`http://127.0.0.1:4310${path}`, {
        method,
        headers: { Authorization: `Bearer ${session.token}` },
      });
    let finish = () => {};
    fixture.write = () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      });
    const writing = request("/rpc/write", "POST");
    await vi.waitFor(() => expect(finish.toString()).not.toContain("() => {}"));
    await expect(runtime.maintenance(true)).rejects.toThrow("文件传输");
    finish();
    expect((await writing).status).toBe(200);
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    fixture.stream = new ReadableStream({
      start(controller) {
        stream = controller;
        controller.enqueue(new Uint8Array([1]));
      },
    });
    const response = await request("/files/test");
    expect(response.status).toBe(200);
    await expect(runtime.maintenance(true)).rejects.toThrow("文件传输");
    stream.close();
    await response.arrayBuffer();
    fixture.stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([2]));
      },
    });
    const cancelled = await request("/files/test");
    await expect(runtime.maintenance(true)).rejects.toThrow("文件传输");
    await cancelled.body?.cancel();
    await runtime.maintenance(true);
    await runtime.maintenance(false);
    fixture.busy = true;
    await expect(runtime.maintenance(true)).rejects.toThrow("电脑操作");
    fixture.busy = false;
    fixture.working = true;
    await expect(runtime.maintenance(true)).rejects.toThrow("Bot is working");
    fixture.working = false;
    await runtime.maintenance(true);
    expect((await request("/rpc/write", "POST")).status).toBe(503);
    await runtime.maintenance(false);
    fixture.write = async () => {};
    expect((await request("/rpc/write", "POST")).status).toBe(200);
  } finally {
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
});
