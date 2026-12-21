import { useEffect, useRef, useState } from "react";
import { defaultPechaLayout, plainText, type ChoekayDocument, type FontRef, type PechaLayout } from "@choekay/format";
import { NUMBER_WORDS_VERIFIED } from "@choekay/text";
import { justifyTibetan, layoutPecha, pechaFlowHtml, pechaRuntimeConfig, renderPechaHtml, type FontSource, type PechaLayoutResult } from "@choekay/render";
import type { Editor } from "@tiptap/core";
import { applyFlowEdit, flowDiff, flowText, pechaSegments } from "../editor/pecha-edit";

const MM_PER_PT = 25.4 / 72;
/** Leaf sizes offered as starting points; nothing here claims a tradition's standard. */
const LEAF_PRESETS: { label: string; w: number; h: number }[] = [
  { label: "520 × 95 mm (long)", w: 520, h: 95 },
  { label: "420 × 100 mm", w: 420, h: 100 },
  { label: "297 × 99 mm (three per A4 sheet)", w: 297, h: 99 },
];

type Props = {
  doc: ChoekayDocument;
  /** Current text from the editor, so the preview follows edits. */
  snapshot: () => ChoekayDocument;
  resolveFont: (ref: FontRef) => FontSource[];
  setPecha: (p: PechaLayout | undefined) => void;
  busy: boolean;
  onPreviewPdf: (html: string) => void;
  onExportPdf: (html: string, name: string) => void;
  /** The Write editor: pecha edits go into its document. */
  editor: Editor | null;
  /** Switch to the Write tab (headings, verses, formatting). */
  onEditText: () => void;
};

export function PechaStudio({ doc, editor, snapshot, resolveFont, setPecha, busy, onPreviewPdf, onExportPdf, onEditText }: Props) {
  const p = doc.pecha;
  if (!p) {
    return (
      <div className="pecha-empty">
        <h2 lang="bo">དཔེ་ཆ།</h2>
        <p>Lay this document out as traditional loose leaves: framed oblong sides printed front and back, the text flowing continuously, every side fully justified.</p>
        <p className="muted">The text is not copied: the pecha layout is a second view of the same text, saved in the same file.</p>
        <button className="primary" onClick={() => setPecha(defaultPechaLayout(doc.metadata.title))}>Create pecha layout</button>
      </div>
    );
  }
  const set = (f: (l: PechaLayout) => void) => {
    const next = structuredClone(p);
    f(next);
    setPecha(next);
  };
  const html = (scripts: boolean) => renderPechaHtml(snapshot(), p, { resolveFont, scripts });
  return (
    <main className="pecha-studio">
      <aside className="panel pecha-settings">
        <PechaSettings p={p} set={set} />
        <h3>Layout</h3>
        <button className="ghost danger" onClick={() => { if (confirm("Remove the pecha layout? The text is not affected.")) setPecha(undefined); }}>Remove pecha layout</button>
      </aside>
      <PechaPreview doc={doc} editor={editor} snapshot={snapshot} layout={p} resolveFont={resolveFont}
        actions={<>
          <button onClick={onEditText} title="Headings, verses and formatting are edited in Write">Open in Write</button>
          <button onClick={() => onPreviewPdf(html(true))} disabled={busy}>Print preview</button>
          <button className="primary" onClick={() => onExportPdf(html(true), `${doc.metadata.title} pecha`)} disabled={busy}>Export pecha PDF</button>
        </>} />
    </main>
  );
}

function Num({ label, value, onChange, min = 0, max = 1000, step = 1, unit }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; unit?: string }) {
  return (
    <label>{label}{unit ? ` (${unit})` : ""}
      <input type="number" min={min} max={max} step={step} value={value}
        onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= min && n <= max) onChange(n); }} />
    </label>
  );
}

function PechaSettings({ p, set }: { p: PechaLayout; set: (f: (l: PechaLayout) => void) => void }) {
  const preset = LEAF_PRESETS.find((x) => x.w === p.leaf.widthMm && x.h === p.leaf.heightMm);
  // Approximate text size per side type, from the frame height and line count.
  const frameH = p.leaf.heightMm - p.frame.offsetsMm.top - p.frame.offsetsMm.bottom - 2 * p.frame.insetMm;
  const pt = (lines: number) => (frameH / lines / p.lineSpacing / MM_PER_PT).toFixed(1);
  return (
    <>
      <h3>Leaf</h3>
      <label>Size
        <select value={preset ? preset.label : "custom"} onChange={(e) => {
          const x = LEAF_PRESETS.find((q) => q.label === e.target.value);
          if (x) set((l) => { l.leaf = { widthMm: x.w, heightMm: x.h }; });
        }}>
          {LEAF_PRESETS.map((x) => <option key={x.label}>{x.label}</option>)}
          <option value="custom">Custom</option>
        </select>
      </label>
      <div className="row2">
        <Num label="Width" unit="mm" min={50} max={1200} value={p.leaf.widthMm} onChange={(n) => set((l) => { l.leaf.widthMm = n; })} />
        <Num label="Height" unit="mm" min={30} max={400} value={p.leaf.heightMm} onChange={(n) => set((l) => { l.leaf.heightMm = n; })} />
      </div>

      <h3>Lines per side</h3>
      <div className="row3">
        <Num label="Opening" min={1} max={20} value={p.opening.lines} onChange={(n) => set((l) => { l.opening.lines = n; })} />
        <Num label="Body" min={1} max={20} value={p.body.lines} onChange={(n) => set((l) => { l.body.lines = n; })} />
        <Num label="Title" min={1} max={20} value={p.title.lines} onChange={(n) => set((l) => { l.title.lines = n; })} />
      </div>
      <Num label="Line spacing (× text size)" min={1.1} max={3} step={0.05} value={p.lineSpacing} onChange={(n) => set((l) => { l.lineSpacing = n; })} />
      <p className="hint">Text size follows from the frame: about {pt(p.opening.lines)} pt on the opening side, {pt(p.body.lines)} pt on body sides.</p>

      <h3>Frame</h3>
      <label>Lines
        <select value={p.frame.style} onChange={(e) => set((l) => { l.frame.style = e.target.value as PechaLayout["frame"]["style"]; })}>
          <option value="double">Double</option>
          <option value="single">Single</option>
          <option value="none">None</option>
        </select>
      </label>
      <div className="row2">
        <Num label="Top" unit="mm" max={60} step={0.5} value={p.frame.offsetsMm.top} onChange={(n) => set((l) => { l.frame.offsetsMm.top = n; })} />
        <Num label="Bottom" unit="mm" max={60} step={0.5} value={p.frame.offsetsMm.bottom} onChange={(n) => set((l) => { l.frame.offsetsMm.bottom = n; })} />
        <Num label="Left" unit="mm" max={120} step={0.5} value={p.frame.offsetsMm.left} onChange={(n) => set((l) => { l.frame.offsetsMm.left = n; })} />
        <Num label="Right" unit="mm" max={120} step={0.5} value={p.frame.offsetsMm.right} onChange={(n) => set((l) => { l.frame.offsetsMm.right = n; })} />
      </div>
      <div className="row2">
        <Num label="Side boxes" unit="mm" max={200} step={0.5} value={p.frame.sideBoxMm} onChange={(n) => set((l) => { l.frame.sideBoxMm = n; })} />
        <Num label="Opening side boxes" unit="mm" max={250} step={0.5} value={p.opening.sideBoxMm} onChange={(n) => set((l) => { l.opening.sideBoxMm = n; })} />
      </div>
      <Num label="Text inset from frame" unit="mm" max={30} step={0.25} value={p.frame.insetMm} onChange={(n) => set((l) => { l.frame.insetMm = n; })} />

      <h3>Title side</h3>
      <label className="check"><input type="checkbox" checked={p.title.enabled} onChange={(e) => set((l) => { l.title.enabled = e.target.checked; })} /> Front of folio 1 carries the title</label>
      {p.title.enabled && (
        <label>Title text (empty: document title)
          <input lang="bo" value={p.title.text} onChange={(e) => set((l) => { l.title.text = e.target.value.normalize("NFC"); })} />
        </label>
      )}

      <h3>Margin label</h3>
      <label>Short title (left box, front sides)
        <input lang="bo" value={p.marginLabel.text} onChange={(e) => set((l) => { l.marginLabel.text = e.target.value.normalize("NFC"); })} />
      </label>
      <label>Folio number
        <select value={p.marginLabel.numbering} onChange={(e) => set((l) => { l.marginLabel.numbering = e.target.value as PechaLayout["marginLabel"]["numbering"]; })}>
          <option value="digits">Tibetan digits ༡ ༢ ༣</option>
          <option value="words">Number words གཅིག གཉིས{NUMBER_WORDS_VERIFIED ? "" : " (unverified)"}</option>
          <option value="none">None</option>
        </select>
      </label>
      {p.marginLabel.numbering === "words" && !NUMBER_WORDS_VERIFIED && (
        <p className="hint warn">Number-word forms (e.g. ཞེ་གསུམ for 43) have not been checked by a Lopon yet. Proofread the margins before printing.</p>
      )}
      <label>Reading direction
        <select value={p.marginLabel.direction} onChange={(e) => set((l) => { l.marginLabel.direction = e.target.value as PechaLayout["marginLabel"]["direction"]; })}>
          <option value="bottom-to-top">Bottom to top</option>
          <option value="top-to-bottom">Top to bottom</option>
        </select>
      </label>

      <h3>Printing</h3>
      <label className="check"><input type="checkbox" checked={p.print.rotateBackSides} onChange={(e) => set((l) => { l.print.rotateBackSides = e.target.checked; })} /> Rotate back sides 180°</label>
      <p className="hint">Depends on the printer and how the leaves are turned. Print one folio double-sided to check before a full run.</p>
    </>
  );
}

/** Edit-only styles for the preview frame (the printed PDF does not get these). */
const EDIT_CSS = `
#pecha-sides[contenteditable] { outline: none; }
#pecha-sides[contenteditable] .text-box { cursor: text; }
#pecha-sides .text { min-height: 1lh; }
#pecha-sides .box, #pecha-sides .side.title { cursor: default; user-select: none; }
.text-box:focus-within { background: rgb(255 250 235 / 0.6); }`;

/**
 * Live preview and editor: the same layout code as the PDF, run in an iframe
 * at full size and scaled down. The sides are editable; each edit goes into
 * the editor document (see pecha-edit.ts) and the text is laid out again.
 */
function PechaPreview({ doc, editor, snapshot, layout, resolveFont, actions }: {
  doc: ChoekayDocument; editor: Editor | null; snapshot: () => ChoekayDocument; layout: PechaLayout; resolveFont: (ref: FontRef) => FontSource[]; actions: React.ReactNode;
}) {
  const [empty, setEmpty] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<PechaLayoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editBlocked, setEditBlocked] = useState(false);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);
  const leafPx = (layout.leaf.widthMm / 25.4) * 96;
  const live = useRef({ snapshot, layout, editor });
  live.current = { snapshot, layout, editor };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, (el.clientWidth - 48) / leafPx)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [leafPx]);

  useEffect(() => {
    let disposed = false;
    const t = setTimeout(() => {
      const f = frame.current;
      if (!f) return;
      const d = snapshot();
      const url = URL.createObjectURL(new Blob([renderPechaHtml(d, layout, { resolveFont, scripts: false })], { type: "text/html" }));
      f.onload = async () => {
        URL.revokeObjectURL(url);
        try {
          const fd = f.contentDocument!;
          await Promise.all(Array.from(fd.fonts, (x) => x.load()));
          if (disposed) return;
          const style = fd.createElement("style");
          style.textContent = EDIT_CSS;
          fd.head.appendChild(style);
          attachEditing(fd);
          relayout(fd, d, null);
          setError(null);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      };
      f.src = url;
    }, 250);
    return () => { disposed = true; clearTimeout(t); };
  }, [doc, layout, resolveFont, snapshot]);

  /** The editable text containers, in reading order (title side excluded). */
  const textBoxes = (fd: Document) => Array.from(fd.querySelectorAll<HTMLElement>("#pecha-sides .side:not(.title) .text-box"));
  const domText = (fd: Document) => textBoxes(fd).map((b) => b.textContent ?? "").join("");

  /** Flow offset of a DOM point. */
  function flowOffset(fd: Document, node: Node, offset: number): number {
    let acc = 0;
    const r = fd.createRange();
    for (const b of textBoxes(fd)) {
      r.selectNodeContents(b);
      const cmp = r.comparePoint(node, offset);
      if (cmp < 0) return acc;
      if (cmp === 0) {
        r.setEnd(node, offset);
        return acc + r.toString().length;
      }
      acc += b.textContent?.length ?? 0;
    }
    return acc;
  }

  function caretOffset(fd: Document): number | null {
    const sel = fd.getSelection();
    if (!sel || sel.rangeCount === 0 || !fd.getElementById("pecha-sides")?.contains(sel.focusNode)) return null;
    return flowOffset(fd, sel.focusNode!, sel.focusOffset);
  }

  function selectionRange(fd: Document): { from: number; to: number } | null {
    const sel = fd.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    return { from: flowOffset(fd, r.startContainer, r.startOffset), to: flowOffset(fd, r.endContainer, r.endOffset) };
  }

  function placeCaret(fd: Document, o: number) {
    let acc = 0;
    for (const b of textBoxes(fd)) {
      const len = b.textContent?.length ?? 0;
      if (o <= acc + len) {
        const walker = fd.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        let left = o - acc;
        for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
          if (left <= t.data.length) {
            fd.getSelection()!.collapse(t, left);
            return;
          }
          left -= t.data.length;
        }
        fd.getSelection()!.collapse(b.querySelector(".text") ?? b, 0);
        return;
      }
      acc += len;
    }
  }

  /** Lay the current text out again in place (no reload), keeping the caret at a flow offset. */
  function relayout(fd: Document, d: ChoekayDocument, caret: number | null) {
    const { layout: l, editor: ed } = live.current;
    fd.getElementById("pecha-flow")!.innerHTML = pechaFlowHtml(d);
    const r = layoutPecha(fd.body, pechaRuntimeConfig(d, l));
    justifyTibetan(fd);
    const sides = fd.getElementById("pecha-sides")!;
    for (const el of Array.from(sides.querySelectorAll<HTMLElement>(".box, .side.title"))) el.contentEditable = "false";
    // Editing needs the editor text and the laid-out text to match character for character.
    const ok = !!ed && domText(fd) === flowText(pechaSegments(ed.state.doc));
    sides.contentEditable = ok ? "true" : "false";
    sides.spellcheck = false;
    setEditBlocked(!ok);
    if (ok && caret !== null) placeCaret(fd, caret);
    setResult(r);
    setEmpty(plainText(d).trim() === "");
    setHeight(fd.documentElement.scrollHeight);
  }

  function attachEditing(fd: Document) {
    let composing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (!composing) relayout(fd, live.current.snapshot(), caretOffset(fd)); }, 300);
    };
    const now = (caret: number | null) => {
      clearTimeout(timer);
      relayout(fd, live.current.snapshot(), caret);
    };
    /** Apply a flow replacement to the editor document and lay out at once. */
    const edit = (from: number, to: number, text: string) => {
      const ed = live.current.editor;
      if (!ed) return;
      applyFlowEdit(ed, from, to, text);
      now(from + text.length);
    };
    const history = (undo: boolean) => {
      const ed = live.current.editor;
      if (!ed) return;
      const before = flowText(pechaSegments(ed.state.doc));
      if (undo) ed.commands.undo();
      else ed.commands.redo();
      const after = flowText(pechaSegments(ed.state.doc));
      const ch = flowDiff(before, after, 0);
      now(ch ? ch.from + ch.text.length : caretOffset(fd));
    };

    fd.addEventListener("beforeinput", (e) => {
      const t = e.inputType;
      if (t === "historyUndo" || t === "historyRedo") {
        e.preventDefault();
        history(t === "historyUndo");
        return;
      }
      // A pecha is continuous text: no paragraphs, no formatting, no drag and drop.
      if (t === "insertParagraph" || t === "insertLineBreak" || t.startsWith("format") || t === "insertFromDrop" || t === "deleteByDrag") {
        e.preventDefault();
        return;
      }
      if (t === "insertFromPaste") {
        e.preventDefault();
        const sel = selectionRange(fd);
        const text = (e.dataTransfer?.getData("text/plain") ?? "").replace(/\s*[\r\n]+\s*/g, " ");
        if (sel && text) edit(sel.from, sel.to, text);
        return;
      }
      if (composing || t === "insertCompositionText") return;
      // Edits within one side: let the browser do them (fast), then read them back on "input".
      // Edits across sides (selection spanning sides, deleting across a side boundary): do them here.
      const r = e.getTargetRanges()[0];
      const box = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest(".text-box");
      if (r && box(r.startContainer) && box(r.startContainer) === box(r.endContainer)) return;
      e.preventDefault();
      const range = r ? { from: flowOffset(fd, r.startContainer, r.startOffset), to: flowOffset(fd, r.endContainer, r.endOffset) } : selectionRange(fd);
      if (!range) return;
      // Deleting at a side boundary: Chromium reports only the gap between the
      // sides (the non-editable boxes), so delete the character beyond it.
      if (range.from === range.to && t.startsWith("delete")) {
        const text = flowText(pechaSegments(live.current.editor!.state.doc));
        if (t.endsWith("Backward")) range.from = Math.max(0, range.from - (/[\uDC00-\uDFFF]/.test(text[range.from - 1] ?? "") ? 2 : 1));
        else range.to = Math.min(text.length, range.to + (/[\uD800-\uDBFF]/.test(text[range.to] ?? "") ? 2 : 1));
        if (range.from === range.to) return;
      }
      edit(range.from, range.to, t.startsWith("insert") ? (e.data ?? "") : "");
    });

    /** Read a native edit back from the page into the editor document. */
    const sync = () => {
      const ed = live.current.editor;
      if (!ed) return;
      const before = flowText(pechaSegments(ed.state.doc));
      const after = domText(fd);
      const caret = caretOffset(fd) ?? after.length;
      const ch = flowDiff(before, after, caret);
      if (!ch) {
        now(caret); // typed outside the text (e.g. into a margin): restore the layout
        return;
      }
      applyFlowEdit(ed, ch.from, ch.to, ch.text);
      // If the editor's text no longer matches the page (e.g. the typed sequence
      // has another canonical form), show the editor's text right away.
      if (flowText(pechaSegments(ed.state.doc)) !== after) now(ch.from + ch.text.length);
      else later();
    };
    fd.addEventListener("input", (e) => { if (!(e as InputEvent).isComposing && !composing) sync(); });
    fd.addEventListener("compositionstart", () => { composing = true; });
    fd.addEventListener("compositionend", () => { composing = false; sync(); });
    fd.addEventListener("keydown", (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "z" || k === "y") {
        e.preventDefault();
        history(k === "z" && !e.shiftKey);
      }
    });
  }

  return (
    <div className="pecha-preview" ref={wrap}>
      <div className="pecha-bar">
        <span>{result ? `${result.folios} folio${result.folios === 1 ? "" : "s"} · ${result.pages} sides` : "Laying out…"}</span>
        {error && <span className="warn">Layout failed: {error}</span>}
        {result && result.oversized.length > 0 && <span className="warn">{result.oversized.join("; ")}</span>}
        {editBlocked && <span className="warn">This text can only be edited in Write (its characters could not be matched to the layout).</span>}
        <span className="spacer" />
        {actions}
      </div>
      {empty && !editBlocked && (
        <div className="pecha-notice">
          <span>Click inside the frame and type. The text flows on to new sides as it grows.</span>
        </div>
      )}
      <div style={{ width: leafPx * scale, height: height * scale, margin: "0 auto" }}>
        <iframe ref={frame} title="Pecha" className="pecha-frame"
          style={{ width: leafPx + 4, height, transform: `scale(${scale})` }} />
      </div>
    </div>
  );
}
