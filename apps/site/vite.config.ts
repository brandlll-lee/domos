import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, normalizePath } from "vite";

const root = dirname(fileURLToPath(import.meta.url));
const client = resolve(root, "../web/src/client.ts");
const previewModules = new Map([
  [client, "client"],
  [resolve(root, "../web/src/features/chat/use-chat.ts"), "chat"],
  [resolve(root, "../web/src/features/bots/use-bots.ts"), "bots"],
]);

export default defineConfig({
  plugins: [
    {
      name: "product-preview",
      enforce: "pre",
      resolveId(source, importer) {
        if (!importer) return;
        const name = previewModules.get(resolve(dirname(importer), source));
        if (name) return normalizePath(resolve(root, `src/preview/${name}.ts`));
      },
    },
  ],
  build: {
    rolldownOptions: {
      input: {
        site: resolve(root, "index.html"),
        preview: resolve(root, "preview.html"),
      },
      // This output runs entirely in the browser.
      checks: { moduleLevelDirective: false },
    },
  },
});
