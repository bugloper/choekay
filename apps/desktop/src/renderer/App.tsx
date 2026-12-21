import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { emptyDocument, PAGE_SIZES, type ChoekayDocument, type FontRef } from "@choekay/format";
import { count, type NormalizationChange } from "@choekay/text";
import { blockCss, fontFaceCss, fontRules, mmToPx, pageGeometry, renderDocumentHtml, type FontSource, type PaginationResult } from "@choekay/render";
import type { BundledFont, PdfOutcome, UpdateState } from "../shared/api";
import { BlockAttributes, Colophon, Mantra, PageBreak, Verse, VerseLine } from "./editor/extensions";
import { TibetanJustify } from "./editor/justify-plugin";
import { applyLayout, LayoutRunner, Pagination } from "./editor/pagination";
import { fromChoekay, toChoekay } from "./editor/convert";
import { checkDocument } from "./editor/checks";
import { Lab } from "./ui/Lab";
import { PechaStudio } from "./ui/PechaStudio";
import { PreviewModal } from "./ui/PreviewModal";

const api = window.choekay;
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
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("");
  const [normalized, setNormalized] = useState<NormalizationChange[]>([]);
  const [preview, setPreview] = useState<PdfOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [recoverable, setRecoverable] = useState<{ id: string; title: string; modified: string }[]>([]);
  const docRef = useRef(doc);
  docRef.current = doc;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    api.fonts().then(setFonts);
    api.recoverable().then(setRecoverable);
  }, []);

  // Files opened from the command line or the OS (double-click).
  useEffect(() => {
    api.onOpenPath(async (p) => {
      try {
        const r = await api.openPath(p);
        loadRef.current(r.document, r.path);
        setRecoverable([]);
      } catch (e) {
        setStatus(`Could not open ${p}: ${e instanceof Error ? e.message : e}`);
      }
    });
  }, []);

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
      Pagination,
    ],
    content: fromChoekay(doc),
    editorProps: { attributes: { spellcheck: "false", class: "doc-body" } },
    onUpdate: () => setDirty(true),
  });

  const loadRef = useRef<(d: ChoekayDocument, p: string | null) => void>(() => {});
  /** Current editor content as a Choekay document (normalized, with a report). */
  const snapshot = useCallback((): ChoekayDocument => {
    if (!editor) return docRef.current;
    const { doc: d, changes } = toChoekay(editor.getJSON(), docRef.current);
    if (changes.length) setNormalized((prev) => [...prev, ...changes].slice(-50));
    return d;
  }, [editor]);

  const load = useCallback((d: ChoekayDocument, p: string | null) => {
    setDoc(d);
    setPath(p);
    setDirty(false);
    setNormalized([]);
    // Loading is not an edit: keep it out of the undo history, or undo would empty the document.
    editor?.chain().setMeta("addToHistory", false).setContent(fromChoekay(d), { emitUpdate: false }).run();
  }, [editor]);
  loadRef.current = load;

  // Autosave: crash recovery copy in the app's data folder, separate from the user's file.
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => {
      api.autosave(snapshot()).then(() => setStatus(`Autosaved ${new Date().toLocaleTimeString()}`), (e) => setStatus(`Autosave failed: ${e}`));
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [dirty, snapshot, editor?.state.doc]);

  const resolveFont = useCallback((ref: FontRef) => fontSources(fonts, ref), [fonts]);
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
        if (r) load(r.document, r.path);
      } catch (e) {
        setStatus(`Could not open: ${e instanceof Error ? e.message : e}`);
      }
    },
    save: async (as = false) => {
      const d = snapshot();
      const p = await api.save(d, as ? null : path);
      if (p) {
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
        setPreview(await api.previewPdf(printHtml(snapshot())));
      } finally {
        setBusy(false);
      }
    },
    previewHtml: async (html: string) => {
      setBusy(true);
      try {
        setPreview(await api.previewPdf(html));
      } finally {
        setBusy(false);
      }
    },
    exportHtml: async (html: string, name: string) => {
      setBusy(true);
      try {
        const r = await api.exportPdf(html, name);
        if (r) setStatus(r.ok ? `PDF exported: ${r.path}` : `PDF exported with problems — open Print Preview for details: ${r.path}`);
      } finally {
        setBusy(false);
      }
    },
    exportPdf: async () => {
      setBusy(true);
      try {
        const d = snapshot();
        const r = await api.exportPdf(printHtml(d), d.metadata.title);
        if (r) setStatus(r.ok ? `PDF exported: ${r.path}` : `PDF exported with font problems — open Print Preview for details: ${r.path}`);
      } finally {
        setBusy(false);
      }
    },
  }), [load, snapshot, path, printHtml]);

  useEffect(() => {
    api.onMenu((a) => {
      const act = actionsRef.current;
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

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="brand-tib" lang="bo">ཆོས་སྐད།</span> Choekay</div>
        <input className="title-input" value={doc.metadata.title} aria-label="Document title"
          onChange={(e) => update((d) => ({ ...d, metadata: { ...d.metadata, title: e.target.value } }))} />
        <nav className="tabs" role="tablist">
          <button role="tab" aria-selected={mode === "write"} onClick={() => setMode("write")}>Write</button>
          <button role="tab" aria-selected={mode === "pecha"} onClick={() => setMode("pecha")} title="Traditional loose-leaf layout (choe poti)">Pecha</button>
          <button role="tab" aria-selected={mode === "lab"} onClick={() => setMode("lab")}>Typography Lab</button>
        </nav>
        <div className="actions">
          <button onClick={actions.open} title="Open (⌘O)">Open</button>
          <button onClick={() => actions.save()} title="Save (⌘S)">Save{dirty ? " •" : ""}</button>
          <button onClick={actions.preview} disabled={busy} title="Print preview (⌘P)">Preview</button>
          <button className="primary" onClick={actions.exportPdf} disabled={busy} title="Export PDF (⌘E)">Export PDF</button>
        </div>
      </header>

      <UpdateBanner saveFirst={async () => !dirtyRef.current || await actionsRef.current.save()} />

      {recoverable.length > 0 && mode === "write" && (
        <div className="banner">
          Unsaved work from an earlier session:
          {recoverable.slice(0, 3).map((r) => (
            <button key={r.id} onClick={async () => { const d = await api.recover(r.id); if (d) load(d, null); setRecoverable([]); }}>
              Recover “{r.title}” ({new Date(r.modified).toLocaleString()})
            </button>
          ))}
          <button className="ghost" onClick={() => setRecoverable([])}>Dismiss</button>
        </div>
      )}

      {mode === "lab" ? (
        <Lab fonts={fonts} />
      ) : mode === "pecha" ? (
        <PechaStudio doc={doc} editor={editor} snapshot={snapshot} resolveFont={resolveFont} busy={busy}
          setPecha={(pe) => update((d) => { if (pe) d.pecha = pe; else delete d.pecha; return d; })}
          onPreviewPdf={actions.previewHtml} onExportPdf={actions.exportHtml} onEditText={editText} />
      ) : (
        <>
          {editor && <Toolbar editor={editor} />}
          <main className="workspace">
            {editor && <Outline editor={editor} />}
            <div className="canvas">
              <Sheet doc={doc} layout={layout}><EditorContent editor={editor} /></Sheet>
            </div>
            <aside className="panel">
              <DocumentPanel doc={doc} fonts={fonts} update={update} />
              {editor && <ChecksPanel editor={editor} />}
            </aside>
          </main>
        </>
      )}

      <footer className="statusbar">
        <span>{path ?? "Not saved yet"}{dirty ? " — edited" : ""}</span>
        {editor && mode === "write" && <Counts editor={editor} />}
        {normalized.length > 0 && (
          <span title={normalized.map((c) => `${c.beforeHex} → ${c.afterHex}`).join("\n")}>
            {normalized.length} sequence(s) stored in canonical Unicode form (same text, canonical code-point order)
          </span>
        )}
        <span className="status-msg">{busy ? "Rendering…" : status}</span>
      </footer>

      {preview && <PreviewModal outcome={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

function Sheet({ doc, layout, children }: { doc: ChoekayDocument; layout: PaginationResult | null; children: React.ReactNode }) {
  const g = pageGeometry(doc);
  const m = g.margins;
  // The last page is padded to full height; earlier pages end at their page gaps.
  const lastFill = layout ? Math.max(0, layout.contentHeightPx - (layout.usedPx[layout.usedPx.length - 1] ?? 0)) : 0;
  return (
    <div className="sheet" lang={doc.metadata.language}
      style={{
        width: `${g.widthMm}mm`, minHeight: `${g.heightMm}mm`,
        padding: `${m.top}mm ${m.right}mm calc(${m.bottom}mm + ${lastFill}px) ${m.left}mm`,
        fontSize: `${doc.styles.sizePt}pt`, lineHeight: doc.styles.lineHeight,
        ["--ml" as string]: `${m.left}mm`, ["--mr" as string]: `${m.right}mm`,
      }}>
      {children}
      {layout && <div className="page-count">{layout.pages} page{layout.pages === 1 ? "" : "s"}</div>}
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 1 }) ? "h1" : e.isActive("heading", { level: 2 }) ? "h2" : e.isActive("heading", { level: 3 }) ? "h3"
        : e.isActive("verse") ? "verse" : e.isActive("mantra") ? "mantra" : e.isActive("colophon") ? "colophon" : "paragraph",
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"),
      align: (["left", "center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      lang: (e.state.selection.$from.node(1)?.attrs.lang as string | null) ?? "",
      canUndo: e.can().undo(), canRedo: e.can().redo(),
    }),
  });
  /**
   * Change the style of the top-level block at the cursor. Verse needs its
   * own handling because its text lives in verse lines: lines become separate
   * blocks when leaving verse, and blocks become lines when entering it.
   */
  const setBlock = (v: string) => {
    editor.chain().focus().command(({ tr, state }) => {
      const { $from } = state.selection;
      const node = $from.node(1);
      const pos = $from.before(1);
      if (!node) return false;
      const S = state.schema.nodes;
      const contents = node.type.name === "verse" ? Array.from({ length: node.childCount }, (_, i) => node.child(i).content) : [node.content];
      const attrs = { lang: node.attrs.lang ?? null };
      let replacement;
      if (v === "verse") replacement = [S.verse!.create(attrs, contents.map((c) => S.verseLine!.create(null, c)))];
      else if (v.startsWith("h")) replacement = contents.map((c) => S.heading!.create({ ...attrs, level: Number(v[1]) }, c));
      else replacement = contents.map((c) => S[v]!.create(attrs, c));
      tr.replaceWith(pos, pos + node.nodeSize, replacement);
      return true;
    }).run();
  };
  const setLang = (tag: string) => {
    const { $from } = editor.state.selection;
    const pos = $from.before(1);
    editor.chain().focus().command(({ tr }) => { tr.setNodeAttribute(pos, "lang", tag || null); return true; }).run();
  };
  return (
    <div className="toolbar" role="toolbar">
      <select value={s.block} onChange={(e) => setBlock(e.target.value)} aria-label="Block style">
        <option value="paragraph">Paragraph</option>
        <option value="h1">Title</option>
        <option value="h2">Chapter heading</option>
        <option value="h3">Section heading</option>
        <option value="verse">Verse</option>
        <option value="mantra">Mantra</option>
        <option value="colophon">Colophon</option>
      </select>
      <span className="sep" />
      <button aria-pressed={s.bold} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold (⌘B)"><b>B</b></button>
      <button aria-pressed={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic (⌘I)"><i>I</i></button>
      <button aria-pressed={s.underline} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Underline (⌘U)"><u>U</u></button>
      <button aria-pressed={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strikethrough"><s>S</s></button>
      <span className="sep" />
      {(["left", "center", "right", "justify"] as const).map((a) => (
        <button key={a} aria-pressed={s.align === a} onClick={() => editor.chain().focus().setTextAlign(a).run()} title={`Align ${a}`}>
          {{ left: "⇤", center: "↔", right: "⇥", justify: "☰" }[a]}
        </button>
      ))}
      <span className="sep" />
      <select value={s.lang} onChange={(e) => setLang(e.target.value)} aria-label="Language of this block" title="Language of this block">
        <option value="">Document language</option>
        {LANGUAGES.map((l) => <option key={l.tag} value={l.tag}>{l.label}</option>)}
      </select>
      <span className="sep" />
      <button onClick={() => editor.chain().focus().insertPageBreak().run()} title="Page break (⌘↵)">Page break</button>
      <span className="sep" />
      <button disabled={!s.canUndo} onClick={() => editor.chain().focus().undo().run()} title="Undo (⌘Z)">↶</button>
      <button disabled={!s.canRedo} onClick={() => editor.chain().focus().redo().run()} title="Redo (⇧⌘Z)">↷</button>
    </div>
  );
}

function Outline({ editor }: { editor: Editor }) {
  const items = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const out: { pos: number; level: number; text: string }[] = [];
      e.state.doc.forEach((n, pos) => {
        if (n.type.name === "heading") out.push({ pos, level: n.attrs.level as number, text: n.textContent });
      });
      return out;
    },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  return (
    <nav className="outline" aria-label="Document outline">
      <h3>Outline</h3>
      {items.length === 0 && <p className="muted">Headings appear here.</p>}
      {items.map((h) => (
        <button key={h.pos} className={`lvl${h.level}`} onClick={() => {
          editor.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run();
        }}>{h.text || "(empty heading)"}</button>
      ))}
    </nav>
  );
}

function DocumentPanel({ doc, fonts, update }: { doc: ChoekayDocument; fonts: BundledFont[]; update: (f: (d: ChoekayDocument) => ChoekayDocument) => void }) {
  const tib = fonts.filter((f) => f.scripts.includes("Tibt"));
  const lat = fonts.filter((f) => f.scripts.includes("Latn"));
  const { page, styles } = doc;
  const setFont = (script: string, id: string) => update((d) => {
    const f = fonts.find((x) => x.id === id)!;
    d.styles.fonts[script] = { family: f.family, id: f.id };
    return d;
  });
  return (
    <section>
      <h3>Document</h3>
      <label>Language
        <select value={doc.metadata.language} onChange={(e) => update((d) => ({ ...d, metadata: { ...d.metadata, language: e.target.value } }))}>
          {LANGUAGES.map((l) => <option key={l.tag} value={l.tag}>{l.label}</option>)}
        </select>
      </label>
      <label>Dzongkha / Tibetan font
        <select value={styles.fonts.Tibt?.id ?? ""} onChange={(e) => setFont("Tibt", e.target.value)}>
          {tib.map((f) => <option key={f.id} value={f.id}>{f.family}</option>)}
        </select>
      </label>
      <label>Latin / IAST font
        <select value={styles.fonts.Latn?.id ?? ""} onChange={(e) => setFont("Latn", e.target.value)}>
          {lat.map((f) => <option key={f.id} value={f.id}>{f.family}</option>)}
        </select>
      </label>
      <div className="row2">
        <label>Size (pt)<input type="number" min={6} max={72} step={0.5} value={styles.sizePt}
          onChange={(e) => update((d) => { d.styles.sizePt = Number(e.target.value) || d.styles.sizePt; return d; })} /></label>
        <label>Line height<input type="number" min={1} max={4} step={0.05} value={styles.lineHeight}
          onChange={(e) => update((d) => { d.styles.lineHeight = Number(e.target.value) || d.styles.lineHeight; return d; })} /></label>
      </div>
      <h3>Page</h3>
      <div className="row2">
        <label>Size
          <select value={page.size.name} onChange={(e) => update((d) => { d.page.size = PAGE_SIZES[e.target.value]!; return d; })}>
            {Object.keys(PAGE_SIZES).map((k) => <option key={k}>{k}</option>)}
          </select>
        </label>
        <label>Orientation
          <select value={page.orientation} onChange={(e) => update((d) => { d.page.orientation = e.target.value as "portrait" | "landscape"; return d; })}>
            <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
          </select>
        </label>
      </div>
      <div className="row4">
        {(["top", "right", "bottom", "left"] as const).map((side) => (
          <label key={side}>{side} mm<input type="number" min={0} max={80} value={page.marginsMm[side]}
            onChange={(e) => update((d) => { d.page.marginsMm[side] = Number(e.target.value); return d; })} /></label>
        ))}
      </div>
      <label>Page numbers
        <select value={page.numbering.style} onChange={(e) => update((d) => { d.page.numbering.style = e.target.value as "none" | "arabic" | "tibetan"; return d; })}>
          <option value="tibetan">Tibetan digits ༡ ༢ ༣</option>
          <option value="arabic">Arabic digits 1 2 3</option>
          <option value="none">None</option>
        </select>
      </label>
    </section>
  );
}

function ChecksPanel({ editor }: { editor: Editor }) {
  const findings = useEditorState({
    editor,
    selector: ({ editor: e }) => checkDocument(e.state.doc),
    equalityFn: (a, b) => !!b && a.length === b.length && a.every((f, i) => f.from === b[i]!.from && f.code === b[i]!.code),
  });
  return (
    <section>
      <h3>Text check {findings.length > 0 && <span className="badge">{findings.length}</span>}</h3>
      <p className="muted small">Finds sequences fonts cannot render correctly. Nothing is changed automatically.</p>
      {findings.length === 0 && <p className="muted">No problems found.</p>}
      <ul className="findings">
        {findings.slice(0, 100).map((f, i) => (
          <li key={i} className={f.severity}>
            <button onClick={() => editor.chain().focus().setTextSelection({ from: f.from, to: f.to }).scrollIntoView().run()}>
              <span className="glyph" lang="bo">{f.text.trim() ? f.text : "␣"}</span>
              <span className="hex">{f.hex}</span>
              <span className="msg">{f.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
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
  const dismiss = <button className="ghost" onClick={() => setHidden(true)}>Later</button>;
  return (
    <div className="banner update-banner" role="status">
      {u.kind === "checking" && <>Checking for updates…</>}
      {u.kind === "latest" && <>Choekay {u.current} is the latest version. <button className="ghost" onClick={() => setHidden(true)}>OK</button></>}
      {u.kind === "available" && <>
        <strong>Choekay {u.version} is available</strong> (you have {u.current}).
        <button className="primary" onClick={() => api.downloadUpdate()}>{u.canInstall ? "Download update" : "Download from GitHub"}</button>
        {dismiss}
      </>}
      {u.kind === "downloading" && <>Downloading Choekay {u.version}… {u.percent}%</>}
      {u.kind === "ready" && <>
        <strong>Choekay {u.version} is ready to install.</strong> Choekay will close, update and open again.
        <button className="primary" onClick={async () => { if (await saveFirst()) api.installUpdate(); }}>Restart and update</button>
        <button className="ghost" onClick={() => setHidden(true)}>When I quit</button>
      </>}
      {u.kind === "error" && <>Update failed: {u.message} {dismiss}</>}
    </div>
  );
}
