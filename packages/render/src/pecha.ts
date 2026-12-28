/**
 * Pecha rendering: a Choekay document as traditional loose leaves.
 *
 * The text flows continuously through the sides: block boundaries become a
 * space, as pecha text is written without paragraph layout. Each side holds
 * exactly the configured number of lines; the font size follows from the
 * frame height (line height = text box height / lines). Every side is fully
 * justified at tshegs, except the final line of the text.
 *
 * layoutPecha() runs in the page (print window and Pecha Studio preview),
 * so the preview is the same layout that is printed.
 */
import { pechaColumns, type ChoekayDocument, type Inline, type PechaColumn, type PechaLayout, type PechaSideKind } from "@choekay/format";
import { toTibetanDigits, toTibetanNumberWords } from "@choekay/text";
import { fontFaceCss, fontRules, type FontSource } from "./fonts";
import { justifyTibetan, measureTshegMargins } from "./justify";
import { renderInlines, serialize } from "./html";

export interface PechaRuntimeConfig {
  title: { enabled: boolean; text: string; lines: number; framed: boolean };
  opening: { lines: number };
  body: { lines: number };
  /** Columns per side kind, and sides with columns of their own (key: side number, 1-based). */
  columns: Record<PechaSideKind, PechaColumn[]>;
  sideColumns: Record<string, PechaColumn[]>;
  lineSpacing: number;
  label: { text: string; direction: "bottom-to-top" | "top-to-bottom"; position: "box" | "margin" };
  /** Margin label number for folio n is folioLabels[n - 1] ("" when numbering is off). */
  folioLabels: string[];
  rotateBackSides: boolean;
  /** Image URL per package path. */
  images: Record<string, string>;
}

export interface PechaLayoutResult {
  pages: number;
  folios: number;
  oversized: string[];
}

/** Lay out #pecha-flow into framed sides inside #pecha-sides. Self-contained (serialized). */
export function layoutPecha(body: HTMLElement, cfg: PechaRuntimeConfig): PechaLayoutResult {
  const doc = body.ownerDocument;
  const win = doc.defaultView!;
  const flow = doc.getElementById("pecha-flow")!;
  const out = doc.getElementById("pecha-sides")!;
  out.textContent = "";
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  let side = 0;

  /** A new side; returns its text paragraphs in reading order. */
  function makeSide(kind: "title" | "opening" | "body"): { ps: HTMLElement[]; lines: number } {
    const folio = Math.floor(side / 2) + 1;
    const front = side % 2 === 0;
    const cols = cfg.sideColumns[String(side + 1)] ?? cfg.columns[kind];
    const el = doc.createElement("section");
    el.className = `side ${kind} ${front ? "front" : "back"}${!front && cfg.rotateBackSides ? " rotated" : ""}`;
    el.dataset.folio = String(folio);
    el.dataset.side = String(side + 1);
    const num = cfg.folioLabels[folio - 1] ?? "";
    const labelText = front && kind !== "title" ? `${cfg.label.text}${cfg.label.text && num ? " " : ""}${num}` : "";
    const label = (where: string) => (labelText ? `<div class="label ${where} ${cfg.label.direction}">${esc(labelText)}</div>` : "");
    let labelPlaced = cfg.label.position === "margin";
    const cells = cols.map((c, i) => {
      const edge = i === 0 ? "" : " sep";
      if (c.type === "text") return `<div class="text-box${edge}"><p class="text"></p></div>`;
      if (c.type === "image") {
        const src = cfg.images[c.asset];
        const img = src ? `<img src="${esc(src)}" alt="">` : `<span class="missing">image missing</span>`;
        return `<div class="box image${edge}">${img}${c.caption ? `<div class="caption">${esc(c.caption)}</div>` : ""}</div>`;
      }
      const inner = labelPlaced ? "" : label("in-box");
      labelPlaced = true;
      return `<div class="box${edge}">${inner}</div>`;
    });
    const tracks = cols.map((c) => (c.type === "text" && c.widthMm === undefined ? "minmax(0, 1fr)" : `${c.widthMm}mm`)).join(" ");
    el.innerHTML = `<div class="outer"></div>${cfg.label.position === "margin" ? label("in-margin") : ""}<div class="frame" style="grid-template-columns:${tracks}">${cells.join("")}</div>`;
    out.appendChild(el);
    side++;
    const lines = kind === "title" ? cfg.title.lines : kind === "opening" ? cfg.opening.lines : cfg.body.lines;
    const ps = Array.from(el.querySelectorAll<HTMLElement>(".text"));
    for (const p of ps) {
      const tb = p.parentElement!;
      const cs = win.getComputedStyle(tb);
      const h = tb.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const lh = h / Math.max(1, lines);
      p.style.lineHeight = `${lh}px`;
      p.style.fontSize = `${lh / cfg.lineSpacing}px`;
    }
    return { ps, lines };
  }

  /** Move about n characters from the start of flow into target, ending after a tsheg, shad or space. */
  function takePrefix(target: HTMLElement, n: number): boolean {
    const walker = doc.createTreeWalker(flow, 4);
    let acc = 0;
    let endNode: Text | null = null;
    let endOff = 0;
    for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
      if (acc + t.data.length >= n) {
        const from = Math.max(0, n - acc);
        const m = /[\u0F0B\u0F0D\u0F0E\s]/u.exec(t.data.slice(from));
        endNode = t;
        endOff = m ? from + m.index + 1 : t.data.length;
        break;
      }
      acc += t.data.length;
    }
    const r = doc.createRange();
    r.setStart(flow, 0);
    if (endNode) r.setEnd(endNode, endOff);
    else r.setEnd(flow, flow.childNodes.length);
    target.appendChild(r.extractContents());
    return !!flow.textContent;
  }

  /** Start (node, offset) of line `k` (0-based) in p, or null if p has ≤ k lines. */
  function lineStart(p: HTMLElement, k: number): { node: Text; offset: number } | null {
    const tol = parseFloat(win.getComputedStyle(p).fontSize) * 0.5;
    const walker = doc.createTreeWalker(p, 4);
    const range = doc.createRange();
    let line = -1;
    let top = -Infinity;
    for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
      for (let i = 0; i < t.data.length; i++) {
        const c = t.data.charCodeAt(i);
        if (c >= 0xdc00 && c <= 0xdfff) continue;
        range.setStart(t, i);
        range.setEnd(t, i + (c >= 0xd800 && c <= 0xdbff ? 2 : 1));
        const r = range.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.top > top + tol) {
          line++;
          top = r.top;
          if (line === k) return { node: t, offset: i };
        }
      }
    }
    return null;
  }

  if (cfg.title.enabled) {
    const p = makeSide("title").ps[0];
    if (p) {
      p.parentElement!.classList.add("title-box");
      if (cfg.title.framed) p.classList.add("framed");
      p.textContent = cfg.title.text;
    }
  }

  const firstText = side;
  let placed = false;
  const oversized: string[] = [];
  // At least one text column, even for an empty document, so there is somewhere to type.
  while (!placed || flow.textContent) {
    const { ps, lines } = makeSide(side === firstText ? "opening" : "body");
    for (const p of ps) {
      placed = true;
      // Fill with enough text for lines + 1 lines, in chunks.
      let more = true;
      let chunk = 400;
      while (more && !lineStart(p, lines)) {
        more = takePrefix(p, chunk);
        chunk *= 2;
      }
      const at = lineStart(p, lines);
      p.dataset.justify = "tibetan";
      if (at) {
        const r = doc.createRange();
        r.setStart(at.node, at.offset);
        r.setEnd(p, p.childNodes.length);
        flow.insertBefore(r.extractContents(), flow.firstChild);
        p.dataset.justifyLast = "true";
      }
      if (!flow.textContent) break;
    }
    if (side > 4000) {
      oversized.push("layout stopped: more than 2000 folios");
      break;
    }
  }
  return { pages: side, folios: Math.ceil(side / 2), oversized };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The document's text as one continuous run of inlines (block boundaries become a space). */
export function pechaFlowHtml(doc: ChoekayDocument): string {
  const parts: string[] = [];
  const add = (l: Inline[]) => {
    const inlines = l.map((i) => (i.type === "hardBreak" ? { type: "text" as const, text: " " } : i));
    // Same rule as the editor's text mapping (pecha-edit.ts): whitespace-only lines are left out.
    if (inlines.map((i) => i.text).join("").trim()) parts.push(renderInlines(inlines));
  };
  for (const b of doc.body) {
    if (b.type === "verse") b.lines.forEach(add);
    else if ("content" in b) add(b.content);
  }
  return parts.join(" ");
}

export function pechaRuntimeConfig(doc: ChoekayDocument, layout: PechaLayout, images: Record<string, string> = {}): PechaRuntimeConfig {
  const n = layout.marginLabel.numbering;
  const folioLabels = Array.from({ length: 999 }, (_, i) => (n === "digits" ? toTibetanDigits(i + 1) : n === "words" ? toTibetanNumberWords(i + 1) : ""));
  return {
    title: { enabled: layout.title.enabled, text: layout.title.text || doc.metadata.title, lines: layout.title.lines, framed: layout.title.framed ?? true },
    opening: { lines: layout.opening.lines },
    body: { lines: layout.body.lines },
    columns: { title: pechaColumns(layout, "title"), opening: pechaColumns(layout, "opening"), body: pechaColumns(layout, "body") },
    sideColumns: layout.sideColumns ?? {},
    lineSpacing: layout.lineSpacing,
    label: { text: layout.marginLabel.text, direction: layout.marginLabel.direction, position: layout.marginLabel.position ?? "box" },
    folioLabels,
    rotateBackSides: layout.print.rotateBackSides,
    images,
  };
}

export interface PechaRenderOptions {
  resolveFont: (ref: { family: string; id?: string }) => FontSource[];
  scripts?: boolean;
  /** Image URL per package path (e.g. data: URLs of the document's assets). */
  images?: Record<string, string>;
}

export function pechaCss(doc: ChoekayDocument, layout: PechaLayout, opts: PechaRenderOptions): string {
  const faces: Record<string, FontSource[]> = {};
  for (const [script, ref] of Object.entries(doc.styles.fonts)) if (ref) faces[script] = opts.resolveFont(ref);
  const f = layout.frame;
  const line = (style: string) => (style === "none" ? "none" : style === "single" ? "0.9pt solid #000" : "2.8pt double #000");
  const border = line(f.style);
  const o = layout.outerFrame;
  const gap = o ? o.gapMm : 0;
  const pos = (k: "top" | "bottom" | "left" | "right") => f.offsetsMm[k] + gap;
  // Space below the frame (captions) and left of it (margin label).
  const below = o ? o.gapMm : f.offsetsMm.bottom;
  const leftSpace = o ? o.gapMm : f.offsetsMm.left;
  return `
${fontFaceCss("Pecha", faces)}
${fontRules("Pecha", Object.keys(faces), "html", doc.metadata.language)}
@page pecha { size: ${layout.leaf.widthMm}mm ${layout.leaf.heightMm}mm; margin: 0; }
html { color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-kerning: normal; }
body { margin: 0; }
#pecha-flow { display: none; }
.side { page: pecha; position: relative; width: ${layout.leaf.widthMm}mm; height: ${layout.leaf.heightMm}mm; overflow: hidden; break-after: page; background: #fff; }
.side:last-child { break-after: auto; }
.outer { ${o ? `position: absolute; top: ${f.offsetsMm.top}mm; bottom: ${f.offsetsMm.bottom}mm; left: ${f.offsetsMm.left}mm; right: ${f.offsetsMm.right}mm; box-sizing: border-box; border: ${line(o.style)};` : "display: none;"} }
.frame { position: absolute; top: ${pos("top")}mm; bottom: ${pos("bottom")}mm; left: ${pos("left")}mm; right: ${pos("right")}mm;
  display: grid; box-sizing: border-box; border: ${border}; }
.side.rotated .frame, .side.rotated .outer { transform: rotate(180deg); }
.sep { border-inline-start: ${border}; }
.box { position: relative; display: flex; align-items: center; justify-content: center; min-width: 0; }
.box.image { padding: 0.8mm; box-sizing: border-box; }
.box.image img { width: 100%; height: 100%; object-fit: contain; display: block; }
.box.image .missing { font: 9px sans-serif; color: #b00; }
.caption { position: absolute; left: 0; right: 0; top: 100%; height: ${below}mm; display: flex; align-items: center; justify-content: center;
  font-size: ${Math.min(below * 0.5, 3.5).toFixed(2)}mm; line-height: 1; white-space: nowrap; overflow: hidden; }
.text-box { padding: ${f.insetMm}mm; overflow: hidden; min-width: 0; }
.text { margin: 0; white-space: break-spaces; overflow-wrap: break-word; }
.title .text-box { display: flex; align-items: center; justify-content: center; }
.title .text { text-align: center; padding: 0 6mm; }
.title .text.framed { border: ${border}; }
.label { writing-mode: vertical-rl; line-height: 1.6; white-space: nowrap; }
.label.in-box { font-size: calc(${f.sideBoxMm}mm * 0.28); }
.label.in-margin { position: absolute; left: ${o ? f.offsetsMm.left : 0}mm; width: ${leftSpace}mm; top: ${pos("top")}mm; bottom: ${pos("bottom")}mm;
  display: flex; align-items: center; justify-content: center; font-size: ${Math.min(leftSpace * 0.55, 5).toFixed(2)}mm; }
.label.bottom-to-top { transform: rotate(180deg); }
@media screen {
  html { background: transparent; }
  .side { margin: 0 0 14px; box-shadow: 0 1px 3px rgb(0 0 0 / 0.15); }
  /* Bundled font only, so the font preflight (which runs on screen) sees no OS font. */
  .side::after { content: "folio " attr(data-folio); position: absolute; right: 2mm; bottom: 0.5mm; font: 9px "Pecha Latn"; color: #b0a89a; }
  .side.back::after { content: "side " attr(data-side) " · folio " attr(data-folio) " back"; }
  .side.front::after { content: "side " attr(data-side) " · folio " attr(data-folio) " front"; }
}`;
}

export function renderPechaHtml(doc: ChoekayDocument, layout: PechaLayout, opts: PechaRenderOptions): string {
  const cfg = pechaRuntimeConfig(doc, layout, opts.images);
  const script = opts.scripts === false ? "" : `<script>${serialize(measureTshegMargins, justifyTibetan, layoutPecha)}
// The flow is hidden and the sides are created during layout, so no face is
// "in use" yet: load every face explicitly before measuring anything.
window.__choekayReady = Promise.all(Array.from(document.fonts, (f) => f.load())).then(() => document.fonts.ready).then(() => {
  window.__choekayLayout = ${layoutPecha.name}(document.body, ${JSON.stringify(cfg)});
  ${justifyTibetan.name}(document);
  return window.__choekayLayout;
});</script>`;
  return `<!DOCTYPE html>
<html lang="${esc(doc.metadata.language)}">
<head><meta charset="utf-8"><title>${esc(doc.metadata.title)}</title>
<style>${pechaCss(doc, layout, opts)}</style>${script}</head>
<body><div id="pecha-flow">${pechaFlowHtml(doc)}</div><div id="pecha-sides"></div></body></html>`;
}
