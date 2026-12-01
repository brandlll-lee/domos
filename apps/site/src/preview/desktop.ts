import { copy, currentLanguage } from "../language.ts";
import { computer, computers } from "./data.ts";

const ok = async () => ({ ok: true });
window.domosDesktop = {
  platform: "win32",
  state: async () => ({
    ok: true,
    value: {
      instances: [...computers],
      selected: computer.id,
      mode: computer.mode,
      running: true,
      service: "ready",
    },
  }),
  language: async () => ({
    ok: true,
    value: { preference: currentLanguage() },
  }),
  appearance: ok,
  menu: ok,
  unread: ok,
  prepare: async () => ({ ok: true, value: { image: "" } }),
  update: async () => ({ ok: true, value: null }),
  notify: async () => ({ ok: true, value: { shown: false } }),
  connection: async (input) => {
    if (
      input.action === "select" &&
      computers.some((item) => item.id === input.id)
    ) {
      const next = new URL(location.href);
      next.searchParams.set("computer", input.id);
      history.replaceState(null, "", next);
      window.dispatchEvent(new PopStateEvent("popstate"));
      return { ok: true };
    }
    return { ok: false, error: copy("请在桌面版中连接你的电脑。") };
  },
  connected: async () => {},
  pairing() {},
  cancelConnection() {},
  fileCache: async () => ({
    ok: true,
    value: { bytes: 0, reclaimableBytes: 0, clearedBytes: 0 },
  }),
  file: async ({ action, botId, id }) => {
    if (action !== "save")
      return { ok: false, error: copy("请使用文件卡片预览示例文件。") };
    const link = document.createElement("a");
    link.href = `/files/${botId}/${id}`;
    link.download = id;
    link.click();
    return { ok: true };
  },
  maintain: async () => ({
    ok: false,
    error: copy("请在桌面版中管理你的数据。"),
  }),
};
