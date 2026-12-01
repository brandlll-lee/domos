import { rm } from "node:fs/promises";
import {
  type BrowserContext,
  test as base,
  type Electron,
} from "@playwright/test";

export const test = base.extend<{ launchElectron: Electron["launch"] }>({
  launchElectron: async ({ playwright }, use, info) => {
    const contexts: {
      context: BrowserContext;
      path: string;
      closed: boolean;
    }[] = [];
    await use(async (options) => {
      const path = info.outputPath(`electron-${contexts.length + 1}`);
      const application = await playwright._electron.launch({
        ...options,
        tracesDir: path,
      });
      const state = { context: application.context(), path, closed: false };
      contexts.push(state);
      state.context.on("close", () => {
        state.closed = true;
      });
      try {
        await application.context().tracing.start({
          name: "trace",
          live: true,
          screenshots: true,
          snapshots: true,
          sources: true,
        });
      } catch (error) {
        await application.close();
        throw error;
      }
      return application;
    });
    for (const state of contexts) {
      try {
        await state.context.tracing.stop();
      } catch (error) {
        if (!state.closed) throw error;
      }
    }
    if (info.status === info.expectedStatus)
      await Promise.all(
        contexts.map(({ path }) => rm(path, { recursive: true, force: true })),
      );
  },
});
