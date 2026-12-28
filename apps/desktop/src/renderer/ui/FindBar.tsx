/** Find and replace bar over the page (Write view). */
import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { clearFind, findState, replaceAll, replaceCurrent, setQuery, step } from "../editor/find";
import { tip } from "./chrome";

export function FindBar({ editor, replace, onClose, onReplaceToggle }: { editor: Editor; replace: boolean; onClose: () => void; onReplaceToggle: (v: boolean) => void }) {
  const [query, setQ] = useState(() => {
    const { from, to } = editor.state.selection;
    const sel = editor.state.doc.textBetween(from, to, " ");
    return sel.length > 0 && sel.length < 200 ? sel : "";
  });
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const s = useEditorState({ editor, selector: ({ editor: e }) => { const f = findState(e.state); return { n: f.matches.length, i: f.current }; } });

  useEffect(() => { input.current?.focus(); input.current?.select(); }, [replace]);
  useEffect(() => { setQuery(editor.view, query, matchCase); setDone(null); }, [editor, query, matchCase]);
  useEffect(() => () => clearFind(editor.view), [editor]);

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); editor.commands.focus(); }
    if (e.key === "Enter") { e.preventDefault(); step(editor.view, e.shiftKey ? -1 : 1); }
  };
  return (
    <div className="find-bar" role="search" aria-label="Find and replace" onKeyDown={keys}>
      <div className="find-row">
        <button type="button" className="find-toggle" aria-label={replace ? "Hide replace" : "Show replace"} title={replace ? "Hide replace" : "Replace"}
          onClick={() => onReplaceToggle(!replace)}><ChevronDown size={14} className={replace ? "" : "turned"} /></button>
        <input ref={input} lang="bo" placeholder="Find in document" aria-label="Find" value={query} onChange={(e) => setQ(e.target.value)} />
        <span className="find-count" aria-live="polite">{query ? (s.n ? `${s.i + 1} of ${s.n}` : "No results") : ""}</span>
        <button type="button" className="find-btn" aria-pressed={matchCase} title="Match case (Latin text)" onClick={() => setMatchCase(!matchCase)}>Aa</button>
        <button type="button" className="find-btn" disabled={!s.n} title={tip("Previous", "Mod+Shift+G")} aria-label="Previous match" onClick={() => step(editor.view, -1)}><ChevronUp size={15} /></button>
        <button type="button" className="find-btn" disabled={!s.n} title={tip("Next", "Mod+G")} aria-label="Next match" onClick={() => step(editor.view, 1)}><ChevronDown size={15} /></button>
        <button type="button" className="find-btn" title="Close (Esc)" aria-label="Close find" onClick={() => { onClose(); editor.commands.focus(); }}><X size={15} /></button>
      </div>
      {replace && (
        <div className="find-row">
          <span className="find-toggle-space" />
          <input lang="bo" placeholder="Replace with" aria-label="Replace with" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
          <button type="button" className="btn small" disabled={!s.n} onClick={() => { replaceCurrent(editor.view, replacement); setDone(null); }}>Replace</button>
          <button type="button" className="btn small" disabled={!s.n} onClick={() => { const n = replaceAll(editor.view, replacement); setDone(`Replaced ${n}. Undo with ${tip("", "Mod+Z").replace(/[()]/g, "").trim()}.`); }}>Replace All</button>
        </div>
      )}
      {done && <div className="find-done">{done}</div>}
    </div>
  );
}
