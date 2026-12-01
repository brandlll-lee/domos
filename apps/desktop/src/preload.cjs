const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("domosWindow", require("./window-preload.cjs"));
contextBridge.exposeInMainWorld("domosDesktop", {
  platform: process.platform,
  language: (preference) => ipcRenderer.invoke("desktop:language", preference),
  appearance: (theme) => ipcRenderer.invoke("desktop:appearance", theme),
  menu: (scope) => ipcRenderer.invoke("desktop:menu", scope),
  prepare: () => ipcRenderer.invoke("desktop:prepare"),
  state: () => ipcRenderer.invoke("desktop:state"),
  update: (action) => ipcRenderer.invoke("desktop:update", action),
  unread: (count) => ipcRenderer.invoke("desktop:unread", count),
  notify: (input) => ipcRenderer.invoke("desktop:notify", input),
  connection: (input) => ipcRenderer.invoke("desktop:connection", input),
  connected: () =>
    new Promise((resolve) => {
      ipcRenderer.once("desktop:activated", () => resolve());
      ipcRenderer.send("desktop:connected");
    }),
  pairing: () => ipcRenderer.send("desktop:pairing"),
  cancelConnection: () => ipcRenderer.send("desktop:cancel"),
  maintain: (action, password) =>
    ipcRenderer.invoke("desktop:maintain", { action, password }),
  file: (input) => ipcRenderer.invoke("desktop:file", input),
  fileCache: (action) => ipcRenderer.invoke("desktop:file-cache", action),
});
ipcRenderer.on("desktop:language", (_event, preference) => {
  window.dispatchEvent(
    new CustomEvent("domos:language", { detail: preference }),
  );
});
ipcRenderer.on("desktop:chat-target", (_event, target) => {
  window.dispatchEvent(
    new CustomEvent("domos:chat-target", { detail: target }),
  );
});
ipcRenderer.on("desktop:service", (_event, state) => {
  window.dispatchEvent(new CustomEvent("domos:service", { detail: state }));
});
ipcRenderer.on("desktop:update", (_event, state) => {
  window.dispatchEvent(new CustomEvent("domos:update", { detail: state }));
});
ipcRenderer.on("desktop:save", async (_event, id) => {
  document.body.inert = true;
  const pending = [];
  try {
    window.dispatchEvent(
      new CustomEvent("domos:workspace-save", { detail: pending }),
    );
    await Promise.all(pending);
    ipcRenderer.send("desktop:saved", { id, ok: true });
  } catch {
    document.body.inert = false;
    ipcRenderer.send("desktop:saved", { id, ok: false });
  }
});
ipcRenderer.on("desktop:resume", () => {
  document.body.inert = false;
});
ipcRenderer.on("desktop:leave", () => {
  window.dispatchEvent(new Event("domos:workspace-save"));
  window.dispatchEvent(new Event("domos:workspace-leave"));
  setTimeout(() => ipcRenderer.send("desktop:left"), 0);
});
