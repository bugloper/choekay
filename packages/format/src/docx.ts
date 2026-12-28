/**
 * Import from Word (.docx).
 *
 * Reads paragraphs, headings (by style name), bold/italic/underline/strike,
 * alignment, line breaks and page breaks. Text is stored in NFC, as all
 * Choekay text. Tables are read as their paragraphs; images, footnotes,
 * comments and text boxes are not imported and are reported.
 *
 * Legacy (non-Unicode) Tibetan fonts draw Tibetan with Latin code points,
 * so their text cannot be read as Tibetan. Such runs are detected and
 * reported, and the import is refused: importing them would put meaningless
 * Latin letters into the text.
 */
import { strFromU8, unzipSync } from "fflate";
import { emptyDocument, newId, type Align, type Block, type ChoekayDocument, type Inline, type LanguageTag, type Mark } from "./model";
import { assertDocument } from "./validate";

export interface DocxImport {
  /** The document, or null when the file uses legacy fonts. */
  document: ChoekayDocument | null;
  /** Legacy Tibetan fonts found, with how many characters use each. */
  legacyFonts: { font: string; chars: number }[];
  /** Parts of the file that were not imported (e.g. "3 images"). */
  notImported: string[];
  /** Text runs whose characters were reordered to the canonical (NFC) form. */
  normalized: number;
}

/** Unicode Tibetan fonts (their names also match the legacy pattern below). */
const UNICODE_TIBETAN = /himalaya|jomolhari|machine uni|noto (serif|sans) tibetan|ddc (uchen|joyig|rinzin)|monlam.*(uni|bodyig)|qomolangma|kailasa|yagpo|wangdi|tsuig|uchen ?(sarchen|suring)|panchen|sadri/i;
const TIBETAN_FONT_NAME = /tibet|dzongkha|sambhota|dedris|ededris|bod|chos|ltib|tmw|tcrc|drutsa|uchen|ume|dhoeb|tsugring|jamyang|monlam/i;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e] ?? m);
const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? decode(m[1]!) : null;
};
/** A toggle property (w:b, w:i, …): on unless w:val is 0/false/none. */
const on = (tag: string) => !/\sw:val="(0|false|none)"/.test(tag);

export function importDocx(bytes: Uint8Array, fallbackTitle: string, language: LanguageTag): DocxImport {
  const files = unzipSync(bytes);
  const part = (p: string) => (files[p] ? strFromU8(files[p]!) : null);
  const main = part("word/document.xml");
  if (!main) throw new Error("not a Word document (word/document.xml is missing)");

  // Paragraph style id → level, from the style names (ids are localized).
  const headingStyle = new Map<string, "h1" | "h2" | "h3">();
  for (const m of (part("word/styles.xml") ?? "").matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const name = /<w:name w:val="([^"]+)"/.exec(m[2]!)?.[1]?.toLowerCase();
    if (name === "title") headingStyle.set(m[1]!, "h1");
    else if (name === "heading 1") headingStyle.set(m[1]!, "h2");
    else if (name === "heading 2" || name === "heading 3") headingStyle.set(m[1]!, "h3");
  }
  const title = decode(/<dc:title>([^<]*)<\/dc:title>/.exec(part("docProps/core.xml") ?? "")?.[1] ?? "").trim() || fallbackTitle;

  const body: Block[] = [];
  const legacy = new Map<string, number>();
  let normalized = 0;
  let images = 0;
  let tables = 0;
  let skipDepth = 0; // inside mc:Fallback, w:del, w:instrText…

  let para: { style: string | null; align?: Align; content: Inline[]; pageBreakBefore: boolean } | null = null;
  let run: { marks: Mark[]; fonts: string[]; inProps: boolean } | null = null;
  let inText = false;

  const addText = (raw: string) => {
    if (!para || !run || !raw) return;
    const text = raw.normalize("NFC");
    if (text !== raw) normalized++;
    if (!/[\u0F00-\u0FFF]/u.test(text) && /\p{L}/u.test(text)) {
      const font = run.fonts.find((f) => TIBETAN_FONT_NAME.test(f) && !UNICODE_TIBETAN.test(f));
      if (font) legacy.set(font, (legacy.get(font) ?? 0) + Array.from(text).length);
    }
    const marks = run.marks.length ? [...run.marks] : undefined;
    const last = para.content[para.content.length - 1];
    if (last && last.type === "text" && JSON.stringify(last.marks) === JSON.stringify(marks)) last.text += text;
    else para.content.push(marks ? { type: "text", text, marks } : { type: "text", text });
  };
  const endPara = () => {
    if (!para) return;
    if (para.pageBreakBefore && body.length) body.push({ type: "pageBreak", id: newId() });
    const level = para.style ? headingStyle.get(para.style) : undefined;
    const content = para.content.filter((i) => i.type !== "text" || i.text.length > 0);
    const align = para.align && para.align !== "start" ? para.align : undefined;
    if (level) body.push({ type: "heading", id: newId(), level: level === "h1" ? 1 : level === "h2" ? 2 : 3, content, ...(align ? { align } : {}) });
    else body.push({ type: "paragraph", id: newId(), content, ...(align ? { align } : {}) });
    para = null;
  };

  for (const m of main.matchAll(/<[^>]+>|[^<]+/g)) {
    const tok = m[0];
    if (tok[0] !== "<") {
      if (inText && !skipDepth) addText(decode(tok));
      continue;
    }
    const close = tok[1] === "/";
    const self = tok.endsWith("/>");
    const name = /^<\/?([\w:]+)/.exec(tok)?.[1] ?? "";
    if (name === "mc:Fallback" || name === "w:del" || name === "w:instrText" || name === "w:footnoteReference" || name === "w:txbxContent") {
      if (!self) skipDepth += close ? -1 : 1;
      continue;
    }
    if (skipDepth) continue;
    switch (name) {
      case "w:p":
        if (close) endPara();
        else if (self) { para = { style: null, content: [], pageBreakBefore: false }; endPara(); }
        else para = { style: null, content: [], pageBreakBefore: false };
        break;
      case "w:pStyle":
        if (para) para.style = attr(tok, "w:val");
        break;
      case "w:jc": {
        const v = attr(tok, "w:val");
        if (para && !run) para.align = v === "center" ? "center" : v === "both" || v === "distribute" ? "justify" : v === "right" || v === "end" ? "end" : "start";
        break;
      }
      case "w:pageBreakBefore":
        if (para && on(tok)) para.pageBreakBefore = true;
        break;
      case "w:r":
        if (close) run = null;
        else if (!self) run = { marks: [], fonts: [], inProps: false };
        break;
      case "w:rPr":
        if (run) run.inProps = !close && !self;
        break;
      case "w:b": case "w:i": case "w:strike": case "w:u":
        if (run?.inProps && on(tok)) run.marks.push({ type: name === "w:b" ? "bold" : name === "w:i" ? "italic" : name === "w:u" ? "underline" : "strike" });
        break;
      case "w:rFonts":
        if (run?.inProps) for (const a of ["w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"]) { const f = attr(tok, a); if (f) run.fonts.push(f); }
        break;
      case "w:t":
        inText = !close && !self;
        break;
      case "w:tab":
        if (run && !run.inProps) addText(" ");
        break;
      case "w:br":
      case "w:cr":
        if (!para) break;
        if (attr(tok, "w:type") === "page") {
          const keep: { style: string | null; align?: Align } = { style: para.style, align: para.align };
          endPara();
          body.push({ type: "pageBreak", id: newId() });
          para = { ...keep, content: [], pageBreakBefore: false };
        } else para.content.push({ type: "hardBreak" });
        break;
      case "w:drawing":
      case "w:pict":
        if (!close) images++;
        break;
      case "w:tbl":
        if (!close && !self) tables++;
        break;
    }
  }

  const notImported: string[] = [];
  if (images) notImported.push(`${images} image${images === 1 ? "" : "s"}`);
  if (tables) notImported.push(`${tables} table${tables === 1 ? "" : "s"} (their text was imported as paragraphs)`);
  if (part("word/footnotes.xml")?.includes("<w:t")) notImported.push("footnotes");
  if (part("word/comments.xml")) notImported.push("comments");

  const legacyFonts = Array.from(legacy, ([font, chars]) => ({ font, chars })).sort((a, b) => b.chars - a.chars);
  if (legacyFonts.length) return { document: null, legacyFonts, notImported, normalized };

  const doc = emptyDocument(title, language);
  // Drop leading empty paragraphs; keep the rest (they are spacing in the original).
  while (body.length > 1 && body[0]!.type === "paragraph" && (body[0] as { content: Inline[] }).content.length === 0) body.shift();
  if (body.length) doc.body = body;
  assertDocument(doc);
  return { document: doc, legacyFonts, notImported, normalized };
}
