/**
 * Import a text file (Unicode or Wylie) or report on a Word file that could
 * not be imported. Wylie (EWTS) is converted with BDRC's jsewts.
 */
import { useMemo, useState } from "react";
import { FileInput, X } from "lucide-react";
import jsewts from "jsewts";
import { emptyDocument, newId, type ChoekayDocument, type LanguageTag } from "@choekay/format";

export type ImportPending =
  | { kind: "text"; name: string; text: string }
  | { kind: "legacy"; name: string; fonts: { font: string; chars: number }[] };

/** Convert Wylie to Tibetan Unicode, line by line; returns the warnings jsewts reports. */
function fromWylie(text: string): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  const out = text.split(/\r?\n/).map((line) => (line.trim() ? (jsewts.fromWylie(line, undefined, warnings) as string) : line)).join("\n");
  return { text: out, warnings };
}

export function textToDocument(text: string, title: string, language: LanguageTag): ChoekayDocument {
  const doc = emptyDocument(title, language);
  const lines = text.normalize("NFC").split(/\r?\n/).map((l) => l.replace(/\s+$/u, "")).filter((l) => l.trim());
  if (lines.length) doc.body = lines.map((l) => ({ type: "paragraph" as const, id: newId(), content: [{ type: "text" as const, text: l }] }));
  return doc;
}

export function ImportDialog({ pending, onImport, onClose }: { pending: ImportPending; onImport: (doc: ChoekayDocument, note: string) => void; onClose: () => void }) {
  const [encoding, setEncoding] = useState<"unicode" | "wylie">(() => (pending.kind === "text" && !/[\u0F00-\u0FFF]/u.test(pending.text) ? "wylie" : "unicode"));
  const converted = useMemo(() => {
    if (pending.kind !== "text") return null;
    return encoding === "wylie" ? fromWylie(pending.text) : { text: pending.text, warnings: [] };
  }, [pending, encoding]);
  const preview = converted?.text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 12).join("\n") ?? "";
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Import">
      <div className="modal import">
        <header className="modal-head">
          <FileInput size={16} />
          <span className="modal-title">Import “{pending.name}”</span>
          <button type="button" className="notice-close" aria-label="Close" onClick={onClose}><X size={15} /></button>
        </header>
        {pending.kind === "legacy" ? (
          <div className="import-body">
            <p><strong>This Word document uses legacy (non-Unicode) Tibetan fonts.</strong> Text in these fonts is stored as Latin letters that only look Tibetan in that font, so it cannot be read as Tibetan:</p>
            <ul>{pending.fonts.map((f) => <li key={f.font}>{f.font} — {f.chars.toLocaleString()} characters</li>)}</ul>
            <p>Choekay cannot convert these fonts yet, so nothing was imported. Converting them needs each font’s character table, checked against real documents.</p>
          </div>
        ) : (
          <div className="import-body">
            <fieldset className="import-enc">
              <legend>The text is written in</legend>
              <label className="check"><input type="radio" name="enc" checked={encoding === "unicode"} onChange={() => setEncoding("unicode")} /> Unicode (Tibetan script)</label>
              <label className="check"><input type="radio" name="enc" checked={encoding === "wylie"} onChange={() => setEncoding("wylie")} /> Wylie (EWTS), converted to Tibetan script</label>
            </fieldset>
            <div className="import-preview-label">Preview (first lines; each line becomes a paragraph)</div>
            <pre className="import-preview" lang="bo">{preview || "(empty)"}</pre>
            {converted && converted.warnings.length > 0 && (
              <div className="notice-inline warn">
                {converted.warnings.length} part{converted.warnings.length === 1 ? "" : "s"} could not be converted and were kept as written, e.g.: {converted.warnings.slice(0, 3).join("; ")}
              </div>
            )}
          </div>
        )}
        <footer className="modal-foot">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{pending.kind === "legacy" ? "Close" : "Cancel"}</button>
          {pending.kind === "text" && converted && (
            <button type="button" className="btn primary" onClick={() => onImport(textToDocument(converted.text, pending.name, "dz"),
              encoding === "wylie" ? `Imported from Wylie${converted.warnings.length ? ` (${converted.warnings.length} parts kept as written)` : ""}` : "Imported")}>Import</button>
          )}
        </footer>
      </div>
    </div>
  );
}
