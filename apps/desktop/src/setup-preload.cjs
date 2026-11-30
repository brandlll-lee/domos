const { contextBridge, ipcRenderer } = require("electron");
ipcRenderer.on("desktop:language", (_event, value) => {
  window.dispatchEvent(new CustomEvent("domos:language", { detail: value }));
});
contextBridge.exposeInMainWorld("domosWindow", require("./window-preload.cjs"));
contextBridge.exposeInMainWorld("domosSetup", {
  platform: process.platform,
  state: () => ipcRenderer.invoke("setup:state"),
  submit: (value) => ipcRenderer.invoke("setup:submit", value),
  cancel: () => ipcRenderer.invoke("setup:cancel"),
  docker: () => ipcRenderer.invoke("setup:docker"),
  progress: (listener) =>
    ipcRenderer.on("setup:progress", (_event, value) => listener(value)),
});
