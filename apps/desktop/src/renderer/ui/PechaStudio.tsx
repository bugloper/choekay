import { useEffect, useRef, useState } from "react";
import { defaultPechaLayout, plainText, type ChoekayDocument, type FontRef, type PechaLayout } from "@choekay/format";
import { NUMBER_WORDS_VERIFIED } from "@choekay/text";
import { justifyTibetan, layoutPecha, pechaRuntimeConfig, renderPechaHtml, type FontSource, type PechaLayoutResult } from "@choekay/render";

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
  /** Switch to the Write tab: the pecha preview is not editable. */
  onEditText: () => void;
};

export function PechaStudio({ doc, snapshot, resolveFont, setPecha, busy, onPreviewPdf, onExportPdf, onEditText }: Props) {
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
      <PechaPreview doc={doc} snapshot={snapshot} layout={p} resolveFont={resolveFont} onEditText={onEditText}
        actions={<>
          <button onClick={onEditText} title="The preview is not editable: type the text in Write">Edit text in Write</button>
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

/** Live preview: the same layout code as the PDF, run in an iframe at full size and scaled down. */
function PechaPreview({ doc, snapshot, layout, resolveFont, actions, onEditText }: {
  doc: ChoekayDocument; snapshot: () => ChoekayDocument; layout: PechaLayout; resolveFont: (ref: FontRef) => FontSource[]; actions: React.ReactNode; onEditText: () => void;
}) {
  const [empty, setEmpty] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<PechaLayoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);
  const leafPx = (layout.leaf.widthMm / 25.4) * 96;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, (el.clientWidth - 48) / leafPx)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [leafPx]);

  useEffect(() => {
    const t = setTimeout(() => {
      const f = frame.current;
      if (!f) return;
      const d = snapshot();
      setEmpty(plainText(d).trim() === "");
      const url = URL.createObjectURL(new Blob([renderPechaHtml(d, layout, { resolveFont, scripts: false })], { type: "text/html" }));
      f.onload = async () => {
        URL.revokeObjectURL(url);
        try {
          const fd = f.contentDocument!;
          await Promise.all(Array.from(fd.fonts, (x) => x.load()));
          const r = layoutPecha(fd.body, pechaRuntimeConfig(d, layout));
          justifyTibetan(fd);
          fd.addEventListener("dblclick", onEditText);
          setResult(r);
          setHeight(fd.documentElement.scrollHeight);
          setError(null);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      };
      f.src = url;
    }, 250);
    return () => clearTimeout(t);
  }, [doc, layout, resolveFont, snapshot, onEditText]);

  return (
    <div className="pecha-preview" ref={wrap}>
      <div className="pecha-bar">
        <span>{result ? `${result.folios} folio${result.folios === 1 ? "" : "s"} · ${result.pages} sides` : "Laying out…"}</span>
        {error && <span className="warn">Layout failed: {error}</span>}
        {result && result.oversized.length > 0 && <span className="warn">{result.oversized.join("; ")}</span>}
        <span className="spacer" />
        {actions}
      </div>
      {empty && (
        <div className="pecha-notice">
          <span>This document has no text yet. Type it in <strong>Write</strong>: the pecha lays out the same text as leaves.</span>
          <button className="primary" onClick={onEditText}>Go to Write</button>
        </div>
      )}
      <div style={{ width: leafPx * scale, height: height * scale, margin: "0 auto" }} onDoubleClick={onEditText}
        title="Preview (not editable). Double-click to edit the text in Write.">
        <iframe ref={frame} title="Pecha preview" className="pecha-frame"
          style={{ width: leafPx + 4, height, transform: `scale(${scale})` }} />
      </div>
    </div>
  );
}
