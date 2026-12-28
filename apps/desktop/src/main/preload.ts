import { contextBridge, ipcRenderer } from "electron";
import type { ChoekayApi, UpdateState } from "../shared/api";

const api: ChoekayApi = {
  platform: process.platform,
  fonts: () => ipcRenderer.invoke("fonts:list"),
  open: () => ipcRenderer.invoke("doc:open"),
  openPath: (path) => ipcRenderer.invoke("doc:openPath", path),
  onOpenPath: (cb) => {
    ipcRenderer.on("open-path", (_e, path: string) => cb(path));
  },
  save: (doc, assets, history, path) => ipcRenderer.invoke("doc:save", doc, assets, history, path),
  autosave: (doc, assets, history) => ipcRenderer.invoke("doc:autosave", doc, assets, history),
  recoverable: () => ipcRenderer.invoke("doc:recoverable"),
  recover: (id) => ipcRenderer.invoke("doc:recover", id),
  pickImage: () => ipcRenderer.invoke("image:pick"),
  pickImport: () => ipcRenderer.invoke("doc:pickImport"),
  openCopy: () => ipcRenderer.invoke("doc:openCopy"),
  edit: (command) => ipcRenderer.invoke("edit:run", command),
  previewPdf: (html) => ipcRenderer.invoke("pdf:preview", html),
  exportPdf: (html, name) => ipcRenderer.invoke("pdf:export", html, name),
  checkFontFile: () => ipcRenderer.invoke("fonts:check"),
  onMenu: (cb) => {
    ipcRenderer.on("menu", (_e, action: string) => cb(action));
  },
  updateState: () => ipcRenderer.invoke("update:state"),
  onUpdate: (cb) => {
    ipcRenderer.on("update", (_e, s: UpdateState) => cb(s));
  },
  checkForUpdates: () => ipcRenderer.invoke("update:check"),
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
};
contextBridge.exposeInMainWorld("choekay", api);
