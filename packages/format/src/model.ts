/**
 * Choekay document format, version 1 (specification: docs/format/spec-v1.md).
 *
 * This model is the source of truth. It is deliberately independent of any
 * editor: the desktop editor (Tiptap/ProseMirror) converts to and from it at
 * the boundary, so the editor can be replaced without touching documents.
 */

export const FORMAT_ID = "choekay";
export const FORMAT_VERSION = 1;
export const MIME_TYPE = "application/vnd.choekay+zip";

/** BCP 47 tags. Conventions: dz, bo, sa-Tibt, sa-Latn (IAST), bo-Latn-x-wylie, en. */
export type LanguageTag = string;

export interface ChoekayDocument {
  format: typeof FORMAT_ID;
  formatVersion: typeof FORMAT_VERSION;
  id: string;
  metadata: Metadata;
  styles: Styles;
  page: PageSetup;
  body: Block[];
}

export interface Metadata {
  title: string;
  /** Primary language of the document. */
  language: LanguageTag;
  authors?: string[];
  translators?: string[];
  /** Where the text comes from (edition, manuscript, collection). Free text. */
  source?: string;
  lineage?: string;
  created: string; // ISO 8601
  modified: string; // ISO 8601
}

/** A font is referenced by family name; the font registry resolves it. */
export interface FontRef {
  family: string;
  /** Stable id in the font registry, when known (e.g. "jomolhari"). */
  id?: string;
}

export interface Styles {
  /** Default font per ISO 15924 script. Tibt covers Dzongkha and Tibetan. */
  fonts: Partial<Record<"Tibt" | "Latn" | string, FontRef>>;
  sizePt: number;
  /** Unitless multiple of the font size. */
  lineHeight: number;
}

export interface PageSize {
  /** "A4", "A5", "Letter", "pecha-…", or "custom". */
  name: string;
  widthMm: number;
  heightMm: number;
}

export interface PageSetup {
  size: PageSize;
  orientation: "portrait" | "landscape";
  marginsMm: { top: number; right: number; bottom: number; left: number };
  numbering: { style: "none" | "arabic" | "tibetan"; start: number; position: "footer-center" | "footer-outside" | "header-outside" };
}

export const PAGE_SIZES: Record<string, PageSize> = {
  A4: { name: "A4", widthMm: 210, heightMm: 297 },
  A5: { name: "A5", widthMm: 148, heightMm: 210 },
  Letter: { name: "Letter", widthMm: 215.9, heightMm: 279.4 },
};

export type Align = "start" | "center" | "end" | "justify";

export interface BlockBase {
  /** Stable id: survives edits, used for references, comments and diffs. */
  id: string;
  lang?: LanguageTag;
}

export interface Paragraph extends BlockBase {
  type: "paragraph";
  align?: Align;
  content: Inline[];
}

export interface Heading extends BlockBase {
  type: "heading";
  level: 1 | 2 | 3;
  align?: Align;
  content: Inline[];
}

/** A verse (tshigs bcad): an ordered set of lines that must not be reflowed into prose. */
export interface Verse extends BlockBase {
  type: "verse";
  lines: Inline[][];
}

/** A mantra: kept together on one line where possible, never hyphenated or spell-checked. */
export interface Mantra extends BlockBase {
  type: "mantra";
  content: Inline[];
}

/** Colophon (smon byang / mjug byang): closing statement of authorship and circumstances. */
export interface Colophon extends BlockBase {
  type: "colophon";
  content: Inline[];
}

export interface PageBreak extends BlockBase {
  type: "pageBreak";
}

export type Block = Paragraph | Heading | Verse | Mantra | Colophon | PageBreak;

export type Mark =
  | { type: "bold" }
  | { type: "italic" }
  | { type: "underline" }
  | { type: "strike" }
  | { type: "font"; font: FontRef }
  | { type: "size"; pt: number }
  | { type: "color"; value: string };

export interface Text {
  type: "text";
  text: string;
  marks?: Mark[];
  lang?: LanguageTag;
}

export interface HardBreak {
  type: "hardBreak";
}

export type Inline = Text | HardBreak;

export function newId(): string {
  return crypto.randomUUID();
}

export function emptyDocument(title: string, language: LanguageTag = "dz"): ChoekayDocument {
  const now = new Date().toISOString();
  return {
    format: FORMAT_ID,
    formatVersion: FORMAT_VERSION,
    id: newId(),
    metadata: { title, language, created: now, modified: now },
    styles: {
      fonts: { Tibt: { family: "Jomolhari", id: "jomolhari" }, Latn: { family: "Gentium Plus", id: "gentium-plus" } },
      sizePt: 16,
      lineHeight: 1.9,
    },
    page: {
      size: PAGE_SIZES.A4!,
      orientation: "portrait",
      marginsMm: { top: 25, right: 22, bottom: 25, left: 22 },
      numbering: { style: "tibetan", start: 1, position: "footer-center" },
    },
    body: [{ type: "paragraph", id: newId(), content: [] }],
  };
}

/** Every text run in document order, with the block it belongs to. */
export function* textRuns(doc: ChoekayDocument): Generator<{ block: Block; text: Text }> {
  for (const block of doc.body) {
    const inlineLists = block.type === "verse" ? block.lines : "content" in block ? [block.content] : [];
    for (const list of inlineLists) for (const i of list) if (i.type === "text") yield { block, text: i };
  }
}

/** Plain text of the document, blocks separated by newlines (used for search and diffs). */
export function plainText(doc: ChoekayDocument): string {
  return doc.body
    .map((b) => {
      const line = (l: Inline[]) => l.map((i) => (i.type === "text" ? i.text : "\n")).join("");
      if (b.type === "verse") return b.lines.map(line).join("\n");
      if ("content" in b) return line(b.content);
      return "";
    })
    .join("\n");
}
