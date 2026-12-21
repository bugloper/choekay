import { contextBridge, ipcRenderer } from "electron";
import type { ChoekayApi } from "../shared/api";

const api: ChoekayApi = {
  fonts: () => ipcRenderer.invoke("fonts:list"),
  open: () => ipcRenderer.invoke("doc:open"),
  openPath: (path) => ipcRenderer.invoke("doc:openPath", path),
  onOpenPath: (cb) => {
    ipcRenderer.on("open-path", (_e, path: string) => cb(path));
  },
  save: (doc, path) => ipcRenderer.invoke("doc:save", doc, path),
  autosave: (doc) => ipcRenderer.invoke("doc:autosave", doc),
  recoverable: () => ipcRenderer.invoke("doc:recoverable"),
  recover: (id) => ipcRenderer.invoke("doc:recover", id),
  previewPdf: (html) => ipcRenderer.invoke("pdf:preview", html),
  exportPdf: (html, name) => ipcRenderer.invoke("pdf:export", html, name),
  checkFontFile: () => ipcRenderer.invoke("fonts:check"),
  onMenu: (cb) => {
    ipcRenderer.on("menu", (_e, action: string) => cb(action));
  },
};
contextBridge.exposeInMainWorld("choekay", api);
