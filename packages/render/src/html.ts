/**
 * Choekay document → print HTML. Chromium lays this out with CSS Paged
 * Media and prints it to PDF, so the shaping engine (HarfBuzz inside
 * Chromium) is the same one the editor uses on screen.
 */
import type { Block, ChoekayDocument, Inline, Mark } from "@choekay/format";
import { fontFaceCss, fontRules, familyName, type FontSource } from "./fonts";
import { justifyScript } from "./justify";

export interface RenderOptions {
  /** Resolves a document FontRef id/family to loadable files. */
  resolveFont: (ref: { family: string; id?: string }) => FontSource[];
  extraCss?: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ALIGN: Record<string, string> = { start: "left", center: "center", end: "right", justify: "justify" };

function markCss(m: Mark): string {
  switch (m.type) {
    case "font": return `font-family:'${m.font.family}'`;
    case "size": return `font-size:${m.pt}pt`;
    case "color": return /^#[0-9a-f]{3,8}$/i.test(m.value) ? `color:${m.value}` : "";
    default: return "";
  }
}

function inlines(list: Inline[]): string {
  return list
    .map((i) => {
      if (i.type === "hardBreak") return "<br>";
      let html = esc(i.text);
      const style = (i.marks ?? []).map(markCss).filter(Boolean).join(";");
      for (const m of i.marks ?? []) {
        if (m.type === "bold") html = `<b>${html}</b>`;
        if (m.type === "italic") html = `<i>${html}</i>`;
        if (m.type === "underline") html = `<u>${html}</u>`;
        if (m.type === "strike") html = `<s>${html}</s>`;
      }
      if (style || i.lang) html = `<span${i.lang ? ` lang="${esc(i.lang)}"` : ""}${style ? ` style="${esc(style)}"` : ""}>${html}</span>`;
      return html;
    })
    .join("");
}

let docLang = "bo";
const TIB = /^(bo|dz|sa-Tibt|xsr|lbj)(-|$)/;
function isTibetanBlock(b: Block): boolean {
  return TIB.test(b.lang ?? docLang);
}

function block(b: Block): string {
  const lang = b.lang ? ` lang="${esc(b.lang)}"` : "";
  const id = ` id="b-${esc(b.id)}"`;
  switch (b.type) {
    case "paragraph": {
      const tj = b.align === "justify" && isTibetanBlock(b);
      const style = b.align && !tj ? ` style="text-align:${ALIGN[b.align]}"` : "";
      return `<p${id}${lang}${style}${tj ? ` data-justify="tibetan"` : ""}>${inlines(b.content) || "<br>"}</p>`;
    }
    case "heading": return `<h${b.level}${id}${lang}${b.align ? ` style="text-align:${ALIGN[b.align]}"` : ""}>${inlines(b.content)}</h${b.level}>`;
    case "verse": return `<div class="verse"${id}${lang}>${b.lines.map((l) => `<div class="line">${inlines(l)}</div>`).join("")}</div>`;
    case "mantra": return `<p class="mantra"${id}${lang}>${inlines(b.content)}</p>`;
    case "colophon": return `<p class="colophon"${id}${lang}>${inlines(b.content)}</p>`;
    case "pageBreak": return `<div class="page-break"${id}></div>`;
  }
}

export function documentCss(doc: ChoekayDocument, opts: RenderOptions): string {
  const { page, styles } = doc;
  const landscape = page.orientation === "landscape";
  const w = landscape ? page.size.heightMm : page.size.widthMm;
  const h = landscape ? page.size.widthMm : page.size.heightMm;
  const m = page.marginsMm;
  const faces: Record<string, FontSource[]> = {};
  for (const [script, ref] of Object.entries(styles.fonts)) if (ref) faces[script] = opts.resolveFont(ref);
  const counter = page.numbering.style === "tibetan" ? "counter(page, tibetan)" : "counter(page)";
  const pos = page.numbering.position === "footer-center" ? "@bottom-center" : page.numbering.position === "footer-outside" ? "@bottom-right" : "@top-right";
  return `
${fontFaceCss("Choekay Body", faces)}
@page {
  size: ${w}mm ${h}mm;
  margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
  ${page.numbering.style === "none" ? "" : `${pos} { content: ${counter}; font-family: "${familyName("Choekay Body", page.numbering.style === "tibetan" ? "Tibt" : "Latn")}"; font-size: ${styles.sizePt * 0.75}pt; }`}
}
@page :first { counter-reset: page ${page.numbering.start - 1}; }
${fontRules("Choekay Body", Object.keys(faces), "html", doc.metadata.language)}
html { font-size: ${styles.sizePt}pt; line-height: ${styles.lineHeight}; color: #000;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-kerning: normal; }
/* Screen layout must equal print layout: justification is measured on screen. */
body { margin: 0; width: ${w - m.left - m.right}mm; }
p, .verse, .mantra, .colophon { margin: 0 0 0.5em; orphans: 2; widows: 2; }
h1, h2, h3 { font-weight: normal; line-height: ${styles.lineHeight}; margin: 0.6em 0 0.4em; break-after: avoid; }
h1 { font-size: 1.6em; text-align: center; } h2 { font-size: 1.3em; } h3 { font-size: 1.1em; }
.verse { break-inside: avoid; padding-inline-start: 1.5em; }
.verse .line { text-indent: -1em; padding-inline-start: 1em; }
.mantra { text-align: center; break-inside: avoid; }
.colophon { margin-top: 1.5em; font-size: 0.9em; text-align: center; }
.page-break { break-after: page; }
${opts.extraCss ?? ""}`;
}

export function renderDocumentHtml(doc: ChoekayDocument, opts: RenderOptions): string {
  docLang = doc.metadata.language;
  return `<!DOCTYPE html>
<html lang="${esc(doc.metadata.language)}">
<head><meta charset="utf-8"><title>${esc(doc.metadata.title)}</title>
<style>${documentCss(doc, opts)}</style>${justifyScript()}</head>
<body>${doc.body.map(block).join("\n")}</body></html>`;
}

export { block as renderBlock, inlines as renderInlines };
