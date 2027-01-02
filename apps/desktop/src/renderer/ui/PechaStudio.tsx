import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, ImagePlus, X } from "lucide-react";
import type { Zoom } from "./chrome";
import { defaultPechaLayout, pechaColumns, plainText, type ChoekayDocument, type FontRef, type PechaColumn, type PechaLayout, type PechaSideKind } from "@choekay/format";
import { NUMBER_WORDS_VERIFIED } from "@choekay/text";
import { justifyTibetan, layoutPecha, pechaFlowHtml, pechaRuntimeConfig, renderPechaHtml, type FontSource, type PechaLayoutResult } from "@choekay/render";
import type { Editor } from "@tiptap/core";
import { applyFlowEdit, flowDiff, flowText, pechaSegments } from "../editor/pecha-edit";
import { attachLayoutMouse, decorateSides, MOUSE_CSS } from "./pecha-mouse";

const MM_PER_PT = 25.4 / 72;
/** Leaf sizes offered as starting points; nothing here claims a tradition's standard. */
export const LEAF_PRESETS: { label: string; w: number; h: number }[] = [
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
  /** Undo or redo the latest change in Pecha view, layout or text; says which it was. */
  undoRedo: (undo: boolean) => "layout" | "text" | null;
  /** The Write editor: pecha edits go into its document. */
  editor: Editor | null;
  settingsOpen: boolean;
  onCloseSettings: () => void;
  zoom: Zoom;
  /** The scale the leaves are shown at (for the zoom menu). */
  onEffectiveZoom: (z: number) => void;
  /** "4 folios · 7 sides", for the status bar. */
  onStats: (s: string) => void;
  /** Image URL per package path. */
  images: Record<string, string>;
  /** Choose an image file and add it to the document; returns its package path. */
  addImage: () => Promise<string | null>;
  /** Add image bytes (e.g. a dropped file) to the document; returns its package path. */
  storeImage: (ext: string, bytes: Uint8Array) => Promise<string>;
};

/** The side last clicked in the preview. */
type SelectedSide = { n: number; kind: PechaSideKind; folio: number; front: boolean };

export function PechaStudio({ doc, editor, snapshot, resolveFont, setPecha, settingsOpen, onCloseSettings, zoom, onEffectiveZoom, onStats, images, addImage, storeImage, undoRedo }: Props) {
  const p = doc.pecha;
  const [selected, setSelected] = useState<SelectedSide | null>(null);
  useEffect(() => { if (!p) onStats(""); }, [p, onStats]);
  if (!p) {
    return (
      <main className="pecha-empty">
        <div className="pecha-empty-inner">
          <div className="pecha-empty-leaf" aria-hidden><span lang="bo">དཔེ་ཆ།</span></div>
          <h2>Lay this text out as a pecha</h2>
          <p>Traditional loose leaves: framed oblong sides printed front and back, the text flowing continuously from side to side, every side fully justified.</p>
          <p className="muted">The text is not copied. The pecha is a second layout of the same text, saved in the same file, so changes in Write appear here too.</p>
          <button type="button" className="btn primary" onClick={() => setPecha(defaultPechaLayout(doc.metadata.title))}>Create pecha layout</button>
        </div>
      </main>
    );
  }
  const set = (f: (l: PechaLayout) => void) => {
    const next = structuredClone(p);
    f(next);
    setPecha(next);
  };
  return (
    <main className={`pecha-studio${settingsOpen ? " left-open" : ""}`}>
      {settingsOpen && (
        <aside className="side-panel left pecha-settings" aria-label="Pecha layout settings">
          <div className="pane-header">
            <span>Layout Settings</span>
            <button type="button" className="pane-close" aria-label="Close layout settings" title="Close" onClick={onCloseSettings}><X size={14} strokeWidth={2} /></button>
          </div>
          <div className="panel-body">
            <PechaSettings p={p} set={set} selected={selected} images={images} addImage={addImage} />
            <div className="panel-section">
              <button type="button" className="btn danger small" onClick={() => { if (confirm("Remove the pecha layout? The text is not affected.")) setPecha(undefined); }}>Remove pecha layout</button>
            </div>
          </div>
        </aside>
      )}
      <PechaPreview doc={doc} editor={editor} snapshot={snapshot} layout={p} resolveFont={resolveFont} zoom={zoom} onEffectiveZoom={onEffectiveZoom} onStats={onStats}
        images={images} selected={selected?.n ?? null} onSelect={setSelected} setLayout={set} storeImage={storeImage} undoRedo={undoRedo} />
    </main>
  );
}

function Num({ label, value, onChange, min = 0, max = 1000, step = 1, unit }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; unit?: string }) {
  return (
    <label className="field"><span>{label}{unit ? ` (${unit})` : ""}</span>
      <input type="number" min={min} max={max} step={step} value={value}
        onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= min && n <= max) onChange(n); }} />
    </label>
  );
}

/** A settings group that can be folded away. */
function Group({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="panel-section group" open={open}>
      <summary><ChevronRight size={14} strokeWidth={2} className="chev" aria-hidden />{title}</summary>
      <div className="group-body">{children}</div>
    </details>
  );
}

/** Starting designs: they set the columns and frames; the text and other settings are kept. */
export const DESIGNS: { label: string; apply: (l: PechaLayout) => void }[] = [
  {
    label: "One box on each side",
    apply: (l) => {
      delete l.columns;
      delete l.outerFrame;
      l.marginLabel.position = "box";
      l.title.framed = true;
    },
  },
  {
    label: "Two boxes on each side, outer frame",
    apply: (l) => {
      const cols = (wide: number, narrow: number): PechaColumn[] => [
        { type: "box", widthMm: wide }, { type: "box", widthMm: narrow }, { type: "text" }, { type: "box", widthMm: narrow }, { type: "box", widthMm: wide },
      ];
      l.columns = { title: cols(40, 12), opening: cols(40, 12), body: cols(40, 12) };
      l.outerFrame = { style: "single", gapMm: 6 };
      l.frame.style = "double";
      l.marginLabel.position = "margin";
      l.title.framed = false;
      l.title.lines = 1;
    },
  },
];

const KIND_NAMES: Record<PechaSideKind, string> = { body: "Body sides", opening: "Opening side", title: "Title side" };

function PechaSettings({ p, set, selected, images, addImage }: {
  p: PechaLayout; set: (f: (l: PechaLayout) => void) => void; selected: SelectedSide | null;
  images: Record<string, string>; addImage: () => Promise<string | null>;
}) {
  const [kind, setKind] = useState<PechaSideKind>("body");
  // Clicking or dragging on a side shows the columns of that kind of side.
  useEffect(() => { if (selected) setKind(selected.kind); }, [selected]);
  const preset = LEAF_PRESETS.find((x) => x.w === p.leaf.widthMm && x.h === p.leaf.heightMm);
  // Approximate text size per side type, from the frame height and line count.
  const gap = p.outerFrame?.gapMm ?? 0;
  const frameH = p.leaf.heightMm - p.frame.offsetsMm.top - p.frame.offsetsMm.bottom - 2 * gap - 2 * p.frame.insetMm;
  const own = selected ? p.sideColumns?.[String(selected.n)] : undefined;
  const pt = (lines: number) => (frameH / lines / p.lineSpacing / MM_PER_PT).toFixed(1);
  return (
    <>
      <Group title="Design">
        <label className="field"><span>Start from</span>
          <select value="" onChange={(e) => {
            const d = DESIGNS.find((x) => x.label === e.target.value);
            if (d) set(d.apply);
          }}>
            <option value="" disabled>Choose a starting design…</option>
            {DESIGNS.map((d) => <option key={d.label}>{d.label}</option>)}
          </select>
        </label>
        <p className="hint">Sets the columns and frames below; the text is not changed.</p>
      </Group>

      <Group title="Columns">
        <label className="field"><span>Columns of</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as PechaSideKind)}>
            {(Object.keys(KIND_NAMES) as PechaSideKind[]).map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}
          </select>
        </label>
        <ColumnsEditor cols={pechaColumns(p, kind)} needText={kind === "body"} images={images} addImage={addImage}
          onChange={(c) => set((l) => { l.columns = { ...l.columns, [kind]: c }; })} />
        <p className="hint">Left to right. The text flows through the text columns in order; boxes and images keep their width.</p>
        <p className="hint">On the leaves: drag a column border or a frame edge to resize it, drag a box or image to move it, and drop an image file on a side to add it there.</p>
      </Group>

      <Group title={selected ? `Side ${selected.n} (folio ${selected.folio} ${selected.front ? "front" : "back"})` : "Selected side"}>
        {!selected && <p className="hint">Click a side in the layout to give it columns of its own, for example deity images between the text.</p>}
        {selected && (
          <>
            <label className="check"><input type="checkbox" checked={!!own} onChange={(e) => set((l) => {
              const key = String(selected.n);
              if (e.target.checked) l.sideColumns = { ...l.sideColumns, [key]: structuredClone(pechaColumns(l, selected.kind)) };
              else if (l.sideColumns) {
                delete l.sideColumns[key];
                if (Object.keys(l.sideColumns).length === 0) delete l.sideColumns;
              }
            })} /> This side has its own columns</label>
            {own && (
              <ColumnsEditor cols={own} needText={false} images={images} addImage={addImage}
                onChange={(c) => set((l) => { l.sideColumns = { ...l.sideColumns, [String(selected.n)]: c }; })} />
            )}
            {own && <p className="hint">A side without text columns holds only images; the text continues on the next side.</p>}
          </>
        )}
      </Group>

      <Group title="Leaf">
        <label className="field"><span>Size</span>
          <select value={preset ? preset.label : "custom"} onChange={(e) => {
            const x = LEAF_PRESETS.find((q) => q.label === e.target.value);
            if (x) set((l) => { l.leaf = { widthMm: x.w, heightMm: x.h }; });
          }}>
            {LEAF_PRESETS.map((x) => <option key={x.label}>{x.label}</option>)}
            <option value="custom">Custom</option>
          </select>
        </label>
        <div className="grid2">
          <Num label="Width" unit="mm" min={50} max={1200} value={p.leaf.widthMm} onChange={(n) => set((l) => { l.leaf.widthMm = n; })} />
          <Num label="Height" unit="mm" min={30} max={400} value={p.leaf.heightMm} onChange={(n) => set((l) => { l.leaf.heightMm = n; })} />
        </div>
      </Group>

      <Group title="Lines and text size">
        <div className="grid3">
          <Num label="Opening" min={1} max={20} value={p.opening.lines} onChange={(n) => set((l) => { l.opening.lines = n; })} />
          <Num label="Body" min={1} max={20} value={p.body.lines} onChange={(n) => set((l) => { l.body.lines = n; })} />
          <Num label="Title" min={1} max={20} value={p.title.lines} onChange={(n) => set((l) => { l.title.lines = n; })} />
        </div>
        <Num label="Line spacing (× text size)" min={1.1} max={3} step={0.05} value={p.lineSpacing} onChange={(n) => set((l) => { l.lineSpacing = n; })} />
        <p className="hint">The text size follows from the frame and the number of lines: about {pt(p.opening.lines)} pt on the opening side, {pt(p.body.lines)} pt on body sides.</p>
      </Group>

      <Group title="Frame">
        <label className="field"><span>Frame lines</span>
          <select value={p.frame.style} onChange={(e) => set((l) => { l.frame.style = e.target.value as PechaLayout["frame"]["style"]; })}>
            <option value="double">Double</option>
            <option value="single">Single</option>
            <option value="none">None</option>
          </select>
        </label>
        <div className="grid2">
          <Num label="Top" unit="mm" max={60} step={0.5} value={p.frame.offsetsMm.top} onChange={(n) => set((l) => { l.frame.offsetsMm.top = n; })} />
          <Num label="Bottom" unit="mm" max={60} step={0.5} value={p.frame.offsetsMm.bottom} onChange={(n) => set((l) => { l.frame.offsetsMm.bottom = n; })} />
          <Num label="Left" unit="mm" max={120} step={0.5} value={p.frame.offsetsMm.left} onChange={(n) => set((l) => { l.frame.offsetsMm.left = n; })} />
          <Num label="Right" unit="mm" max={120} step={0.5} value={p.frame.offsetsMm.right} onChange={(n) => set((l) => { l.frame.offsetsMm.right = n; })} />
        </div>
        <div className="grid2">
          <label className="field"><span>Outer frame</span>
            <select value={p.outerFrame?.style ?? "none"} onChange={(e) => set((l) => {
              const v = e.target.value;
              if (v === "none") delete l.outerFrame;
              else l.outerFrame = { style: v as "single" | "double", gapMm: l.outerFrame?.gapMm ?? 6 };
            })}>
              <option value="none">None</option>
              <option value="single">Single</option>
              <option value="double">Double</option>
            </select>
          </label>
          {p.outerFrame && <Num label="Gap" unit="mm" max={100} step={0.5} value={p.outerFrame.gapMm} onChange={(n) => set((l) => { l.outerFrame!.gapMm = n; })} />}
        </div>
        <p className="hint">The offsets above place the outermost frame. Captions sit below the frame{p.outerFrame ? ", in the gap" : ""}.</p>
        <Num label="Text inset from frame" unit="mm" max={30} step={0.25} value={p.frame.insetMm} onChange={(n) => set((l) => { l.frame.insetMm = n; })} />
      </Group>

      <Group title="Title side">
        <label className="check"><input type="checkbox" checked={p.title.enabled} onChange={(e) => set((l) => { l.title.enabled = e.target.checked; })} /> Front of folio 1 carries the title</label>
        {p.title.enabled && (
          <label className="check"><input type="checkbox" checked={p.title.framed ?? true} onChange={(e) => set((l) => { l.title.framed = e.target.checked; })} /> Border around the title</label>
        )}
        {p.title.enabled && (
          <label className="field"><span>Title text (empty: the document title)</span>
            <input lang="bo" value={p.title.text} onChange={(e) => set((l) => { l.title.text = e.target.value.normalize("NFC"); })} />
          </label>
        )}
      </Group>

      <Group title="Margin label">
        <label className="field"><span>Position</span>
          <select value={p.marginLabel.position ?? "box"} onChange={(e) => set((l) => { l.marginLabel.position = e.target.value as "box" | "margin"; })}>
            <option value="box">In the first box</option>
            <option value="margin">Left of the frame{p.outerFrame ? " (between the frames)" : ""}</option>
          </select>
        </label>
        <label className="field"><span>Short title (front sides)</span>
          <input lang="bo" value={p.marginLabel.text} onChange={(e) => set((l) => { l.marginLabel.text = e.target.value.normalize("NFC"); })} />
        </label>
        <label className="field"><span>Folio number</span>
          <select value={p.marginLabel.numbering} onChange={(e) => set((l) => { l.marginLabel.numbering = e.target.value as PechaLayout["marginLabel"]["numbering"]; })}>
            <option value="digits">Tibetan digits ༡ ༢ ༣</option>
            <option value="words">Number words གཅིག གཉིས{NUMBER_WORDS_VERIFIED ? "" : " (unverified)"}</option>
            <option value="none">None</option>
          </select>
        </label>
        {p.marginLabel.numbering === "words" && !NUMBER_WORDS_VERIFIED && (
          <p className="hint warn">Number-word forms (e.g. ཞེ་གསུམ for 43) have not been checked by a Lopon yet. Proofread the margins before printing.</p>
        )}
        <label className="field"><span>Reading direction</span>
          <select value={p.marginLabel.direction} onChange={(e) => set((l) => { l.marginLabel.direction = e.target.value as PechaLayout["marginLabel"]["direction"]; })}>
            <option value="bottom-to-top">Bottom to top</option>
            <option value="top-to-bottom">Top to bottom</option>
          </select>
        </label>
      </Group>

      <Group title="Printing">
        <label className="check"><input type="checkbox" checked={p.print.rotateBackSides} onChange={(e) => set((l) => { l.print.rotateBackSides = e.target.checked; })} /> Rotate back sides 180°</label>
        <p className="hint">Depends on the printer and how the leaves are turned. Print one folio double-sided to check before a full run.</p>
      </Group>
    </>
  );
}

const COLUMN_NAMES = { box: "Box", text: "Text", image: "Image" } as const;

/** Edit a side's columns, left to right. */
function ColumnsEditor({ cols, onChange, needText, images, addImage }: {
  cols: PechaColumn[]; onChange: (c: PechaColumn[]) => void; needText: boolean;
  images: Record<string, string>; addImage: () => Promise<string | null>;
}) {
  const textCount = cols.filter((c) => c.type === "text").length;
  const change = (i: number, c: PechaColumn) => onChange(cols.map((x, j) => (j === i ? c : x)));
  const move = (i: number, d: number) => {
    const next = [...cols];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    onChange(next);
  };
  const add = async (type: PechaColumn["type"]) => {
    if (type === "image") {
      const asset = await addImage();
      if (asset) onChange([...cols, { type: "image", widthMm: 40, asset }]);
    } else onChange([...cols, type === "box" ? { type: "box", widthMm: 12 } : { type: "text" }]);
  };
  return (
    <div className="columns-editor">
      <ol className="col-list">
        {cols.map((c, i) => (
          <li key={i} className="col-row">
            <div className="col-main">
              <span className="col-index">{i + 1}</span>
              <span className="col-type">{COLUMN_NAMES[c.type]}</span>
              <label className="col-width" title={c.type === "text" ? "Empty: share the remaining width" : "Width in mm"}>
                <input type="number" min={0} max={1200} step={0.5} placeholder="auto" aria-label={`Column ${i + 1} width (mm)`}
                  value={c.widthMm ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "" && c.type === "text") { const { widthMm: _, ...rest } = c; change(i, rest); return; }
                    const n = Number(v);
                    if (v !== "" && Number.isFinite(n) && n >= 0 && n <= 1200) change(i, { ...c, widthMm: n });
                  }} />
                <span>mm</span>
              </label>
              <button type="button" className="icon-sm" title="Move left" aria-label={`Move column ${i + 1} left`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowLeft size={14} /></button>
              <button type="button" className="icon-sm" title="Move right" aria-label={`Move column ${i + 1} right`} disabled={i === cols.length - 1} onClick={() => move(i, 1)}><ArrowRight size={14} /></button>
              <button type="button" className="icon-sm" title={needText && c.type === "text" && textCount === 1 ? "These sides need a text column" : "Remove"}
                aria-label={`Remove column ${i + 1}`} disabled={cols.length === 1 || (needText && c.type === "text" && textCount === 1)}
                onClick={() => onChange(cols.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>
            {c.type === "image" && (
              <div className="col-image">
                {images[c.asset] ? <img src={images[c.asset]} alt="" /> : <span className="hint warn">missing</span>}
                <button type="button" className="btn small" onClick={async () => { const a = await addImage(); if (a) change(i, { ...c, asset: a }); }}>Replace…</button>
                <input lang="bo" placeholder="Caption" aria-label={`Column ${i + 1} caption`} value={c.caption ?? ""} onChange={(e) => {
                  const v = e.target.value.normalize("NFC");
                  const { caption: _, ...rest } = c;
                  change(i, v ? { ...rest, caption: v } : rest);
                }} />
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="col-add">
        <span>Add</span>
        <button type="button" className="btn small" onClick={() => add("box")}>Box</button>
        <button type="button" className="btn small" onClick={() => add("text")}>Text</button>
        <button type="button" className="btn small" onClick={() => add("image")}><ImagePlus size={14} /> Image…</button>
      </div>
    </div>
  );
}

/** Edit-only styles for the preview frame (the printed PDF does not get these). */
const EDIT_CSS = `
#pecha-sides[contenteditable] { outline: none; }
#pecha-sides[contenteditable] .text-box { cursor: text; }
#pecha-sides .text { min-height: 1lh; }
#pecha-sides .box, #pecha-sides .label, #pecha-sides .outer, #pecha-sides .side.title { cursor: default; user-select: none; }
#pecha-sides .side.selected { outline: 2px solid #c48a1c; outline-offset: 3px; }
.text-box:focus-within { background: rgb(255 250 235 / 0.6); }`;

/**
 * Live preview and editor: the same layout code as the PDF, run in an iframe
 * at full size and scaled down. The sides are editable; each edit goes into
 * the editor document (see pecha-edit.ts) and the text is laid out again.
 */
function PechaPreview({ doc, editor, snapshot, layout, resolveFont, zoom, onEffectiveZoom, onStats, images, selected, onSelect, setLayout, storeImage, undoRedo }: {
  doc: ChoekayDocument; editor: Editor | null; snapshot: () => ChoekayDocument; layout: PechaLayout; resolveFont: (ref: FontRef) => FontSource[];
  zoom: Zoom; onEffectiveZoom: (z: number) => void; onStats: (s: string) => void;
  images: Record<string, string>; selected: number | null; onSelect: (s: SelectedSide) => void;
  setLayout: (f: (l: PechaLayout) => void) => void; storeImage: (ext: string, bytes: Uint8Array) => Promise<string>;
  undoRedo: (undo: boolean) => "layout" | "text" | null;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<PechaLayoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editBlocked, setEditBlocked] = useState(false);
  const [fit, setFit] = useState(1);
  const scale = zoom === "fit" ? fit : zoom;
  useEffect(() => onEffectiveZoom(Math.round(scale * 100) / 100), [scale, onEffectiveZoom]);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  // Drag handles and labels in the frame keep their size on screen (see pecha-mouse.ts).
  useEffect(() => { frame.current?.contentDocument?.documentElement.style.setProperty("--inv", String(1 / scale)); }, [scale]);
  useEffect(() => onStats(result ? `${result.folios} folio${result.folios === 1 ? "" : "s"} · ${result.pages} sides` : "Laying out…"), [result, onStats]);
  const [height, setHeight] = useState(0);
  const leafPx = (layout.leaf.widthMm / 25.4) * 96;
  const live = useRef({ snapshot, layout, editor, images, selected, onSelect, setLayout, storeImage, undoRedo });
  live.current = { snapshot, layout, editor, images, selected, onSelect, setLayout, storeImage, undoRedo };
  const markSelected = (fd: Document | null | undefined) => {
    for (const el of Array.from(fd?.querySelectorAll<HTMLElement>("#pecha-sides .side") ?? [])) el.classList.toggle("selected", el.dataset.side === String(live.current.selected));
  };
  useEffect(() => markSelected(frame.current?.contentDocument), [selected]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFit(Math.max(0.1, Math.min(1, (el.clientWidth - 64) / leafPx))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [leafPx]);

  useEffect(() => {
    let disposed = false;
    const t = setTimeout(() => {
      const f = frame.current;
      if (!f) return;
      const d = snapshot();
      const url = URL.createObjectURL(new Blob([renderPechaHtml(d, layout, { resolveFont, scripts: false, images })], { type: "text/html" }));
      f.onload = async () => {
        URL.revokeObjectURL(url);
        try {
          const fd = f.contentDocument!;
          await Promise.all(Array.from(fd.fonts, (x) => x.load()));
          if (disposed) return;
          const style = fd.createElement("style");
          style.textContent = EDIT_CSS + MOUSE_CSS;
          fd.documentElement.style.setProperty("--inv", String(1 / scaleRef.current));
          fd.head.appendChild(style);
          attachEditing(fd);
          attachLayoutMouse(fd, () => ({
            layout: live.current.layout,
            setLayout: (f) => { setNote(null); live.current.setLayout(f); },
            storeImage: live.current.storeImage,
            selectSide,
            notify: setNote,
          }));
          relayout(fd, d, null);
          setError(null);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      };
      f.src = url;
    }, 250);
    return () => { disposed = true; clearTimeout(t); };
  }, [doc, layout, resolveFont, snapshot, images]);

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
    const { layout: l, editor: ed, images: imgs } = live.current;
    fd.getElementById("pecha-flow")!.innerHTML = pechaFlowHtml(d);
    const r = layoutPecha(fd.body, pechaRuntimeConfig(d, l, imgs));
    justifyTibetan(fd);
    const sides = fd.getElementById("pecha-sides")!;
    for (const el of Array.from(sides.querySelectorAll<HTMLElement>(".box, .label, .outer, .side.title"))) el.contentEditable = "false";
    markSelected(fd);
    decorateSides(fd, l);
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

  function selectSide(el: HTMLElement) {
    const kind: PechaSideKind = el.classList.contains("title") ? "title" : el.classList.contains("opening") ? "opening" : "body";
    live.current.onSelect({ n: Number(el.dataset.side), kind, folio: Number(el.dataset.folio), front: el.classList.contains("front") });
  }

  function attachEditing(fd: Document) {
    fd.addEventListener("pointerdown", (e) => {
      const target = e.target as Element | null;
      // Outside the text columns (boxes, images, labels, title side): select the side only.
      // Left to the browser, such a click can select a neighbouring side's text, which typing would replace.
      if (!target?.closest?.(".side:not(.title) .text-box")) {
        e.preventDefault();
        fd.getSelection()?.removeAllRanges();
      }
      const el = target?.closest?.<HTMLElement>(".side");
      if (el) selectSide(el);
    });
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
      // A layout change lays the leaves out again by itself.
      if (live.current.undoRedo(undo) !== "text") return;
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
      {(error || note || editBlocked || (result && result.oversized.length > 0)) && (
        <div className="canvas-notices">
          {note && <p className="notice-inline warn">{note}</p>}
          {error && <p className="notice-inline warn">Layout failed: {error}</p>}
          {result && result.oversized.length > 0 && <p className="notice-inline warn">{result.oversized.join("; ")}</p>}
          {editBlocked && <p className="notice-inline warn">This text can only be edited in Write: its characters could not be matched to the layout.</p>}
        </div>
      )}
      {empty && !editBlocked && (
        <div className="pecha-notice">
          <span>Click inside the frame and type. The text flows on to new sides as it grows.</span>
        </div>
      )}
      <div className="pecha-stage" style={{ width: leafPx * scale, height: height * scale }}>
        <iframe ref={frame} title="Pecha" className="pecha-frame"
          style={{ width: leafPx + 4, height, transform: `scale(${scale})` }} />
      </div>
    </div>
  );
}
