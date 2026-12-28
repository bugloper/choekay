/** Side panels of the Write view: outline and pages (left); format, page and text check (right). */
import { useEditorState, type Editor } from "@tiptap/react";
import { Selection } from "@tiptap/pm/state";
import { PAGE_SIZES, type ChoekayDocument } from "@choekay/format";
import type { PaginationResult } from "@choekay/render";
import type { BundledFont } from "../../shared/api";
import { checkDocument } from "../editor/checks";
import { pageLabel, pageStarts } from "../editor/pagination";
import { Field, PanelSection } from "./chrome";
import { LANGUAGES } from "../App";

type Update = (f: (d: ChoekayDocument) => ChoekayDocument) => void;

/** Put the cursor at a document position and bring it into view. */
function goTo(editor: Editor, pos: number) {
  const { state } = editor;
  const sel = Selection.near(state.doc.resolve(Math.max(0, Math.min(pos, state.doc.content.size))));
  editor.view.dispatch(state.tr.setSelection(sel).scrollIntoView());
  editor.view.focus();
}

export function Outline({ editor }: { editor: Editor }) {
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
      {items.length === 0 && <p className="empty-note">Titles and headings appear here. Choose a heading style from the toolbar to add one.</p>}
      {items.map((h) => (
        <button key={h.pos} type="button" className={`nav-item lvl${h.level}`} onClick={() => goTo(editor, h.pos + 1)}>
          {h.text || <span className="muted">(empty heading)</span>}
        </button>
      ))}
    </nav>
  );
}

export function PagesList({ editor, layout, doc, current }: { editor: Editor; layout: PaginationResult | null; doc: ChoekayDocument; current: number }) {
  const pages = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!layout) return [];
      const starts = pageStarts(e.state.doc, layout);
      return starts.map((pos, i) => {
        const end = starts[i + 1] ?? e.state.doc.content.size;
        return { pos, text: e.state.doc.textBetween(pos, Math.min(end, pos + 80), " ", " ").trim() };
      });
    },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  if (!layout) return <p className="empty-note">Laying out pages…</p>;
  const n = doc.page.numbering;
  const landscape = doc.page.orientation === "landscape";
  const ratio = landscape ? `${doc.page.size.heightMm} / ${doc.page.size.widthMm}` : `${doc.page.size.widthMm} / ${doc.page.size.heightMm}`;
  return (
    <nav className="pages-list" aria-label="Pages">
      {pages.map((p, i) => (
        <button key={i} type="button" className="page-item" aria-current={current === i + 1 ? "page" : undefined} onClick={() => goTo(editor, p.pos)}>
          <span className="page-thumb" style={{ aspectRatio: ratio }} aria-hidden>{pageLabel(n.start + i, n.style === "none" ? "arabic" : n.style)}</span>
          <span className="page-meta">
            <strong>Page {i + 1}</strong>
            <span className="page-text">{p.text || "(blank)"}</span>
          </span>
        </button>
      ))}
    </nav>
  );
}

export function FormatPanel({ doc, fonts, update }: { doc: ChoekayDocument; fonts: BundledFont[]; update: Update }) {
  const tib = fonts.filter((f) => f.scripts.includes("Tibt"));
  const lat = fonts.filter((f) => f.scripts.includes("Latn"));
  const { styles } = doc;
  const setFont = (script: string, id: string) => update((d) => {
    const f = fonts.find((x) => x.id === id)!;
    d.styles.fonts[script] = { family: f.family, id: f.id };
    return d;
  });
  return (
    <>
      <PanelSection title="Language">
        <Field label="Document language">
          <select value={doc.metadata.language} onChange={(e) => update((d) => ({ ...d, metadata: { ...d.metadata, language: e.target.value } }))}>
            {LANGUAGES.map((l) => <option key={l.tag} value={l.tag}>{l.label}</option>)}
          </select>
        </Field>
        <p className="hint">A paragraph can have its own language: use the language menu in the toolbar.</p>
      </PanelSection>
      <PanelSection title="Fonts">
        <Field label="Dzongkha and Tibetan">
          <select value={styles.fonts.Tibt?.id ?? ""} onChange={(e) => setFont("Tibt", e.target.value)}>
            {tib.map((f) => <option key={f.id} value={f.id}>{f.family}</option>)}
          </select>
        </Field>
        <Field label="Latin and IAST">
          <select value={styles.fonts.Latn?.id ?? ""} onChange={(e) => setFont("Latn", e.target.value)}>
            {lat.map((f) => <option key={f.id} value={f.id}>{f.family}</option>)}
          </select>
        </Field>
      </PanelSection>
      <PanelSection title="Text">
        <div className="grid2">
          <Field label="Size (pt)">
            <input type="number" min={6} max={72} step={0.5} value={styles.sizePt}
              onChange={(e) => update((d) => { d.styles.sizePt = Number(e.target.value) || d.styles.sizePt; return d; })} />
          </Field>
          <Field label="Line spacing">
            <input type="number" min={1} max={4} step={0.05} value={styles.lineHeight}
              onChange={(e) => update((d) => { d.styles.lineHeight = Number(e.target.value) || d.styles.lineHeight; return d; })} />
          </Field>
        </div>
        <p className="hint">Line spacing is a multiple of the text size. Tibetan stacks need more room than Latin text: 1.8 to 2.2 is usual.</p>
      </PanelSection>
    </>
  );
}

export function PagePanel({ doc, update, guides, setGuides }: { doc: ChoekayDocument; update: Update; guides: boolean; setGuides: (v: boolean) => void }) {
  const { page } = doc;
  return (
    <>
      <PanelSection title="Paper">
        <div className="grid2">
          <Field label="Size">
            <select value={page.size.name} onChange={(e) => update((d) => { d.page.size = PAGE_SIZES[e.target.value]!; return d; })}>
              {Object.keys(PAGE_SIZES).map((k) => <option key={k}>{k}</option>)}
            </select>
          </Field>
          <Field label="Orientation">
            <select value={page.orientation} onChange={(e) => update((d) => { d.page.orientation = e.target.value as "portrait" | "landscape"; return d; })}>
              <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
            </select>
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Margins (mm)">
        <div className="margins-box">
          {(["top", "left", "right", "bottom"] as const).map((side) => (
            <label key={side} className={`m-${side}`}>
              <span className="sr-only">{side} margin</span>
              <input type="number" min={0} max={80} step={0.5} value={page.marginsMm[side]} aria-label={`${side} margin in millimetres`} title={`${side[0]!.toUpperCase()}${side.slice(1)} margin`}
                onChange={(e) => update((d) => { d.page.marginsMm[side] = Number(e.target.value); return d; })} />
            </label>
          ))}
          <span className="margins-page" aria-hidden />
        </div>
        <p className="hint">Left and right margins can also be dragged on the ruler.</p>
        <label className="check"><input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} /> Show margin guides</label>
      </PanelSection>
      <PanelSection title="Page numbers">
        <Field label="Numerals">
          <select value={page.numbering.style} onChange={(e) => update((d) => { d.page.numbering.style = e.target.value as "none" | "arabic" | "tibetan"; return d; })}>
            <option value="tibetan">Tibetan digits ༡ ༢ ༣</option>
            <option value="arabic">Arabic digits 1 2 3</option>
            <option value="none">None</option>
          </select>
        </Field>
      </PanelSection>
    </>
  );
}

export function useFindings(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => checkDocument(e.state.doc),
    equalityFn: (a, b) => !!b && a.length === b.length && a.every((f, i) => f.from === b[i]!.from && f.code === b[i]!.code),
  });
}

export function ChecksPanel({ editor }: { editor: Editor }) {
  const findings = useFindings(editor);
  return (
    <PanelSection title="Text check">
      <p className="hint">Finds character sequences that fonts cannot draw correctly. Nothing is changed automatically.</p>
      {findings.length === 0 && <p className="all-clear">No problems found.</p>}
      <ul className="findings">
        {findings.slice(0, 100).map((f, i) => (
          <li key={i} className={f.severity}>
            <button type="button" onClick={() => editor.chain().focus().setTextSelection({ from: f.from, to: f.to }).scrollIntoView().run()}>
              <span className="glyph" lang="bo">{f.text.trim() ? f.text : "␣"}</span>
              <span className="hex">{f.hex}</span>
              <span className="msg">{f.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </PanelSection>
  );
}
