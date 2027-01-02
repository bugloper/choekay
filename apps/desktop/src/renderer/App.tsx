import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { FlaskConical, Minus, PenLine, Plus, Redo2, RefreshCw, RotateCcw, Save, ScrollText, Undo2, X } from "lucide-react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { emptyDocument, importDocx, newId, PAGE_SIZES, type Block, type ChoekayDocument, type FontRef, type Version } from "@choekay/format";
import { count, type NormalizationChange } from "@choekay/text";
import { blockCss, fontFaceCss, fontRules, mmToPx, pageGeometry, renderDocumentHtml, renderPechaHtml, type FontSource, type PaginationResult } from "@choekay/render";
import type { Assets, BundledFont, PdfOutcome, UpdateState } from "../shared/api";
import { BlockAttributes, Colophon, Mantra, PageBreak, Verse, VerseLine } from "./editor/extensions";
import { TibetanJustify } from "./editor/justify-plugin";
import { applyLayout, LayoutRunner, Pagination } from "./editor/pagination";
import { fromChoekay, toChoekay } from "./editor/convert";
import { Lab } from "./ui/Lab";
import { PechaStudio } from "./ui/PechaStudio";
import { LayoutHistory } from "./ui/layout-history";
import { isHistoryTransaction, redoDepth, undoDepth } from "@tiptap/pm/history";
import { PreviewModal } from "./ui/PreviewModal";
import { store, stepZoom, stored, Tabs, tip, type Zoom } from "./ui/chrome";
import { Ribbon } from "./ui/Ribbon";
import { FindBar } from "./ui/FindBar";
import { CompareModal } from "./ui/Compare";
import { ImportDialog, type ImportPending } from "./ui/ImportDialog";
import { HistoryPanel, SpellingPanel, useSpelling } from "./ui/Proofing";
import { Find, findState, step } from "./editor/find";
import { addToDictionary, Spelling, spellKey } from "./editor/spell";
import { Ruler } from "./ui/Ruler";
import { ChecksPanel, FormatPanel, Outline, PagePanel, PagesList, useFindings } from "./ui/WritePanels";

const api = window.choekay;
const MAX_VERSIONS = 50;

/** History with d added as the newest version (unless it equals the newest). */
function withVersion(h: Version[], d: ChoekayDocument): Version[] {
  const key = (x: ChoekayDocument) => JSON.stringify({ ...x, metadata: { ...x.metadata, modified: "" } });
  const last = h[h.length - 1];
  if (last && key(last.document) === key(d)) return h;
  return [...h, { id: newId(), savedAt: new Date().toISOString(), document: d }].slice(-MAX_VERSIONS);
}
const mac = api.platform === "darwin";
const AUTOSAVE_MS = 4000;

export const LANGUAGES: { tag: string; label: string }[] = [
  { tag: "dz", label: "Dzongkha" },
  { tag: "bo", label: "Tibetan" },
  { tag: "sa-Tibt", label: "Sanskrit (Tibetan script)" },
  { tag: "sa-Latn", label: "Sanskrit (IAST)" },
  { tag: "bo-Latn-x-wylie", label: "Wylie" },
  { tag: "en", label: "English" },
];

export function useStyleSheet(css: string) {
  useEffect(() => {
    const el = document.createElement("style");
    el.textContent = css;
    document.head.appendChild(el);
    return () => el.remove();
  }, [css]);
}

export function fontSources(fonts: BundledFont[], ref: FontRef | undefined): FontSource[] {
  const f = fonts.find((x) => x.id === ref?.id) ?? fonts.find((x) => x.family === ref?.family);
  return f ? f.faces.map((face) => ({ family: f.family, url: face.url, weight: face.weight, style: face.style })) : [];
}

export function App() {
  const [fonts, setFonts] = useState<BundledFont[]>([]);
  const [mode, setMode] = useState<"write" | "pecha" | "lab">("write");
  const [doc, setDoc] = useState<ChoekayDocument>(() => emptyDocument("Untitled", "dz"));
  const [path, setPath] = useState<string | null>(null);
  const [assets, setAssets] = useState<Assets>({});
  const [history, setHistory] = useState<Version[]>([]);
  const historyRef = useRef(history);
  historyRef.current = history;
  const [spellOn, setSpellOn] = useState(() => stored("spelling", true));
  const spellOnRef = useRef(spellOn);
  spellOnRef.current = spellOn;
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("");
  const [normalized, setNormalized] = useState<NormalizationChange[]>([]);
  const [preview, setPreview] = useState<PdfOutcome | null>(null);
  const [importPending, setImportPending] = useState<ImportPending | null>(null);
  const [compare, setCompare] = useState<{ other: ChoekayDocument; label: string; merge: boolean; base?: ChoekayDocument } | null>(null);
  const [find, setFind] = useState<"find" | "replace" | null>(null);
  const [spellMenu, setSpellMenu] = useState<{ x: number; y: number; syllable: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [recoverable, setRecoverable] = useState<{ id: string; title: string; modified: string }[]>([]);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const docRef = useRef(doc);
  docRef.current = doc;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // A file dropped outside a drop target must not replace the app with the file (Electron's default).
  useEffect(() => {
    const stop = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => { window.removeEventListener("dragover", stop); window.removeEventListener("drop", stop); };
  }, []);

  useEffect(() => {
    api.fonts().then(setFonts);
    api.recoverable().then(setRecoverable);
  }, []);

  // Files opened from the command line or the OS (double-click).
  useEffect(() => {
    api.onOpenPath(async (p) => {
      try {
        const r = await api.openPath(p);
        loadRef.current(r.document, r.path, r.assets, r.history);
        setRecoverable([]);
      } catch (e) {
        setStatus(`Could not open ${p}: ${e instanceof Error ? e.message : e}`);
      }
    });
  }, []);

  const layoutHistory = useMemo(() => new LayoutHistory(), []);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        bulletList: false, orderedList: false, listItem: false, listKeymap: false,
        blockquote: false, code: false, codeBlock: false, horizontalRule: false, link: false,
        heading: { levels: [1, 2, 3] },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      BlockAttributes, Verse, VerseLine, Mantra, Colophon, PageBreak,
      TibetanJustify.configure({ getDocLang: () => docRef.current.metadata.language }),
      Pagination, Find,
      Spelling.configure({ getDocLang: () => docRef.current.metadata.language, enabled: () => spellOnRef.current }),
    ],
    content: fromChoekay(doc),
    editorProps: { attributes: { spellcheck: "false", class: "doc-body" } },
    onUpdate: () => setDirty(true),
  });

  const loadRef = useRef<(d: ChoekayDocument, p: string | null, a?: Assets, h?: Version[]) => void>(() => {});
  /** Current editor content as a Choekay document (normalized, with a report). */
  const snapshot = useCallback((): ChoekayDocument => {
    if (!editor) return docRef.current;
    const { doc: d, changes } = toChoekay(editor.getJSON(), docRef.current);
    if (changes.length) setNormalized((prev) => [...prev, ...changes].slice(-50));
    return d;
  }, [editor]);

  // New text makes undone layout changes impossible to redo (a new branch of history).
  useEffect(() => {
    if (!editor) return;
    const onTr = ({ transaction: tr }: { transaction: import("@tiptap/pm/state").Transaction }) => {
      if (tr.docChanged && !isHistoryTransaction(tr) && tr.getMeta("addToHistory") !== false) layoutHistory.textEdited();
    };
    editor.on("transaction", onTr);
    return () => { editor.off("transaction", onTr); };
  }, [editor, layoutHistory]);

  const load = useCallback((d: ChoekayDocument, p: string | null, a: Assets = {}, h: Version[] = []) => {
    layoutHistory.clear();
    setDoc(d);
    setAssets(a);
    setHistory(h);
    setPath(p);
    setDirty(false);
    setNormalized([]);
    // Loading is not an edit: keep it out of the undo history, or undo would empty the document.
    editor?.chain().setMeta("addToHistory", false).setContent(fromChoekay(d), { emitUpdate: false }).run();
    // A newly opened document starts at its first page, not at the previous document's scroll position.
    canvasRef.current?.scrollTo(0, 0);
  }, [editor]);
  loadRef.current = load;

  // Autosave: crash recovery copy in the app's data folder, separate from the user's file.
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => {
      api.autosave(snapshot(), assetsRef.current, historyRef.current).then(() => setStatus(`Autosaved ${new Date().toLocaleTimeString()}`), (e) => setStatus(`Autosave failed: ${e}`));
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [dirty, snapshot, editor?.state.doc]);

  const resolveFont = useCallback((ref: FontRef) => fontSources(fonts, ref), [fonts]);
  // Images as data: URLs, so the preview frame and the print file need no file access.
  const images = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [p, bytes] of Object.entries(assets)) {
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const ext = p.split(".").pop();
      out[p] = `data:${ext === "svg" ? "image/svg+xml" : ext === "png" ? "image/png" : "image/jpeg"};base64,${btoa(bin)}`;
    }
    return out;
  }, [assets]);
  /** Choose an image and add it to the document's assets; returns its package path. */
  /** Store image bytes in the document's assets; returns the package path. */
  const storeImage = useCallback(async (ext: string, bytes: Uint8Array) => {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
    const name = `assets/${Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("")}.${ext}`;
    setAssets((a) => ({ ...a, [name]: bytes }));
    return name;
  }, []);
  const addImage = useCallback(async () => {
    const r = await api.pickImage();
    return r ? storeImage(r.ext, r.bytes) : null;
  }, [storeImage]);
  const printHtml = useCallback((d: ChoekayDocument) => renderDocumentHtml(d, { resolveFont }), [resolveFont]);

  // Pagination: lay out the print HTML in a hidden frame after edits settle.
  const [layout, setLayout] = useState<PaginationResult | null>(null);
  const runner = useMemo(() => new LayoutRunner(), []);
  useEffect(() => () => runner.destroy(), [runner]);
  const editorDoc = editor?.state.doc;
  useEffect(() => {
    if (!editor || fonts.length === 0) return;
    const t = setTimeout(() => {
      const d = toChoekay(editor.getJSON(), docRef.current).doc;
      const html = renderDocumentHtml(d, { resolveFont, scripts: false });
      runner.request(html, mmToPx(pageGeometry(d).contentHeightMm), (r) => {
        setLayout(r);
        applyLayout(editor.view, r, { marginsMm: d.page.marginsMm, numbering: d.page.numbering.style, start: d.page.numbering.start });
      });
    }, 500);
    return () => clearTimeout(t);
  }, [editor, editorDoc, doc.styles, doc.page, doc.metadata.language, fonts, resolveFont, runner]);

  const actions = useMemo(() => ({
    new: () => load(emptyDocument("Untitled", "dz"), null),
    open: async () => {
      try {
        const r = await api.open();
        if (r) load(r.document, r.path, r.assets, r.history);
      } catch (e) {
        setStatus(`Could not open: ${e instanceof Error ? e.message : e}`);
      }
    },
    save: async (as = false) => {
      const d = snapshot();
      const h = withVersion(historyRef.current, d);
      const p = await api.save(d, assetsRef.current, h, as ? null : path);
      if (p) {
        setHistory(h);
        setDoc(d);
        setPath(p);
        setDirty(false);
        setStatus(`Saved ${p}`);
      }
      return p !== null;
    },
    preview: async () => {
      setBusy(true);
      try {
        const d = snapshot();
        setPreview(await api.previewPdf(modeRef.current === "pecha" && d.pecha ? renderPechaHtml(d, d.pecha, { resolveFont, scripts: true, images }) : printHtml(d)));
      } finally {
        setBusy(false);
      }
    },
    exportPdf: async () => {
      setBusy(true);
      try {
        const d = snapshot();
        const pecha = modeRef.current === "pecha" && d.pecha;
        const r = await api.exportPdf(pecha ? renderPechaHtml(d, d.pecha!, { resolveFont, scripts: true, images }) : printHtml(d), pecha ? `${d.metadata.title} pecha` : d.metadata.title);
        if (r) setStatus(r.ok ? `PDF exported: ${r.path}` : `PDF exported with font problems — open Print Preview for details: ${r.path}`);
      } finally {
        setBusy(false);
      }
    },
    importFile: async () => {
      const r = await api.pickImport();
      if (!r) return;
      if (dirtyRef.current && !confirm("Importing opens the file as a new document. The open document has unsaved changes. Continue?")) return;
      if (r.ext === "txt") {
        setImportPending({ kind: "text", name: r.name, text: new TextDecoder().decode(r.bytes) });
        return;
      }
      try {
        const res = importDocx(r.bytes, r.name, docRef.current.metadata.language);
        if (!res.document) {
          setImportPending({ kind: "legacy", name: r.name, fonts: res.legacyFonts });
          return;
        }
        load(res.document, null);
        setDirty(true);
        setStatus(`Imported ${r.name}.docx${res.notImported.length ? ` · not imported: ${res.notImported.join(", ")}` : ""}${res.normalized ? ` · ${res.normalized} text run(s) stored in canonical Unicode order (same text)` : ""}`);
      } catch (e) {
        setStatus(`Could not import ${r.name}: ${e instanceof Error ? e.message : e}`);
      }
    },
    compareCopy: async () => {
      try {
        const r = await api.openCopy();
        if (r) setCompare({ other: r.document, label: `“${r.path.split(/[\\/]/).pop()}”`, merge: true });
      } catch (e) {
        setStatus(`Could not open the copy: ${e instanceof Error ? e.message : e}`);
      }
    },
  }), [load, snapshot, path, printHtml, resolveFont, images]);

  useEffect(() => {
    api.onMenu((a) => {
      const act = actionsRef.current;
      if (a === "import") act.importFile();
      if (a === "compareCopy") act.compareCopy();
      if (a === "new") act.new();
      if (a === "open") act.open();
      if (a === "save") act.save();
      if (a === "saveAs") act.save(true);
      if (a === "preview") act.preview();
      if (a === "exportPdf") act.exportPdf();
    });
  }, []);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  // Editor fonts: same per-script families and rules as print.
  const editorCss = useMemo(() => {
    const faces: Record<string, FontSource[]> = {};
    for (const [script, ref] of Object.entries(doc.styles.fonts)) if (ref) faces[script] = fontSources(fonts, ref);
    return fontFaceCss("Doc", faces) + "\n" + fontRules("Doc", Object.keys(faces), ".sheet .ProseMirror", doc.metadata.language) + "\n" + blockCss(".sheet .ProseMirror", doc);
  }, [fonts, doc]);
  useStyleSheet(editorCss);

  const editText = useCallback(() => {
    setMode("write");
    setTimeout(() => editor?.commands.focus("end"), 0);
  }, [editor]);

  const update = (f: (d: ChoekayDocument) => ChoekayDocument) => {
    setDoc((d) => f(structuredClone(d)));
    setDirty(true);
  };
  const applyPecha = (pe: ChoekayDocument["pecha"]) => update((d) => { if (pe) d.pecha = pe; else delete d.pecha; return d; });
  /** A pecha layout change, undoable in Pecha view (see layout-history.ts). */
  const setPecha = (pe: ChoekayDocument["pecha"]) => {
    layoutHistory.record(docRef.current.pecha, pe, editor ? undoDepth(editor.state) : 0);
    applyPecha(pe);
  };
  /** Undo or redo in Pecha view: the latest change, whether to the layout or the text. */
  const pechaUndo = (undo: boolean): "layout" | "text" | null => {
    if (!editor) return null;
    const step = undo ? layoutHistory.undo(undoDepth(editor.state)) : layoutHistory.redo(undoDepth(editor.state));
    if (step) {
      applyPecha(step.layout);
      return "layout";
    }
    if (!(undo ? undoDepth(editor.state) : redoDepth(editor.state))) return null;
    if (undo) editor.commands.undo();
    else editor.commands.redo();
    return "text";
  };

  // Workspace: panels, zoom, guides (remembered between sessions).
  const [leftOpen, setLeftOpen] = useState(() => stored("leftOpen", window.innerWidth >= 1280));
  const [rightOpen, setRightOpen] = useState(() => stored("rightOpen", window.innerWidth >= 1100));
  const [leftTab, setLeftTab] = useState<"outline" | "pages">(() => stored("leftTab", "outline"));
  const [rightTab, setRightTab] = useState<"format" | "page" | "check" | "history">(() => stored("rightTab", "format"));
  const [guides, setGuides] = useState(() => stored("guides", true));
  const [ruler, setRuler] = useState(() => stored("ruler", true));
  const [ribbonCollapsed, setRibbonCollapsed] = useState(() => stored("ribbonCollapsed", false));
  const [writeZoom, setWriteZoom] = useState<Zoom>(() => stored("writeZoom", 1));
  const [pechaZoom, setPechaZoom] = useState<Zoom>(() => stored("pechaZoom", "fit"));
  const [pechaEffective, setPechaEffective] = useState(1);
  const [pechaStats, setPechaStats] = useState("");
  useEffect(() => store("leftOpen", leftOpen), [leftOpen]);
  useEffect(() => store("rightOpen", rightOpen), [rightOpen]);
  useEffect(() => store("leftTab", leftTab), [leftTab]);
  useEffect(() => store("rightTab", rightTab), [rightTab]);
  useEffect(() => store("guides", guides), [guides]);
  useEffect(() => store("ruler", ruler), [ruler]);
  useEffect(() => {
    store("spelling", spellOn);
    if (editor) editor.view.dispatch(editor.state.tr.setMeta(spellKey, true));
  }, [spellOn, editor]);
  useEffect(() => store("ribbonCollapsed", ribbonCollapsed), [ribbonCollapsed]);
  useEffect(() => store("writeZoom", writeZoom), [writeZoom]);
  useEffect(() => store("pechaZoom", pechaZoom), [pechaZoom]);

  const canvasRef = useRef<HTMLDivElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(0);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCanvasWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode]);
  const sheetPx = mmToPx(pageGeometry(doc).widthMm);
  const fitZoom = canvasWidth ? Math.max(0.25, Math.min(3, (canvasWidth - 80) / sheetPx)) : 1;
  const zoom = writeZoom === "fit" ? Math.round(fitZoom * 100) / 100 : writeZoom;

  // The page in the middle of the view, for the status bar and the pages list.
  const [currentPage, setCurrentPage] = useState(1);
  const findPage = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const mid = el.getBoundingClientRect().top + el.clientHeight * 0.4;
    let n = 1;
    for (const g of Array.from(el.querySelectorAll(".page-gap .pg-desk"))) if (g.getBoundingClientRect().top < mid) n++;
    setCurrentPage(n);
  }, []);
  useEffect(findPage, [layout, zoom, findPage]);

  const zoomBy = (how: "in" | "out" | "reset" | "fit") => {
    const [z, set, eff] = modeRef.current === "pecha" ? [pechaZoomRef.current, setPechaZoom, pechaEffectiveRef.current] : [writeZoomRef.current, setWriteZoom, zoomRef.current];
    void z;
    if (how === "fit") set("fit");
    else if (how === "reset") set(1);
    else set(stepZoom(eff, how === "in" ? 1 : -1));
  };
  const writeZoomRef = useRef(writeZoom);
  writeZoomRef.current = writeZoom;
  const pechaZoomRef = useRef(pechaZoom);
  pechaZoomRef.current = pechaZoom;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const pechaEffectiveRef = useRef(pechaEffective);
  pechaEffectiveRef.current = pechaEffective;
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const panelsRef = useRef({ leftOpen, rightOpen });
  panelsRef.current = { leftOpen, rightOpen };

  useEffect(() => {
    api.onMenu((a) => {
      if (a.startsWith("mode:")) setMode(a.slice(5) as typeof mode);
      if (a === "zoomIn") zoomBy("in");
      if (a === "zoomOut") zoomBy("out");
      if (a === "zoomReset") zoomBy("reset");
      if (a === "zoomFit") zoomBy("fit");
      if (a === "guides") setGuides((g) => !g);
      if (a === "find" || a === "replace") { setMode("write"); setFind(a); }
      if ((a === "findNext" || a === "findPrev") && editorRef.current) {
        if (findState(editorRef.current.state).query) step(editorRef.current.view, a === "findNext" ? 1 : -1);
        else setFind("find");
      }
      if (a === "history") { setMode("write"); setRightOpen(true); setRightTab("history"); }
      if (a === "panels") {
        const anyOpen = panelsRef.current.leftOpen || panelsRef.current.rightOpen;
        setLeftOpen(!anyOpen);
        setRightOpen(!anyOpen);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const findings = editor ? <FindingsBadge editor={editor} /> : null;
  const saveState = !path ? "Not saved yet" : dirty ? "Unsaved changes" : "Saved";
  const openPane = (t: "format" | "page" | "check" | "history") => { setRightOpen(true); setRightTab(t); };
  const zoomPct = Math.round((mode === "pecha" ? pechaEffective : zoom) * 100);
  const setZoomPct = (pct: number) => (mode === "pecha" ? setPechaZoom : setWriteZoom)(Math.max(0.25, Math.min(2, pct / 100)));
  const spelling = useSpelling(editor, doc.metadata.language, spellOn);
  /** Replace the editor's blocks as one undoable edit (merge, restore). */
  const replaceBody = (body: Block[]) => {
    if (!editor) return;
    editor.chain().focus().setContent(fromChoekay({ ...snapshot(), body })).run();
    setDirty(true);
  };
  const restoreVersion = (v: Version) => {
    const cur = snapshot();
    // Keep the state being replaced, so restoring can itself be undone from history.
    setHistory((h) => [...h, { id: newId(), savedAt: new Date().toISOString(), label: "Before restoring", document: cur }].slice(-MAX_VERSIONS));
    update(() => ({ ...v.document, id: cur.id, metadata: { ...v.document.metadata, modified: new Date().toISOString() } }));
    editor?.chain().focus().setContent(fromChoekay(v.document)).run();
    setStatus(`Restored the version from ${new Date(v.savedAt).toLocaleString()}`);
  };
  const langLabel = LANGUAGES.find((l) => l.tag === doc.metadata.language)?.label ?? doc.metadata.language;

  return (
    <div className={`app${mac ? " mac" : ""}`}>
      <header className="titlebar">
        <div className="qat" role="toolbar" aria-label="Quick access">
          <span className="app-mark" lang="bo" aria-hidden>ཆོས</span>
          <button type="button" className="qat-btn" title={tip("Save", "Mod+S")} aria-label="Save" onClick={() => actions.save()}><Save size={16} strokeWidth={1.75} /></button>
          {editor && <QuickUndo editor={editor} enabled={mode !== "lab"} onStep={mode === "pecha" ? (u) => { pechaUndo(u); } : undefined} />}
        </div>
        <div className="title-center">
          <input className="title-input" value={doc.metadata.title} aria-label="Document title" spellCheck={false}
            style={{ width: `${Math.max(6, Math.min(48, doc.metadata.title.length + 1))}ch` }}
            onChange={(e) => update((d) => ({ ...d, metadata: { ...d.metadata, title: e.target.value } }))} />
          <span className="title-app">— Choekay</span>
          <span className={`save-state${dirty ? " dirty" : ""}`} title={path ?? undefined}>{saveState}</span>
        </div>
        <div className="title-right" />
      </header>

      <Ribbon mode={mode} setMode={setMode} editor={editor} doc={doc} fonts={fonts} update={update} busy={busy} actions={actions}
        zoomBy={zoomBy} leftOpen={leftOpen} setLeftOpen={setLeftOpen} rightOpen={rightOpen} setRightOpen={setRightOpen} openPane={openPane}
        guides={guides} setGuides={setGuides} ruler={ruler} setRuler={setRuler}
        collapsed={ribbonCollapsed} setCollapsed={setRibbonCollapsed}
        onFind={(r) => setFind(r ? "replace" : "find")} spellOn={spellOn} setSpellOn={setSpellOn} spellCount={spelling.length} />

      <UpdateBanner saveFirst={async () => !dirtyRef.current || await actionsRef.current.save()} />

      {recoverable.length > 0 && mode === "write" && (
        <div className="notice" role="status">
          <RotateCcw size={15} strokeWidth={1.75} aria-hidden />
          <span>Unsaved work from an earlier session:</span>
          {recoverable.slice(0, 3).map((r) => (
            <button key={r.id} type="button" className="link" onClick={async () => { const d = await api.recover(r.id); if (d) load(d.document, null, d.assets, d.history); setRecoverable([]); }}>
              Recover “{r.title}” ({new Date(r.modified).toLocaleString()})
            </button>
          ))}
          <button type="button" className="notice-close" aria-label="Dismiss" title="Dismiss" onClick={() => setRecoverable([])}><X size={15} aria-hidden /></button>
        </div>
      )}

      {mode === "lab" ? (
        <Lab fonts={fonts} />
      ) : mode === "pecha" ? (
        <PechaStudio doc={doc} editor={editor} snapshot={snapshot} resolveFont={resolveFont} images={images} addImage={addImage} storeImage={storeImage}
          setPecha={setPecha} undoRedo={pechaUndo}
          settingsOpen={leftOpen} onCloseSettings={() => setLeftOpen(false)} zoom={pechaZoom} onEffectiveZoom={setPechaEffective} onStats={setPechaStats} />
      ) : (
        <main className={`workspace${leftOpen ? " left-open" : ""}${rightOpen ? " right-open" : ""}`}>
          {leftOpen && editor && (
            <aside className="side-panel left" aria-label="Navigation">
              <PaneHeader title="Navigation" onClose={() => setLeftOpen(false)} />
              <Tabs label="Navigation" value={leftTab} onChange={setLeftTab}
                items={[{ id: "outline", label: "Headings" }, { id: "pages", label: `Pages${layout ? ` · ${layout.pages}` : ""}` }]} />
              <div className="panel-body">
                {leftTab === "outline" ? <Outline editor={editor} /> : <PagesList editor={editor} layout={layout} doc={doc} current={currentPage} />}
              </div>
            </aside>
          )}
          {find && editor && <FindBar editor={editor} replace={find === "replace"} onReplaceToggle={(r) => setFind(r ? "replace" : "find")} onClose={() => setFind(null)} />}
          <div className="canvas" ref={canvasRef} onScroll={() => { requestAnimationFrame(findPage); setSpellMenu(null); }}
            onContextMenu={(e) => {
              const el = (e.target as HTMLElement).closest?.(".misspelt");
              if (!el) return;
              e.preventDefault();
              setSpellMenu({ x: e.clientX, y: e.clientY, syllable: el.textContent ?? "" });
            }}>
            <div className="canvas-inner">
              {ruler && (
                <div className="ruler-row">
                  <Ruler widthMm={pageGeometry(doc).widthMm} left={doc.page.marginsMm.left} right={doc.page.marginsMm.right} zoom={zoom}
                    onChange={(side, mm) => update((d) => { d.page.marginsMm[side] = mm; return d; })} />
                </div>
              )}
              <Sheet doc={doc} layout={layout} zoom={zoom} guides={guides}><EditorContent editor={editor} /></Sheet>
            </div>
          </div>
          {rightOpen && editor && (
            <aside className="side-panel right" aria-label="Properties">
              <PaneHeader title="Properties" onClose={() => setRightOpen(false)} />
              <Tabs label="Properties" value={rightTab} onChange={setRightTab}
                items={[{ id: "format", label: "Format" }, { id: "page", label: "Page" }, { id: "check", label: <>Check{findings}</> }, { id: "history", label: "History" }]} />
              <div className="panel-body">
                {rightTab === "format" && <FormatPanel doc={doc} fonts={fonts} update={update} />}
                {rightTab === "page" && <PagePanel doc={doc} update={update} guides={guides} setGuides={setGuides} />}
                {rightTab === "check" && <><SpellingPanel editor={editor} docLang={doc.metadata.language} enabled={spellOn} setEnabled={setSpellOn} /><ChecksPanel editor={editor} /></>}
                {rightTab === "history" && (
                  <HistoryPanel history={history} saved={!!path && !dirty}
                    onCompare={(v) => setCompare({ other: v.document, label: `the version from ${new Date(v.savedAt).toLocaleString()}`, merge: false, base: v.document })}
                    onLabel={(id, label) => { setHistory((h) => h.map((x) => (x.id === id ? { ...x, label: label || undefined } : x))); setDirty(true); }} />
                )}
              </div>
            </aside>
          )}
        </main>
      )}

      <footer className="statusbar">
        <div className="status-left">
          {mode === "write" && layout && <span>Page {Math.min(currentPage, layout.pages)} of {layout.pages}</span>}
          {editor && mode === "write" && <Counts editor={editor} />}
          {mode === "pecha" && pechaStats && <span>{pechaStats}</span>}
          {mode !== "lab" && <span>{langLabel}</span>}
          {normalized.length > 0 && (
            <span title={normalized.map((c) => `${c.beforeHex} → ${c.afterHex}`).join("\n")}>
              {normalized.length} sequence(s) stored in canonical Unicode order (same text)
            </span>
          )}
          <span className="status-msg" title={path ?? undefined}>{busy ? "Rendering…" : status}</span>
        </div>
        <div className="status-right">
          <div className="status-views" role="group" aria-label="Views">
            <button type="button" aria-pressed={mode === "write"} title={tip("Write", "Mod+1")} aria-label="Write" onClick={() => setMode("write")}><PenLine size={14} strokeWidth={1.75} /></button>
            <button type="button" aria-pressed={mode === "pecha"} title={tip("Pecha", "Mod+2")} aria-label="Pecha" onClick={() => setMode("pecha")}><ScrollText size={14} strokeWidth={1.75} /></button>
            <button type="button" aria-pressed={mode === "lab"} title={tip("Typography Lab", "Mod+3")} aria-label="Typography Lab" onClick={() => setMode("lab")}><FlaskConical size={14} strokeWidth={1.75} /></button>
          </div>
          {mode !== "lab" && (
            <div className="status-zoom">
              <button type="button" title={tip("Zoom out", "Mod+-")} aria-label="Zoom out" onClick={() => zoomBy("out")}><Minus size={13} strokeWidth={2} /></button>
              <input type="range" min={25} max={200} step={5} value={zoomPct} aria-label="Zoom" onChange={(e) => setZoomPct(Number(e.target.value))} />
              <button type="button" title={tip("Zoom in", "Mod+=")} aria-label="Zoom in" onClick={() => zoomBy("in")}><Plus size={13} strokeWidth={2} /></button>
              <button type="button" className="zoom-pct" title={tip("Fit to width", "Mod+9")} onClick={() => zoomBy("fit")}>{zoomPct}%</button>
            </div>
          )}
        </div>
      </footer>

      {spellMenu && (
        <div className="rb-menu spell-menu" role="menu" style={{ left: spellMenu.x, top: spellMenu.y }} onMouseLeave={() => setSpellMenu(null)}>
          <div className="spell-menu-head" lang="bo">{spellMenu.syllable}</div>
          <button type="button" role="menuitem" onClick={() => { addToDictionary(spellMenu.syllable); setSpellMenu(null); }}><span className="rb-check" /><span className="rb-menu-label">Add to dictionary</span></button>
          <button type="button" role="menuitem" onClick={() => { setRightOpen(true); setRightTab("check"); setSpellMenu(null); }}><span className="rb-check" /><span className="rb-menu-label">Show all unusual syllables</span></button>
        </div>
      )}
      {importPending && (
        <ImportDialog pending={importPending} onClose={() => setImportPending(null)}
          onImport={(d, note) => { setImportPending(null); load(d, null); setDirty(true); setStatus(`${note}: ${d.metadata.title}`); }} />
      )}
      {compare && (
        <CompareModal current={snapshot()} other={compare.other} otherLabel={compare.label} merge={compare.merge}
          onClose={() => setCompare(null)}
          onApply={(body) => {
            const c = compare;
            setCompare(null);
            if (body) { replaceBody(body); setStatus(`Applied changes from ${c.label}`); }
            else { const v = history.find((x) => x.document === c.base); if (v) restoreVersion(v); }
          }} />
      )}
      {preview && <PreviewModal outcome={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

function Sheet({ doc, layout, zoom, guides, children }: { doc: ChoekayDocument; layout: PaginationResult | null; zoom: number; guides: boolean; children: React.ReactNode }) {
  const g = pageGeometry(doc);
  const m = g.margins;
  // The last page is padded to full height; earlier pages end at their page gaps.
  const lastFill = layout ? Math.max(0, layout.contentHeightPx - (layout.usedPx[layout.usedPx.length - 1] ?? 0)) : 0;
  return (
    <div className={`sheet${guides ? " guides" : ""}`} lang={doc.metadata.language}
      style={{
        zoom,
        width: `${g.widthMm}mm`, minHeight: `${g.heightMm}mm`,
        padding: `${m.top}mm ${m.right}mm calc(${m.bottom}mm + ${lastFill}px) ${m.left}mm`,
        fontSize: `${doc.styles.sizePt}pt`, lineHeight: doc.styles.lineHeight,
        ["--ml" as string]: `${m.left}mm`, ["--mr" as string]: `${m.right}mm`,
        ["--sheet-mt" as string]: `${m.top}mm`, ["--sheet-mb" as string]: `${m.bottom}mm`,
      }}>
      {children}
    </div>
  );
}

function PaneHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="pane-header">
      <span>{title}</span>
      <button type="button" className="pane-close" aria-label={`Close ${title}`} title="Close" onClick={onClose}><X size={14} strokeWidth={2} /></button>
    </div>
  );
}

/** Undo and redo; in Pecha view, onStep also steps through layout changes (so the buttons stay enabled). */
function QuickUndo({ editor, enabled, onStep }: { editor: Editor; enabled: boolean; onStep?: (undo: boolean) => void }) {
  const s = useEditorState({ editor, selector: ({ editor: e }) => ({ undo: e.can().undo(), redo: e.can().redo() }) });
  return (
    <>
      <button type="button" className="qat-btn" title={tip("Undo", "Mod+Z")} aria-label="Undo" disabled={!enabled || (!onStep && !s.undo)}
        onClick={() => (onStep ? onStep(true) : editor.chain().focus().undo().run())}><Undo2 size={16} strokeWidth={1.75} /></button>
      <button type="button" className="qat-btn" title={tip("Redo", "Mod+Shift+Z")} aria-label="Redo" disabled={!enabled || (!onStep && !s.redo)}
        onClick={() => (onStep ? onStep(false) : editor.chain().focus().redo().run())}><Redo2 size={16} strokeWidth={1.75} /></button>
    </>
  );
}

function FindingsBadge({ editor }: { editor: Editor }) {
  const n = useFindings(editor).length;
  return n > 0 ? <span className="badge" aria-label={`${n} problems`}>{n}</span> : null;
}

function Counts({ editor }: { editor: Editor }) {
  const c = useEditorState({ editor, selector: ({ editor: e }) => count(e.state.doc.textBetween(0, e.state.doc.content.size, "\n")) });
  return <span>{c.syllables} syllables · {c.latinWords} words · {c.clusters} characters</span>;
}

/** "A new version is available" — shown after the startup check or Help ▸ Check for Updates. */
function UpdateBanner({ saveFirst }: { saveFirst: () => Promise<boolean> }) {
  const [u, setU] = useState<UpdateState | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    api.updateState().then(setU);
    api.onUpdate((s) => { setU(s); setHidden(false); });
  }, []);
  if (!u || hidden || u.kind === "idle") return null;
  const close = (label: string) => (
    <button type="button" className="notice-close" aria-label={label} title={label} onClick={() => setHidden(true)}><X size={15} aria-hidden /></button>
  );
  return (
    <div className={`notice${u.kind === "error" ? " error" : ""}`} role="status">
      <RefreshCw size={15} strokeWidth={1.75} aria-hidden className={u.kind === "checking" || u.kind === "downloading" ? "spin" : undefined} />
      {u.kind === "checking" && <span>Checking for updates…</span>}
      {u.kind === "latest" && <><span>Choekay {u.current} is the latest version.</span>{close("Close")}</>}
      {u.kind === "available" && <>
        <span><strong>Choekay {u.version} is available.</strong> You have {u.current}.</span>
        <button type="button" className="btn primary small" onClick={() => api.downloadUpdate()}>{u.canInstall ? "Download update" : "Download from GitHub"}</button>
        {close("Later")}
      </>}
      {u.kind === "downloading" && <>
        <span>Downloading Choekay {u.version}… {u.percent}%</span>
        <span className="progress" aria-hidden><span style={{ width: `${u.percent}%` }} /></span>
      </>}
      {u.kind === "ready" && <>
        <span><strong>Choekay {u.version} is ready to install.</strong> Choekay will close, update and open again.</span>
        <button type="button" className="btn primary small" onClick={async () => { if (await saveFirst()) api.installUpdate(); }}>Restart and update</button>
        <button type="button" className="btn small" onClick={() => setHidden(true)}>When I quit</button>
      </>}
      {u.kind === "error" && <><span>Update failed: {u.message}</span>{close("Close")}</>}
    </div>
  );
}
