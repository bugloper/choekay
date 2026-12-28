/** Spelling list and version history panes. */
import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import type { ChoekayDocument, Version } from "@choekay/format";
import { addToDictionary, dictionaryWords, onDictionaryChange, removeFromDictionary, spellingIssues } from "../editor/spell";
import { PanelSection } from "./chrome";

export function useSpelling(editor: Editor | null, docLang: string, enabled: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => { const off = onDictionaryChange(() => setTick((t) => t + 1)); return () => { off(); }; }, []);
  return useEditorState({
    editor,
    selector: ({ editor: e }) => (e && enabled ? spellingIssues(e.state.doc, docLang) : []),
    equalityFn: (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x.from === b[i]!.from && x.syllable === b[i]!.syllable),
  }) ?? [];
}

export function SpellingPanel({ editor, docLang, enabled, setEnabled }: { editor: Editor; docLang: string; enabled: boolean; setEnabled: (v: boolean) => void }) {
  const issues = useSpelling(editor, docLang, enabled);
  const [showDict, setShowDict] = useState(false);
  const words = dictionaryWords();
  // One row per distinct syllable, with how often it occurs.
  const groups = new Map<string, { first: number; n: number; reason: string }>();
  for (const i of issues) {
    const g = groups.get(i.syllable);
    if (g) g.n++;
    else groups.set(i.syllable, { first: i.from, n: 1, reason: i.reason });
  }
  const goTo = (from: number, syl: string) => {
    editor.chain().focus().command(({ tr }) => { tr.setSelection(TextSelection.create(tr.doc, from, from + syl.length)).scrollIntoView(); return true; }).run();
  };
  return (
    <PanelSection title="Spelling">
      <label className="check"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Underline unusual Dzongkha and Tibetan syllables</label>
      <p className="hint">Checks how each syllable is built (prefix, superscript, root, subscript, suffix). It does not know whether a word exists. Mantras and Sanskrit are not checked. These rules still have to be reviewed by a Lopon.</p>
      {enabled && (groups.size === 0
        ? <p className="empty-note">No unusual syllables.</p>
        : (
          <ul className="findings spelling">
            {Array.from(groups, ([syl, g]) => (
              <li key={syl}>
                <button type="button" className="finding-go" onClick={() => goTo(g.first, syl)} title={g.reason}>
                  <span lang="bo" className="spell-syl">{syl}</span>
                  <span className="muted small">{g.n > 1 ? `${g.n}× · ` : ""}{g.reason}</span>
                </button>
                <button type="button" className="link small" onClick={() => addToDictionary(syl)}>Add to dictionary</button>
              </li>
            ))}
          </ul>
        ))}
      <button type="button" className="link small" onClick={() => setShowDict(!showDict)}>{showDict ? "Hide" : "Show"} my dictionary ({words.length})</button>
      {showDict && (
        <ul className="dict-list">
          {words.length === 0 && <li className="muted small">Empty. Syllables you add are accepted in every document on this computer.</li>}
          {words.map((w) => <li key={w}><span lang="bo">{w}</span><button type="button" className="link small" onClick={() => removeFromDictionary(w)}>Remove</button></li>)}
        </ul>
      )}
    </PanelSection>
  );
}

export function HistoryPanel({ history, saved, onCompare, onLabel }: {
  history: Version[]; saved: boolean;
  onCompare: (v: Version) => void; onLabel: (id: string, label: string) => void;
}) {
  const list = [...history].reverse();
  return (
    <PanelSection title="Version history">
      <p className="hint">Each save keeps a version inside the file (up to 50). Compare a version with the open document, or restore it.{!saved && " Save the document to keep the current state as a version."}</p>
      {list.length === 0 ? <p className="empty-note">No versions yet. Save the document to keep the first one.</p> : (
        <ul className="versions">
          {list.map((v, i) => (
            <li key={v.id}>
              <div className="version-time">{new Date(v.savedAt).toLocaleString()}{i === 0 && <span className="muted small"> · latest</span>}</div>
              <input className="version-label" placeholder="Name this version" aria-label="Version name" value={v.label ?? ""} onChange={(e) => onLabel(v.id, e.target.value)} />
              <div className="version-meta muted small">{v.document.metadata.title} · {words(v.document)}</div>
              <button type="button" className="btn small" onClick={() => onCompare(v)}>Compare…</button>
            </li>
          ))}
        </ul>
      )}
    </PanelSection>
  );
}

const words = (d: ChoekayDocument) => `${d.body.length} block${d.body.length === 1 ? "" : "s"}`;
