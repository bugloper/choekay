import { useMemo, useState } from "react";
import { FileSearch, X } from "lucide-react";
import corpus from "../../../../../corpus/corpus.json";
import { fontFaceCss, fontRules, type FontSource } from "@choekay/render";
import { toHex, validateTibetan } from "@choekay/text";
import type { BundledFont, FontCheckReport } from "../../shared/api";
import { fontSources, useStyleSheet } from "../App";

/**
 * Typography Lab: the corpus in every font side by side, for review with a
 * Lopon, plus a coverage check for any font file the user brings.
 */
export function Lab({ fonts }: { fonts: BundledFont[] }) {
  const [size, setSize] = useState(22);
  const [lh, setLh] = useState(1.9);
  const [extra, setExtra] = useState<FontCheckReport[]>([]);
  const [inspect, setInspect] = useState<string>("");
  const [sample, setSample] = useState("");

  const columns = useMemo(() => {
    const latin = fonts.find((f) => f.id === "gentium-plus");
    const cols: { key: string; label: string; tib: FontSource[] }[] = fonts
      .filter((f) => f.scripts.includes("Tibt"))
      .map((f) => ({ key: f.id, label: f.family, tib: fontSources(fonts, { family: f.family, id: f.id }) }));
    for (const r of extra) cols.push({ key: r.url, label: `${r.family} (your file)`, tib: [{ family: r.family, url: r.url }] });
    return { cols, latin: latin ? fontSources(fonts, { family: latin.family, id: latin.id }) : [] };
  }, [fonts, extra]);

  const css = useMemo(
    () => columns.cols.map((c, i) => fontFaceCss(`Lab${i}`, { Tibt: c.tib, Latn: columns.latin }) + "\n" + fontRules(`Lab${i}`, ["Tibt", "Latn"], `.lab-col-${i}`, "bo")).join("\n"),
    [columns],
  );
  useStyleSheet(css);

  const entries = sample.trim()
    ? [{ id: "your-text", lang: "dz", title: "Your text", text: sample, status: "user", source: "" }, ...corpus.entries]
    : corpus.entries;

  return (
    <main className="lab">
      <div className="toolbar" role="toolbar" aria-label="Typography Lab">
        <label className="tb-range">Size <input type="range" min={10} max={48} value={size} onChange={(e) => setSize(Number(e.target.value))} /><output>{size} pt</output></label>
        <span className="tb-sep" aria-hidden />
        <label className="tb-range">Line spacing <input type="range" min={1} max={3} step={0.05} value={lh} onChange={(e) => setLh(Number(e.target.value))} /><output>{lh.toFixed(2)}</output></label>
        <span className="tb-sep" aria-hidden />
        <input className="tb-input sample" lang="dz" placeholder="Type or paste text to compare in every font…" value={sample} onChange={(e) => setSample(e.target.value)} />
        <span className="tb-spacer" />
        <button type="button" className="tb-btn with-label" onClick={async () => { const r = await window.choekay.checkFontFile(); if (r) setExtra((x) => [...x, r]); }}>
          <FileSearch size={16} strokeWidth={1.75} aria-hidden /> Check a font file…
        </button>
      </div>
      <div className="lab-scroll">
      <p className="lab-intro">Every reference text in every bundled font, side by side, for review with a Lopon. Click a cell to see its code points.</p>

      {extra.map((r) => (
        <div key={r.url} className="font-report">
          <h3>{r.family} — coverage against the corpus</h3>
          <p className="small">{r.missingTibetan.length} Tibetan-block code points not mapped{r.missingTibetan.length ? `: ${r.missingTibetan.join(" ")}` : ""}</p>
          <ul>{r.rows.map((row) => <li key={row.entryId} className={row.ok ? "ok" : "warn"}>{row.entryId}: {row.ok ? "ok" : row.problems.join("; ")}</li>)}</ul>
        </div>
      ))}

      <table className="lab-grid">
        <thead><tr><th>Text</th>{columns.cols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <th>
                <div>{e.title}</div>
                <div className="muted small">{e.id} · {e.lang} · <span className={e.status === "unverified" ? "warn" : ""}>{e.status}</span></div>
              </th>
              {columns.cols.map((c, i) => (
                <td key={c.key} className={`lab-col-${i}`} lang={e.lang} style={{ fontSize: `${size}pt`, lineHeight: lh }}
                  onClick={() => setInspect(e.text)}>{e.text}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      {inspect && (
        <div className="inspector" role="dialog" aria-label="Code points">
          <div className="inspector-head"><h3>Code points</h3><button type="button" className="notice-close" aria-label="Close" title="Close" onClick={() => setInspect("")}><X size={15} aria-hidden /></button></div>
          <p lang="bo" className="big">{inspect}</p>
          <code>{toHex(inspect)}</code>
          <ul>{validateTibetan(inspect).map((f, i) => <li key={i} className={f.severity}>{f.hex}: {f.message}</li>)}</ul>
        </div>
      )}
    </main>
  );
}
