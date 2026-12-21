/**
 * Update check against the GitHub releases of bugloper/choekay
 * (electron-updater reads latest.yml / latest-mac.yml / latest-linux.yml
 * that the release workflow uploads).
 *
 * Windows and Linux: download in the background on request, then restart to
 * install. macOS: the app is only ad-hoc signed, and macOS's updater refuses
 * to swap in an unsigned bundle, so there the user is sent to the release page
 * to download it by hand.
 */
import { app, ipcMain, shell, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import type { UpdateState } from "../shared/api";

const RELEASES = "https://github.com/bugloper/choekay/releases/latest";
const canInstall = process.platform !== "darwin";

let state: UpdateState = { kind: "idle", current: app.getVersion() };
let window: BrowserWindow | null = null;

function set(next: UpdateState) {
  state = next;
  window?.webContents.send("update", state);
}

export function setupUpdates(win: BrowserWindow) {
  window = win;
  win.on("closed", () => { window = null; });
  ipcMain.handle("update:state", () => state);
  ipcMain.handle("update:check", () => check(true));
  ipcMain.handle("update:download", async () => {
    if (!canInstall) return shell.openExternal(RELEASES);
    set({ kind: "downloading", current: app.getVersion(), version: version(), percent: 0 });
    await autoUpdater.downloadUpdate().catch(() => {}); // reported through the "error" event
  });
  ipcMain.handle("update:install", () => autoUpdater.quitAndInstall(true, true));

  // Releases are published as pre-releases until the Lopon review is done.
  autoUpdater.allowPrerelease = true;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = canInstall;
  autoUpdater.on("update-available", (i) => set({ kind: "available", current: app.getVersion(), version: i.version, canInstall }));
  autoUpdater.on("update-not-available", () => { if (state.kind === "checking") set({ kind: "latest", current: app.getVersion() }); });
  autoUpdater.on("download-progress", (p) => set({ kind: "downloading", current: app.getVersion(), version: version(), percent: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (i) => set({ kind: "ready", current: app.getVersion(), version: i.version }));
  // A failed background check (offline, GitHub down) is not worth interrupting anyone for.
  autoUpdater.on("error", (e) => {
    if (state.kind === "checking" || state.kind === "downloading") set({ kind: "error", current: app.getVersion(), message: e.message });
  });

  // Only packaged builds have app-update.yml; a dev build has nothing to update.
  if (app.isPackaged) setTimeout(() => check(false), 5000);
}

function version() {
  return "version" in state ? state.version : "";
}

/** Manual checks report "up to date"; the startup check stays quiet unless there is news. */
async function check(manual: boolean) {
  if (!app.isPackaged) {
    set({ kind: "error", current: app.getVersion(), message: "Updates are only available in an installed copy of Choekay." });
    return;
  }
  if (state.kind === "downloading" || state.kind === "ready") return;
  if (manual) set({ kind: "checking", current: app.getVersion() });
  try {
    await autoUpdater.checkForUpdates();
  } catch (e) {
    if (manual && state.kind === "checking") set({ kind: "error", current: app.getVersion(), message: e instanceof Error ? e.message : String(e) });
  }
}

export function checkForUpdatesFromMenu() {
  check(true);
}
