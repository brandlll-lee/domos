import { openChat } from "@domos/agent/chat";
import { loadConfig } from "@domos/agent/config";
import { acquireDataLease } from "@domos/agent/lease";
import { persistentCredentials } from "@domos/hosting/credentials";
import { type DesktopIdentity, desktopSession } from "@domos/hosting/desktop";
import { Sessions } from "@domos/hosting/sessions";
import { HostingStore } from "@domos/hosting/store";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { builtinModels } from "@earendil-works/pi-ai/providers/all";
import { createApp } from "../app.ts";
import { hostingApp } from "./routes.ts";

export async function openHostedRuntime() {
  const config = await loadConfig();
  const release = await acquireDataLease(config.dataDir);
  let store: HostingStore | undefined;
  let runtime: Awaited<ReturnType<typeof openChat>> | undefined;
  try {
    store = await HostingStore.open(config.dataDir);
    const sessions = new Sessions(store);
    await sessions.bootstrap(config.dataDir);
    const credentials = persistentCredentials(store);
    const models = builtinModels({ credentials });
    runtime = await openChat(BACKGROUND_CONTEXT, config, {
      models,
      credentials,
      lease: false,
      maintenance: process.env.DOMOS_MAINTENANCE === "1",
    });
    const app = createApp(
      runtime.bots,
      models,
      runtime.files,
      runtime.work,
      runtime.computer,
      config.staticDir,
      runtime.engines,
      runtime.mcp,
      () =>
        new URL(
          "/mcp/oauth/callback",
          hosted.connection.origin ?? `http://127.0.0.1:${config.port}`,
        ).href,
    );
    const engines = runtime.engines;
    const computer = runtime.computer;
    if (!engines) throw new Error("任务引擎尚未启动。");
    let held = process.env.DOMOS_MAINTENANCE === "1";
    let requests = 0;
    const maintenance = async (next?: boolean) => {
      if (next === undefined)
        return engines.maintenance(undefined, BACKGROUND_CONTEXT);
      if (next && (requests > 0 || computer.busy))
        throw new Error("电脑操作或文件传输尚未结束。请稍后更新。");
      held = next;
      try {
        return await engines.maintenance(next, BACKGROUND_CONTEXT);
      } catch (error) {
        held = false;
        throw error;
      }
    };
    const hosted = hostingApp({
      config,
      sessions,
      models,
      maintenance,
      computerId: (await runtime.computer.node(BACKGROUND_CONTEXT)).id,
      forward: async (request) => {
        const path = new URL(request.url).pathname;
        const transfer =
          path.startsWith("/files/") || path === "/usage/export.csv";
        const activity = transfer || request.method !== "GET";
        if (held && (activity || path.startsWith("/rpc/")))
          return new Response("正在准备应用更新。", { status: 503 });
        if (activity) requests++;
        let streamed = false;
        try {
          const response = await app.fetch(request);
          if (transfer && response.body) {
            streamed = true;
            const reader = response.body.getReader();
            let finished = false;
            const finish = () => {
              if (!finished) requests--;
              finished = true;
            };
            return new Response(
              new ReadableStream({
                async pull(controller) {
                  try {
                    const next = await reader.read();
                    if (next.done) {
                      finish();
                      controller.close();
                    } else controller.enqueue(next.value);
                  } catch (error) {
                    finish();
                    controller.error(error);
                  }
                },
                async cancel(reason) {
                  finish();
                  await reader.cancel(reason);
                },
              }),
              response,
            );
          }
          return response;
        } finally {
          if (activity && !streamed) requests--;
        }
      },
    });
    let closed = false;
    return {
      config,
      app: hosted.app,
      maintenance,
      pairDesktop: (identity: DesktopIdentity) =>
        desktopSession(sessions, config.dataDir, identity),
      async close() {
        if (closed) return;
        closed = true;
        hosted.close();
        try {
          await runtime?.close();
        } finally {
          await store?.close();
          await release();
        }
      },
    };
  } catch (error) {
    try {
      await runtime?.close();
    } finally {
      await store?.close();
      await release();
    }
    throw error;
  }
}
