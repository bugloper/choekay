import { checkForUpdatesFromMenu, setupUpdates } from "./updates";
import { app, BrowserWindow, dialog, ipcMain, Menu, type MenuItemConstructorOptions } from "electron";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readPackage, referencedAssets, writePackage, type ChoekayDocument, type Version } from "@choekay/format";
import { toHex } from "@choekay/text";
import corpus from "../../../../corpus/corpus.json";
import type { Assets, BundledFont, FontCheckReport, PdfOutcome } from "../shared/api";
import { htmlFileToPdf } from "./pdf";

const WRITER = `Choekay ${app.getVersion()}`;
// Not __dirname: the bundler fixes it at build time to the source folder.
const distDir = join(app.getAppPath(), "dist");
const fontsDir = join(distDir, "fonts");
const autosaveDir = () => join(app.getPath("userData"), "autosave");

interface ManifestFont {
  id: string; family: string; file: string; scripts: string[]; style: string; license: string; designer: string;
  variable?: boolean; faces?: { bold?: string; italic?: string };
}

async function bundledFonts(): Promise<BundledFont[]> {
  const m = JSON.parse(await readFile(join(fontsDir, "fonts.json"), "utf8")) as { fonts: ManifestFont[] };
  return m.fonts.map((f) => {
    const url = (p: string) => pathToFileURL(join(fontsDir, p)).href;
    const faces: BundledFont["faces"] = [{ url: url(f.file), weight: f.variable ? "100 900" : "400", style: "normal" }];
    if (f.faces?.bold) faces.push({ url: url(f.faces.bold), weight: "700", style: "normal" });
    if (f.faces?.italic) faces.push({ url: url(f.faces.italic), weight: "400", style: "italic" });
    return { id: f.id, family: f.family, scripts: f.scripts, style: f.style, license: f.license, designer: f.designer, faces };
  });
}

/** Write via a temporary file and rename, so a crash never leaves a half-written document. */
async function atomicWrite(path: string, data: Uint8Array) {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

/** The package for a document: only the assets it uses (removed images are dropped). */
function packageBytes(doc: ChoekayDocument, assets: Assets, history: Version[]) {
  const used = new Map<string, Uint8Array>();
  for (const path of referencedAssets(doc)) {
    const data = assets[path];
    if (!data) throw new Error(`image ${path} is missing`);
    used.set(path, data);
  }
  return writePackage({ document: doc, assets: used, history }, WRITER);
}

async function openPackage(path: string) {
  const pkg = await readPackage(new Uint8Array(await readFile(path)));
  return { path, document: pkg.document, assets: Object.fromEntries(pkg.assets), history: pkg.history ?? [] };
}

async function renderPdf(html: string): Promise<{ pdf: Buffer; outcome: PdfOutcome }> {
  const dir = await mkdtemp(join(tmpdir(), "choekay-print-"));
  try {
    const file = join(dir, "print.html");
    await writeFile(file, html, "utf8");
    const r = await htmlFileToPdf(file);
    const allowed = new Set((await bundledFonts()).map((f) => f.family));
    const fonts = r.platformFonts.map((f) => ({
      familyName: f.familyName, glyphCount: f.glyphCount, isCustomFont: f.isCustomFont, samples: f.samples,
      allowed: f.isCustomFont && allowed.has(f.familyName),
    }));
    const pages = { planned: r.layout?.pages, inPdf: r.pdfPages, oversized: r.layout?.oversized ?? [] };
    const pagesOk = pages.planned === undefined || (pages.planned === pages.inPdf && pages.oversized.length === 0);
    return { pdf: r.pdf, outcome: { fonts, fontsFailed: r.fontsFailed, pages, ok: fonts.every((f) => f.allowed) && r.fontsFailed.length === 0 && pagesOk } };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function registerIpc() {
  ipcMain.handle("fonts:list", () => bundledFonts());

  ipcMain.handle("doc:open", async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { filters: [{ name: "Choekay document", extensions: ["choekay"] }], properties: ["openFile"] });
    if (r.canceled || !r.filePaths[0]) return null;
    return openPackage(r.filePaths[0]);
  });

  ipcMain.handle("doc:openPath", async (_e, path: string) => {
    if (!path.endsWith(".choekay")) throw new Error("not a .choekay file");
    return openPackage(path);
  });

  ipcMain.handle("doc:save", async (e, doc: ChoekayDocument, assets: Assets, history: Version[], path: string | null) => {
    let target = path;
    if (!target) {
      const win = BrowserWindow.fromWebContents(e.sender)!;
      const r = await dialog.showSaveDialog(win, { defaultPath: `${doc.metadata.title || "Untitled"}.choekay`, filters: [{ name: "Choekay document", extensions: ["choekay"] }] });
      if (r.canceled || !r.filePath) return null;
      target = r.filePath;
    }
    await atomicWrite(target, await packageBytes(doc, assets, history));
    return target;
  });

  ipcMain.handle("doc:autosave", async (_e, doc: ChoekayDocument, assets: Assets, history: Version[]) => {
    await mkdir(autosaveDir(), { recursive: true });
    await atomicWrite(join(autosaveDir(), `${doc.id}.choekay`), await packageBytes(doc, assets, history));
  });

  ipcMain.handle("doc:recoverable", async () => {
    await mkdir(autosaveDir(), { recursive: true });
    const out: { title: string; modified: string; id: string }[] = [];
    for (const f of await readdir(autosaveDir())) {
      if (!f.endsWith(".choekay")) continue;
      try {
        const pkg = await readPackage(new Uint8Array(await readFile(join(autosaveDir(), f))));
        out.push({ id: pkg.document.id, title: pkg.document.metadata.title, modified: (await stat(join(autosaveDir(), f))).mtime.toISOString() });
      } catch {
        /* damaged autosave: skip, never delete automatically */
      }
    }
    return out.sort((a, b) => b.modified.localeCompare(a.modified));
  });

  ipcMain.handle("doc:recover", async (_e, id: string) => {
    if (!/^[0-9a-f-]{36}$/.test(id)) return null;
    const r = await openPackage(join(autosaveDir(), `${id}.choekay`));
    return { document: r.document, assets: r.assets, history: r.history };
  });

  ipcMain.handle("doc:pickImport", async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { filters: [{ name: "Word or text", extensions: ["docx", "txt"] }], properties: ["openFile"] });
    const file = r.filePaths[0];
    if (r.canceled || !file) return null;
    const ext = file.toLowerCase().endsWith(".docx") ? "docx" : "txt";
    return { name: basename(file).replace(/\.(docx|txt)$/i, ""), ext, bytes: new Uint8Array(await readFile(file)) };
  });

  ipcMain.handle("doc:openCopy", async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { title: "Compare with another copy", filters: [{ name: "Choekay document", extensions: ["choekay"] }], properties: ["openFile"] });
    if (r.canceled || !r.filePaths[0]) return null;
    return openPackage(r.filePaths[0]);
  });

  ipcMain.handle("edit:run", (e, command: string) => {
    if (command === "cut") e.sender.cut();
    else if (command === "copy") e.sender.copy();
    else if (command === "paste") e.sender.paste();
  });

  ipcMain.handle("image:pick", async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "svg"] }], properties: ["openFile"] });
    const file = r.filePaths[0];
    if (r.canceled || !file) return null;
    const ext = file.split(".").pop()!.toLowerCase().replace("jpeg", "jpg");
    return { ext, bytes: new Uint8Array(await readFile(file)) };
  });

  ipcMain.handle("pdf:preview", async (_e, html: string) => {
    const { pdf, outcome } = await renderPdf(html);
    return { ...outcome, pdfBase64: pdf.toString("base64") };
  });

  ipcMain.handle("pdf:export", async (e, html: string, name: string) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showSaveDialog(win, { defaultPath: `${name || "document"}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (r.canceled || !r.filePath) return null;
    const { pdf, outcome } = await renderPdf(html);
    await writeFile(r.filePath, pdf);
    return { ...outcome, path: r.filePath };
  });

  ipcMain.handle("fonts:check", async (e): Promise<FontCheckReport | null> => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { filters: [{ name: "Fonts", extensions: ["ttf", "otf"] }], properties: ["openFile"] });
    const file = r.filePaths[0];
    if (r.canceled || !file) return null;
    // harfbuzzjs is ESM with a WASM payload: load it lazily, outside the bundle.
    const { loadFont, checkText, missingTibetan } = (await import(pathToFileURL(join(distDir, "main", "fonts.mjs")).href)) as typeof import("@choekay/fonts");
    const data = await readFile(file);
    const f = loadFont(basename(file), data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
    const family = f.face.getName(1, "en") || basename(file);
    const rows = corpus.entries
      .filter((x) => x.lang !== "sa-Latn")
      .map((x) => {
        const problems: string[] = [];
        for (const tok of x.text.split(/[\s\u0F0B\u0F0D]+/u).filter(Boolean)) {
          const c = checkText(f, tok);
          if (!c.ok) problems.push(`${tok} (${toHex(tok)}): ${[c.unmapped.length && `${c.unmapped.length} unmapped`, c.notdef && "tofu", c.dottedCircles && "dotted circle"].filter(Boolean).join(", ")}`);
        }
        return { entryId: x.id, ok: problems.length === 0, problems };
      });
    return {
      file,
      url: pathToFileURL(file).href,
      family,
      missingTibetan: missingTibetan(f).map((c) => "U+" + c.toString(16).toUpperCase().padStart(4, "0")),
      rows,
    };
  });
}

function buildMenu(win: BrowserWindow) {
  const send = (action: string) => () => win.webContents.send("menu", action);
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin" ? [{
      label: app.name,
      submenu: [
        { role: "about" as const },
        { label: "Check for Updates…", click: checkForUpdatesFromMenu },
        { type: "separator" as const },
        { role: "services" as const },
        { type: "separator" as const },
        { role: "hide" as const },
        { role: "hideOthers" as const },
        { role: "unhide" as const },
        { type: "separator" as const },
        { role: "quit" as const },
      ],
    }] : []),
    {
      label: "File",
      submenu: [
        { label: "New", accelerator: "CmdOrCtrl+N", click: send("new") },
        { label: "Open…", accelerator: "CmdOrCtrl+O", click: send("open") },
        { label: "Save", accelerator: "CmdOrCtrl+S", click: send("save") },
        { label: "Save As…", accelerator: "CmdOrCtrl+Shift+S", click: send("saveAs") },
        { type: "separator" },
        { label: "Import Word or Text…", click: send("import") },
        { label: "Compare with Another Copy…", click: send("compareCopy") },
        { label: "Version History", click: send("history") },
        { type: "separator" },
        { label: "Print Preview", accelerator: "CmdOrCtrl+P", click: send("preview") },
        { label: "Export PDF…", accelerator: "CmdOrCtrl+E", click: send("exportPdf") },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" }, { role: "redo" }, { type: "separator" },
        { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }, { type: "separator" },
        { label: "Find…", accelerator: "CmdOrCtrl+F", click: send("find") },
        // Cmd+H hides the app on macOS.
        { label: "Replace…", accelerator: process.platform === "darwin" ? "Alt+Cmd+F" : "Ctrl+H", click: send("replace") },
        { label: "Find Next", accelerator: "CmdOrCtrl+G", click: send("findNext") },
        { label: "Find Previous", accelerator: "CmdOrCtrl+Shift+G", click: send("findPrev") },
      ],
    },
    {
      label: "View",
      submenu: [
        { label: "Write", accelerator: "CmdOrCtrl+1", click: send("mode:write") },
        { label: "Pecha", accelerator: "CmdOrCtrl+2", click: send("mode:pecha") },
        { label: "Typography Lab", accelerator: "CmdOrCtrl+3", click: send("mode:lab") },
        { type: "separator" },
        { label: "Zoom In", accelerator: "CmdOrCtrl+=", click: send("zoomIn") },
        { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: send("zoomOut") },
        { label: "Actual Size", accelerator: "CmdOrCtrl+0", click: send("zoomReset") },
        { label: "Fit Width", accelerator: "CmdOrCtrl+9", click: send("zoomFit") },
        { type: "separator" },
        { label: "Show or Hide Panels", accelerator: "CmdOrCtrl+\\", click: send("panels") },
        { label: "Show or Hide Margin Guides", accelerator: "CmdOrCtrl+;", click: send("guides") },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(app.isPackaged ? [] : [{ role: "reload" as const }, { role: "toggleDevTools" as const }]),
      ],
    },
    { role: "windowMenu" },
    ...(process.platform === "darwin" ? [] : [{ role: "help" as const, submenu: [{ label: "Check for Updates…", click: checkForUpdatesFromMenu }] }]),
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** A .choekay path among command-line arguments (Windows/Linux file association, "Open with"). */
function fileArg(argv: string[]): string | undefined {
  const skip = new Set(["--open", "--screenshot", "--tab", "--wait", "--scroll", "--keys", "--click", "--eval", "--drag"]);
  for (let i = argv.length - 1; i >= 1; i--) {
    const a = argv[i]!;
    if (a.toLowerCase().endsWith(".choekay") && !skip.has(argv[i - 1] ?? "")) return resolve(a);
  }
  return undefined;
}

// macOS delivers files opened from Finder as events, possibly before the window exists.
let pendingOpen: string | undefined;
let mainWindow: BrowserWindow | null = null;
app.on("open-file", (e, p) => {
  e.preventDefault();
  if (mainWindow) mainWindow.webContents.send("open-path", p);
  else pendingOpen = p;
});

export async function startApp() {
  registerIpc();
  app.on("second-instance", (_e, argv) => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    const p = fileArg(argv);
    if (p) mainWindow.webContents.send("open-path", p);
  });
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1000,
    minHeight: 640,
    title: "Choekay",
    backgroundColor: "#f6f5f2",
    // macOS: the window controls sit in the app's own title bar.
    ...(process.platform === "darwin" ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 12, y: 12 } } : {}),
    webPreferences: {
      preload: join(distDir, "main", "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      plugins: true, // Chromium's PDF viewer for print preview
    },
  });
  buildMenu(win);
  setupUpdates(win);
  if (process.argv.includes("--log-console")) {
    win.webContents.on("console-message", (e) => process.stdout.write(`[renderer:${e.level}] ${e.message}\n`));
  }
  await win.loadFile(join(distDir, "renderer", "index.html"));
  if (process.argv.includes("--devtools")) win.webContents.openDevTools();
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  mainWindow = win;
  win.on("closed", () => { mainWindow = null; });
  const openArg = arg("--open") ?? pendingOpen ?? fileArg(process.argv);
  if (openArg) win.webContents.send("open-path", resolve(openArg));
  // Development aid: screenshot the window and quit (used to verify the UI).
  const shot = arg("--screenshot");
  if (shot) {
    win.webContents.setBackgroundThrottling(false);
    win.show();
    win.focus();
    const tab = arg("--tab");
    // Wait for React to render the tabs before clicking one.
    if (tab) await win.webContents.executeJavaScript(`new Promise((done) => { const t = setInterval(() => {
      const b = [...document.querySelectorAll('.status-views button')].find((x) => x.getAttribute('aria-label').toLowerCase().includes(${JSON.stringify(tab)}));
      if (b) { clearInterval(t); setTimeout(() => { b.click(); done(); }, 300); } }, 50); })`);
    await new Promise((r) => setTimeout(r, Number(arg("--wait") ?? 2500)));
    // Development aid: run a script in the page first (e.g. pick a menu value).
    const evalJs = arg("--eval");
    if (evalJs) {
      process.stdout.write(`[eval] ${JSON.stringify(await win.webContents.executeJavaScript(evalJs))}\n`);
      await new Promise((r) => setTimeout(r, 1200));
    }
    // Development aid: type into the editor as a user would (real key events).
    const click = arg("--click");
    if (click) {
      const [x, y] = click.split(",").map(Number) as [number, number];
      win.webContents.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
      win.webContents.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
      await new Promise((r) => setTimeout(r, 300));
    }
    const drag = arg("--drag");
    if (drag) {
      const [x1, y1, x2, y2] = drag.split(",").map(Number) as [number, number, number, number];
      win.webContents.sendInputEvent({ type: "mouseDown", x: x1, y: y1, button: "left", clickCount: 1 });
      for (let i = 1; i <= 10; i++) {
        win.webContents.sendInputEvent({ type: "mouseMove", x: x1 + ((x2 - x1) * i) / 10, y: y1 + ((y2 - y1) * i) / 10, button: "left", modifiers: ["leftbuttondown"] });
        await new Promise((r) => setTimeout(r, 30));
      }
      // Screenshot mid-drag when --hold is given (shows the guide), else release.
      if (!process.argv.includes("--hold")) win.webContents.sendInputEvent({ type: "mouseUp", x: x2, y: y2, button: "left", clickCount: 1 });
      await new Promise((r) => setTimeout(r, 1200));
    }
    const typeText = arg("--keys");
    if (typeText) {
      if (!click) await win.webContents.executeJavaScript(`document.querySelector('.ProseMirror')?.focus()`);
      // Characters are typed; {Backspace}, {Enter}, {Cmd+Z} etc. are key presses.
      for (const part of typeText.split(/(\{[^}]+\})/)) {
        const key = /^\{(.+)\}$/.exec(part)?.[1];
        if (key) {
          const names = key.split("+");
          const keyCode = names.pop()!;
          const modifiers = names.map((m) => (m === "Cmd" ? "meta" : m.toLowerCase())) as ("meta" | "shift" | "control" | "alt")[];
          win.webContents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
          if (keyCode.length === 1 && !modifiers.length) win.webContents.sendInputEvent({ type: "char", keyCode });
          win.webContents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
          await new Promise((r) => setTimeout(r, 400));
        } else for (const ch of part) win.webContents.sendInputEvent({ type: "char", keyCode: ch });
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    const scroll = arg("--scroll");
    if (scroll) {
      const info = await win.webContents.executeJavaScript(`(() => { const c = document.querySelector('.canvas'); c.scrollTop = ${Number(scroll)}; return { top: c.scrollTop, h: c.scrollHeight, ch: c.clientHeight, gaps: document.querySelectorAll('.page-gap').length }; })()`);
      process.stdout.write(`[screenshot] ${JSON.stringify(info)}\n`);
      win.webContents.invalidate();
      await new Promise((r) => setTimeout(r, 800));
      await new Promise((r) => setTimeout(r, 400));
    }
    await writeFile(shot, (await win.webContents.capturePage()).toPNG());
    app.exit(0);
  }
}
