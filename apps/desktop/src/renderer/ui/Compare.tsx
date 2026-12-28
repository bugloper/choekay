/**
 * Compare two versions of a document: an earlier version (from history) or
 * another person's copy. In merge mode each change can be taken over.
 */
import { useMemo, useState } from "react";
import { GitCompare, X } from "lucide-react";
import { applyChanges, blockText, diffDocuments, type Block, type BlockChange, type ChoekayDocument } from "@choekay/format";

export function CompareModal({ current, other, otherLabel, merge, onApply, onClose }: {
  current: ChoekayDocument; other: ChoekayDocument; otherLabel: string; merge: boolean;
  /** Merge: the new body. History: restore the whole version. */
  onApply: (body: Block[] | null) => void;
  onClose: () => void;
}) {
  const changes = useMemo(() => diffDocuments(current, other), [current, other]);
  const count = changes.filter((c) => c.kind !== "same").length;
  const [take, setTake] = useState<boolean[]>(() => Array(count).fill(false));
  let k = -1;
  const rows: React.ReactNode[] = [];
  let sameRun = 0;
  const flushSame = (key: string) => {
    if (sameRun) rows.push(<div key={key} className="cmp-same">{sameRun} unchanged paragraph{sameRun === 1 ? "" : "s"}</div>);
    sameRun = 0;
  };
  changes.forEach((c, i) => {
    if (c.kind === "same") { sameRun++; return; }
    flushSame(`s${i}`);
    const idx = ++k;
    rows.push(
      <div key={i} className={`cmp-change ${c.kind}`}>
        <div className="cmp-kind">{c.kind === "changed" ? "Changed" : c.kind === "removed" ? `Not in ${otherLabel}` : `Only in ${otherLabel}`}</div>
        <div className="cmp-text" lang={current.metadata.language}><ChangeText c={c} /></div>
        {merge && (
          <label className="cmp-take">
            <input type="checkbox" checked={take[idx] ?? false} onChange={(e) => setTake((t) => t.map((v, j) => (j === idx ? e.target.checked : v)))} />
            {c.kind === "removed" ? "Remove it" : c.kind === "added" ? "Add it" : "Take this change"}
          </label>
        )}
      </div>,
    );
  });
  flushSame("end");
  const taken = take.filter(Boolean).length;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Compare documents">
      <div className="modal compare">
        <header className="modal-head">
          <GitCompare size={16} />
          <span className="modal-title">Compare with {otherLabel}</span>
          <span className="muted">{count === 0 ? "No differences" : `${count} difference${count === 1 ? "" : "s"}`}</span>
          <button type="button" className="notice-close" aria-label="Close" onClick={onClose}><X size={15} /></button>
        </header>
        <div className="cmp-legend"><del>removed</del> <ins>added</ins> — shown as changes from the open document to {otherLabel}.</div>
        <div className="cmp-body">{rows}</div>
        <footer className="modal-foot">
          {merge ? (
            <>
              <button type="button" className="btn small" disabled={!count} onClick={() => setTake(Array(count).fill(true))}>Select All</button>
              <button type="button" className="btn small" disabled={!taken} onClick={() => setTake(Array(count).fill(false))}>Select None</button>
              <span className="spacer" />
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
              <button type="button" className="btn primary" disabled={!taken} onClick={() => onApply(applyChanges(changes, take))}>Apply {taken || ""} Change{taken === 1 ? "" : "s"}</button>
            </>
          ) : (
            <>
              <span className="spacer" />
              <button type="button" className="btn" onClick={onClose}>Close</button>
              <button type="button" className="btn primary" disabled={!count} onClick={() => onApply(null)}>Restore This Version</button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

function ChangeText({ c }: { c: BlockChange }) {
  if (c.kind === "changed") return <>{c.parts.map((p, i) => (p.kind === "same" ? <span key={i}>{p.text}</span> : p.kind === "added" ? <ins key={i}>{p.text}</ins> : <del key={i}>{p.text}</del>))}</>;
  if (c.kind === "removed") return <del>{blockText(c.a)}</del>;
  if (c.kind === "added") return <ins>{blockText(c.b)}</ins>;
  return null;
}
