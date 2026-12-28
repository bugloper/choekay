/** The narrow API the preload script exposes to the renderer as window.choekay. */
import type { ChoekayDocument, Version } from "@choekay/format";

export interface BundledFont {
  id: string;
  family: string;
  scripts: string[];
  style: string;
  license: string;
  designer: string;
  /** file:// URLs of the faces. */
  faces: { url: string; weight: string; style: "normal" | "italic" }[];
}

export interface PreflightFont {
  familyName: string;
  glyphCount: number;
  isCustomFont: boolean;
  allowed: boolean;
  samples: string[];
}

export interface PdfOutcome {
  /** base64 PDF (preview) or written path (export). */
  pdfBase64?: string;
  path?: string;
  fonts: PreflightFont[];
  fontsFailed: string[];
  /** Pages planned by the layout engine vs. pages in the PDF. */
  pages: { planned?: number; inPdf: number; oversized: string[] };
  ok: boolean;
}

export interface FontCheckRow {
  entryId: string;
  ok: boolean;
  problems: string[];
}

export interface FontCheckReport {
  file: string;
  url: string;
  family: string;
  missingTibetan: string[];
  rows: FontCheckRow[];
}

/** Images and other binary parts of a document, by package path ("assets/…"). */
export type Assets = Record<string, Uint8Array>;

export interface OpenResult {
  path: string;
  document: ChoekayDocument;
  assets: Assets;
  history: Version[];
}

export type UpdateState =
  | { kind: "idle" | "checking" | "latest"; current: string }
  | { kind: "available"; current: string; version: string; canInstall: boolean }
  | { kind: "downloading"; current: string; version: string; percent: number }
  | { kind: "ready"; current: string; version: string }
  | { kind: "error"; current: string; message: string };

export interface ChoekayApi {
  /** The operating system (window chrome differs on macOS). */
  platform: string;
  fonts(): Promise<BundledFont[]>;
  open(): Promise<OpenResult | null>;
  openPath(path: string): Promise<OpenResult>;
  onOpenPath(cb: (path: string) => void): void;
  /** Only the assets the document uses are written. */
  save(doc: ChoekayDocument, assets: Assets, history: Version[], path: string | null): Promise<string | null>;
  autosave(doc: ChoekayDocument, assets: Assets, history: Version[]): Promise<void>;
  recoverable(): Promise<{ title: string; modified: string; id: string }[]>;
  recover(id: string): Promise<Omit<OpenResult, "path"> | null>;
  /** Choose a Word (.docx) or text (.txt) file to import. */
  pickImport(): Promise<{ name: string; ext: "docx" | "txt"; bytes: Uint8Array } | null>;
  /** Choose another copy of a document, to compare with the open one. */
  openCopy(): Promise<OpenResult | null>;
  /** Clipboard command on the focused element (as the Edit menu does). */
  edit(command: "cut" | "copy" | "paste"): Promise<void>;
  /** Choose a PNG, JPEG or SVG image. */
  pickImage(): Promise<{ ext: string; bytes: Uint8Array } | null>;
  previewPdf(html: string): Promise<PdfOutcome>;
  exportPdf(html: string, suggestedName: string): Promise<PdfOutcome | null>;
  checkFontFile(): Promise<FontCheckReport | null>;
  onMenu(cb: (action: string) => void): void;
  updateState(): Promise<UpdateState>;
  onUpdate(cb: (s: UpdateState) => void): void;
  checkForUpdates(): Promise<void>;
  /** Windows/Linux: download in the background. macOS: open the release page. */
  downloadUpdate(): Promise<void>;
  /** Quit, install the downloaded update and start again. */
  installUpdate(): Promise<void>;
}
