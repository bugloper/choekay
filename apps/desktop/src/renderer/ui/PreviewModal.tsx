import { useEffect, useMemo } from "react";
import type { PdfOutcome } from "../../shared/api";

/** Shows the real PDF (same file Export would write) and the font preflight. */
export function PreviewModal({ outcome, onClose }: { outcome: PdfOutcome; onClose: () => void }) {
  const url = useMemo(() => {
    const bytes = Uint8Array.from(atob(outcome.pdfBase64 ?? ""), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  }, [outcome]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal" role="dialog" aria-label="Print preview">
      <div className="modal-head">
        <strong>Print preview</strong>
        <span className={outcome.ok ? "ok" : "warn"}>
          {outcome.ok ? "Preflight passed: chosen fonts only, and pages exactly as laid out." : "Preflight problem: see the details on the right."}
        </span>
        <button onClick={onClose}>Close</button>
      </div>
      <div className="modal-body">
        <iframe src={url} title="PDF preview" />
        <aside>
          <h3>Fonts in this PDF</h3>
          <ul className="preflight">
            {outcome.fonts.map((f) => (
              <li key={f.familyName} className={f.allowed ? "ok" : "warn"}>
                <strong>{f.familyName}</strong> — {f.glyphCount} glyphs {f.allowed ? "✓" : "✗ system fallback"}
                {!f.allowed && f.samples.length > 0 && <div className="small" lang="bo">e.g. {f.samples.join(" / ")}</div>}
              </li>
            ))}
          </ul>
          <h3>Pages</h3>
          <p className={outcome.pages.planned === undefined || outcome.pages.planned === outcome.pages.inPdf ? "ok" : "warn"}>
            {outcome.pages.inPdf} page(s){outcome.pages.planned !== undefined && outcome.pages.planned !== outcome.pages.inPdf ? ` — layout planned ${outcome.pages.planned}: a page overflowed` : ""}
          </p>
          {outcome.pages.oversized.length > 0 && <p className="warn">{outcome.pages.oversized.length} block(s) are taller than a page and cannot be split (headings, mantras, colophons, or a single verse line).</p>}
          {outcome.fontsFailed.length > 0 && <p className="warn">Fonts that failed to load: {outcome.fontsFailed.join(", ")}</p>}
          <p className="muted small">This preview is the exported PDF itself, rendered by the same engine that draws the editor.</p>
        </aside>
      </div>
    </div>
  );
}
