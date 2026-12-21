/**
 * Choekay document → print HTML. Chromium lays this out with CSS Paged
 * Media and prints it to PDF, so the shaping engine (HarfBuzz inside
 * Chromium) is the same one the editor uses on screen.
 */
import type { Block, ChoekayDocument, Inline, Mark } from "@choekay/format";
import { fontFaceCss, fontRules, familyName, type FontSource } from "./fonts";
import { justifyTibetan, measureTshegMargins } from "./justify";
import { mmToPx, paginateDocument } from "./paginate";

export interface RenderOptions {
  /** Include the pagination/justification script (default true). */
  scripts?: boolean;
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

/** Page geometry in mm, orientation applied. */
export function pageGeometry(doc: ChoekayDocument) {
  const { page } = doc;
  const landscape = page.orientation === "landscape";
  const widthMm = landscape ? page.size.heightMm : page.size.widthMm;
  const heightMm = landscape ? page.size.widthMm : page.size.heightMm;
  const m = page.marginsMm;
  return { widthMm, heightMm, margins: m, contentWidthMm: widthMm - m.left - m.right, contentHeightMm: heightMm - m.top - m.bottom };
}

/**
 * Block styles shared by print and the editor. Anything that changes line
 * breaking or block height must live here, so the editor and the PDF lay out
 * text identically; editor-only decoration must not affect layout.
 */
export function blockCss(scope: string, doc: ChoekayDocument): string {
  const lh = doc.styles.lineHeight;
  const s = (sel: string) => sel.split(",").map((x) => `${scope} ${x.trim()}`).join(", ");
  return `
${scope || "body"} { white-space: break-spaces; overflow-wrap: break-word; font-variant-ligatures: normal; font-feature-settings: normal; }
${s("p, .verse, .mantra, .colophon")} { margin: 0 0 0.5em; }
${s("h1, h2, h3")} { font-weight: normal; line-height: ${lh}; margin: 0.6em 0 0.4em; }
${s("h1")} { font-size: 1.6em; text-align: center; } ${s("h2")} { font-size: 1.3em; } ${s("h3")} { font-size: 1.1em; }
${s(".verse")} { padding-inline-start: 1.5em; }
${s(".verse .line")} { text-indent: -1em; padding-inline-start: 1em; }
${s(".mantra")} { text-align: center; }
${s(".colophon")} { margin-top: 1.5em; font-size: 0.9em; text-align: center; }
${s(".page-break")} { height: 0; margin: 0; }`;
}

export function documentCss(doc: ChoekayDocument, opts: RenderOptions): string {
  const { page, styles } = doc;
  const g = pageGeometry(doc);
  const m = g.margins;
  const faces: Record<string, FontSource[]> = {};
  for (const [script, ref] of Object.entries(styles.fonts)) if (ref) faces[script] = opts.resolveFont(ref);
  const counter = page.numbering.style === "tibetan" ? "counter(page, tibetan)" : "counter(page)";
  const pos = page.numbering.position === "footer-center" ? "@bottom-center" : page.numbering.position === "footer-outside" ? "@bottom-right" : "@top-right";
  return `
${fontFaceCss("Choekay Body", faces)}
@page {
  size: ${g.widthMm}mm ${g.heightMm}mm;
  margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
  ${page.numbering.style === "none" ? "" : `${pos} { content: ${counter}; font-family: "${familyName("Choekay Body", page.numbering.style === "tibetan" ? "Tibt" : "Latn")}"; font-size: ${styles.sizePt * 0.75}pt; }`}
}
@page :first { counter-reset: page ${page.numbering.start - 1}; }
${fontRules("Choekay Body", Object.keys(faces), "html", doc.metadata.language)}
html { font-size: ${styles.sizePt}pt; line-height: ${styles.lineHeight}; color: #000;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-kerning: normal; }
/* Screen layout must equal print layout: pagination and justification are measured on screen. */
body { margin: 0; width: ${g.contentWidthMm}mm; }
/* Pages are decided by paginateDocument(); Chromium only prints them. */
.page { display: flow-root; break-after: page; }
.page:last-child { break-after: auto; }
.page > :first-child { margin-top: 0; }
${blockCss("", doc)}
${opts.extraCss ?? ""}`;
}

export function renderDocumentHtml(doc: ChoekayDocument, opts: RenderOptions): string {
  docLang = doc.metadata.language;
  return `<!DOCTYPE html>
<html lang="${esc(doc.metadata.language)}">
<head><meta charset="utf-8"><title>${esc(doc.metadata.title)}</title>
<style>${documentCss(doc, opts)}</style>${opts.scripts === false ? "" : layoutScript(mmToPx(pageGeometry(doc).contentHeightMm))}</head>
<body>${doc.body.map(block).join("\n")}</body></html>`;
}

export { block as renderBlock, inlines as renderInlines };

/**
 * Print-time script: paginate, then justify (justification never moves line
 * breaks, so it is safe after splitting). The result is left on
 * window.__choekayLayout for the PDF step.
 */
export function layoutScript(contentHeightPx: number): string {
  return `<script>${serialize(measureTshegMargins, justifyTibetan, paginateDocument)}
window.__choekayReady = document.fonts.ready.then(() => {
  window.__choekayLayout = ${paginateDocument.name}(document.body, ${contentHeightPx});
  ${justifyTibetan.name}(document);
  return window.__choekayLayout;
});</script>`;
}

/**
 * Functions as script text, declared under their *runtime* names. A bundler
 * may rename a function and the references to it; using fn.name keeps the
 * declarations and the cross-references consistent either way.
 */
export function serialize(...fns: ((...a: never[]) => unknown)[]): string {
  return fns.map((f) => `const ${f.name} = (${f.toString()});`).join("\n");
}
