import { BrowserWindow } from "electron";

export interface PlatformFontUse {
  familyName: string;
  postScriptName: string;
  /** true when the font came from a web font (@font-face), false for an OS font. */
  isCustomFont: boolean;
  glyphCount: number;
  /** Text of a few nodes that used it, for the preflight report. */
  samples: string[];
}

export interface PdfResult {
  pdf: Buffer;
  fontsLoaded: string[];
  fontsFailed: string[];
  /** Fonts Chromium actually used to draw the text (DevTools CSS.getPlatformFontsForNode). */
  platformFonts: PlatformFontUse[];
  /** Pages decided by the pagination engine (absent for HTML without it). */
  layout?: { pages: number; oversized: string[] };
  /** Pages actually in the PDF. Must equal layout.pages, else a page overflowed. */
  pdfPages: number;
}

/** Page objects in a Skia-written PDF ("/Type /Page", not "/Pages"). */
export function countPdfPages(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

/**
 * Ask Chromium which fonts it really used. CSS font-family only states a
 * wish; when a font lacks a character or a weight, Chromium may draw with an
 * OS font instead, and that font would end up in the PDF. This is the
 * preflight that catches it.
 */
async function platformFonts(win: BrowserWindow): Promise<PlatformFontUse[]> {
  const dbg = win.webContents.debugger;
  dbg.attach("1.3");
  try {
    await dbg.sendCommand("DOM.enable");
    await dbg.sendCommand("CSS.enable");
    const { root } = (await dbg.sendCommand("DOM.getDocument", { depth: -1 })) as { root: { nodeId: number } };
    const { nodeIds } = (await dbg.sendCommand("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "body, body *" })) as { nodeIds: number[] };
    const uses = new Map<string, PlatformFontUse>();
    for (const nodeId of nodeIds) {
      const { fonts } = (await dbg.sendCommand("CSS.getPlatformFontsForNode", { nodeId })) as {
        fonts: { familyName: string; postScriptName: string; isCustomFont: boolean; glyphCount: number }[];
      };
      if (!fonts.length) continue;
      let text = "";
      for (const f of fonts) {
        const u = uses.get(f.postScriptName) ?? { ...f, glyphCount: 0, samples: [] };
        u.glyphCount += f.glyphCount;
        if (u.samples.length < 3 && (!f.isCustomFont)) {
          text ||= ((await dbg.sendCommand("DOM.getOuterHTML", { nodeId })) as { outerHTML: string }).outerHTML.replace(/<[^>]+>/g, "").slice(0, 60);
          u.samples.push(text);
        }
        uses.set(f.postScriptName, u);
      }
    }
    return [...uses.values()];
  } finally {
    dbg.detach();
  }
}

/**
 * Print an HTML file to PDF with Chromium. Waits until every web font has
 * loaded (font-display: block plus document.fonts.ready), so a PDF is never
 * produced with fallback fonts.
 */
export async function htmlFileToPdf(htmlPath: string): Promise<PdfResult> {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: false, sandbox: true } });
  try {
    await win.loadFile(htmlPath);
    const fonts = (await win.webContents.executeJavaScript(`
      (async () => {
        await Promise.allSettled([...document.fonts].map((f) => f.load()));
        await document.fonts.ready;
        if (window.__choekayReady) await window.__choekayReady;
        const out = { loaded: [], failed: [], layout: window.__choekayLayout ? { pages: window.__choekayLayout.pages, oversized: window.__choekayLayout.oversized } : undefined };
        for (const f of document.fonts) (f.status === "loaded" ? out.loaded : out.failed).push(f.family + " " + f.unicodeRange);
        return out;
      })()
    `)) as { loaded: string[]; failed: string[]; layout?: { pages: number; oversized: string[] } };
    const used = await platformFonts(win);
    const pdf = await win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      generateTaggedPDF: true,
      generateDocumentOutline: true,
    });
    return { pdf, fontsLoaded: fonts.loaded, fontsFailed: fonts.failed, platformFonts: used, layout: fonts.layout, pdfPages: countPdfPages(pdf) };
  } finally {
    win.destroy();
  }
}

export async function htmlFileToPng(htmlPath: string, width = 1200): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, width, height: 800, webPreferences: { sandbox: true } });
  try {
    await win.loadFile(htmlPath);
    await win.webContents.executeJavaScript("document.fonts.ready.then(() => true)");
    const height = (await win.webContents.executeJavaScript("document.documentElement.scrollHeight")) as number;
    win.setContentSize(width, Math.min(height, 8000));
    await new Promise((r) => setTimeout(r, 300));
    return (await win.webContents.capturePage()).toPNG();
  } finally {
    win.destroy();
  }
}
