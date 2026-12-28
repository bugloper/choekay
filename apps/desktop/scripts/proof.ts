/**
 * Typography proof: renders the corpus with every bundled Tibetan font and a
 * sample structured document through the real export path (Electron →
 * Chromium → PDF), then checks the PDFs mechanically:
 *
 *   1. every font is embedded (pdffonts)
 *   2. text copied out of the PDF equals the source text (pdftotext)
 *
 * The visual check is for a human expert: open out/proof-specimen.pdf.
 *
 *   bun run proof            (from apps/desktop)
 */
import { $ } from "bun";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import corpus from "../../../corpus/corpus.json";
import fontsManifest from "../../../fonts/fonts.json";
import { defaultPechaLayout, plainText, type ChoekayDocument, type PechaLayout } from "@choekay/format";
import { paginationDocument, sampleDocument } from "./sample-doc";
import { fontFaceCss, fontRules, justifyScript, renderDocumentHtml, renderPechaHtml, type FontSource } from "@choekay/render";

const root = join(import.meta.dir, "..");
const out = join(root, "out");
const fontsDir = join(root, "../../fonts");
await mkdir(out, { recursive: true });

const fontUrl = (file: string) => pathToFileURL(join(fontsDir, file)).href;
const byId = new Map(fontsManifest.fonts.map((f) => [f.id, f]));
const resolveFont = (ref: { family: string; id?: string }): FontSource[] => {
  const f = (ref.id && byId.get(ref.id)) || fontsManifest.fonts.find((x) => x.family === ref.family);
  if (!f) throw new Error(`font not bundled: ${ref.family}`);
  const faces: FontSource[] = [{ family: f.family, url: fontUrl(f.file), weight: "variable" in f && f.variable ? "100 900" : "400" }];
  if ("faces" in f && f.faces) {
    faces.push({ family: f.family, url: fontUrl(f.faces.bold), weight: "700" });
    faces.push({ family: f.family, url: fontUrl(f.faces.italic), style: "italic" });
  }
  return faces;
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// ---------------------------------------------------------------- specimen
const tibetanFonts = fontsManifest.fonts.filter((f) => f.scripts.includes("Tibt"));
const latin = { family: "Gentium Plus", id: "gentium-plus" };
const entries = corpus.entries;
const prose = entries.filter((e) => e.kind === "prayer").map((e) => e.text).join(" ");

const sections = tibetanFonts.map((f, i) => {
  const role = `Specimen ${i}`;
  const css = fontFaceCss(role, { Tibt: resolveFont({ family: f.family, id: f.id }), Latn: resolveFont(latin) }) + "\n" + fontRules(role, ["Tibt", "Latn"], `.font-${i}`, "bo");
  const rows = entries
    .map((e) => `<div class="row"><div class="label">${esc(e.id)} · ${esc(e.lang)} · ${esc(e.status)}</div><p class="t" lang="${e.lang}">${esc(e.text)}</p></div>`)
    .join("");
  return {
    css,
    html: `<section class="font font-${i}">
  <h1>${esc(f.family)}</h1><div class="label">${esc(f.style)} · ${esc(f.license)} · ${esc(f.designer)}</div>
  ${rows}
  <h2>Justification (no spaces between syllables)</h2>
  <div class="cols">
    <div><div class="label">text-align: start</div><p class="box" lang="bo">${esc(prose)}</p></div>
    <div><div class="label">text-align: justify</div><p class="box" lang="bo" style="text-align:justify">${esc(prose)}</p></div>
    <div><div class="label">justify + text-justify: inter-character</div><p class="box" lang="bo" style="text-align:justify;text-justify:inter-character">${esc(prose)}</p></div>
    <div><div class="label">Choekay tsheg justification</div><p class="box" lang="bo" data-justify="tibetan">${esc(prose)}</p></div>
  </div>
  <h2>Sizes</h2>
  ${[10, 12, 14, 18, 24, 36].map((pt) => `<p style="font-size:${pt}pt;line-height:1.8;margin:0"><span class="label">${pt}pt</span> ${esc(entries[0]!.text)} ${esc(entries[5]!.text)}</p>`).join("")}
</section>`,
  };
});

const pechaFont = resolveFont({ family: "Jomolhari", id: "jomolhari" });
const pechaCss = fontFaceCss("Pecha", { Tibt: pechaFont });
const specimen = `<!DOCTYPE html><html lang="bo"><head><meta charset="utf-8"><title>Choekay typography proof</title><style>
${sections.map((s) => s.css).join("\n")}
${pechaCss}
${fontFaceCss("UI", { Latn: resolveFont(latin) })}
@page { size: A4; margin: 15mm; @bottom-center { content: "page " counter(page) " · " counter(page, tibetan); font-family: "UI Latn", "Pecha Tibt"; font-size: 9pt; } }
@page pecha { size: 520mm 95mm; margin: 8mm 12mm; @bottom-center { content: none; } }
body { margin: 0; width: 180mm; } /* = A4 content width, so screen layout (where justification is measured) equals print layout */
section.font { break-after: page; }
h1 { font-family: "UI Latn"; font-weight: normal; font-size: 20pt; margin: 0 0 2mm; }
h2 { font-family: "UI Latn"; font-weight: normal; font-size: 13pt; margin: 6mm 0 2mm; }
.label { font-family: "UI Latn"; font-size: 8pt; color: #666; }
.row { break-inside: avoid; margin-bottom: 3mm; border-bottom: 0.2pt solid #ddd; }
p.t { font-size: 18pt; line-height: 1.9; margin: 0; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; break-inside: avoid; }
p.box { font-size: 14pt; line-height: 1.9; margin: 0; border: 0.3pt solid #bbb; }
.pecha { page: pecha; font-family: "Pecha Tibt"; width: 496mm; height: 79mm; display: grid; grid-template-columns: 38mm 1fr 38mm; border: 1.2pt double #000; box-sizing: border-box; }
.pecha .margin { border-inline: 0.6pt solid #000; }
.pecha .margin:first-child { border-inline-start: 0; } .pecha .margin:last-child { border-inline-end: 0; }
.pecha .text { font-size: 19pt; line-height: 1.95; padding: 2mm 6mm; overflow: hidden; }
</style>${justifyScript()}</head><body>
${sections.map((s) => s.html).join("\n")}
<section class="pecha" lang="bo"><div class="margin"></div><div class="text" data-justify="tibetan">༄༅། །${esc(prose)}</div><div class="margin"></div></section>
</body></html>`;

// ---------------------------------------------------------------- structured document
const doc: ChoekayDocument = sampleDocument();
const docHtml = renderDocumentHtml(doc, { resolveFont });

// ---------------------------------------------------------------- render + verify
const electronBin = (await $`bun -e "console.log(require('electron'))"`.cwd(root).text()).trim();
let failed = false;
const results: Record<string, unknown> = {};

/** Remove whitespace and Tibetan/Arabic digits (page numbers sit between split text in extraction). */
const squash = (s: string, digits: boolean) => {
  const t = s.replace(/\s+/gu, "");
  return digits ? t.replace(/[\u0F20-\u0F29]/gu, "") : t;
};

async function renderAndCheck(name: string, html: string, expectedTexts: { id: string; text: string }[], opts: { fullText?: string; strip?: string[]; raw?: boolean } = {}) {
  const htmlPath = join(out, `${name}.html`);
  const pdfPath = join(out, `${name}.pdf`);
  await writeFile(htmlPath, html);
  const r = await $`${electronBin} . --render ${htmlPath} ${pdfPath} --png ${join(out, `${name}.png`)}`.cwd(root).quiet().nothrow();
  if (r.exitCode !== 0) throw new Error(`render failed: ${r.stderr}`);
  const meta = JSON.parse(r.stdout.toString().trim().split("\n").pop()!);
  const allowed = new Set(fontsManifest.fonts.map((f) => f.family));
  const foreign = (meta.platformFonts as { familyName: string; isCustomFont: boolean; glyphCount: number; samples: string[] }[]).filter(
    (f) => !f.isCustomFont || !allowed.has(f.familyName),
  );
  console.log(`\n${name}: fonts Chromium used: ${meta.platformFonts.map((f: { familyName: string; glyphCount: number }) => `${f.familyName} (${f.glyphCount} glyphs)`).join(", ")}`);
  if (foreign.length) {
    failed = true;
    for (const f of foreign) console.error(`✗ ${name}: OS fallback font ${f.familyName} drew ${f.glyphCount} glyphs, e.g. ${JSON.stringify(f.samples)}`);
  }
  if (meta.layout) {
    const ok = meta.layout.pages === meta.pdfPages && meta.layout.oversized.length === 0;
    console.log(`${ok ? "✓" : "✗"} ${name}: layout planned ${meta.layout.pages} page(s), PDF has ${meta.pdfPages}${meta.layout.oversized.length ? `, oversized blocks: ${meta.layout.oversized.join(", ")}` : ""}`);
    if (!ok) failed = true;
  }
  if (meta.fontsFailed.length) {
    failed = true;
    console.error(`✗ ${name}: fonts failed to load: ${meta.fontsFailed.join(", ")}`);
  }

  // 1. embedding
  const fonts = (await $`pdffonts ${pdfPath}`.text()).split("\n").slice(2).filter(Boolean);
  // pdffonts columns: name type encoding emb sub uni object ID
  const rows = fonts.map((l) => {
    const cols = l.trim().split(/\s+/);
    const n = cols.length;
    return { name: cols[0]!, emb: cols[n - 5], sub: cols[n - 4], uni: cols[n - 3] };
  });
  const bad = rows.filter((f) => f.emb !== "yes");
  const noUnicode = rows.filter((f) => f.uni !== "yes");
  console.log(`\n${name}.pdf fonts:`);
  for (const f of rows) console.log(`  ${f.emb === "yes" ? "✓" : "✗"} ${f.name}  embedded=${f.emb} subset=${f.sub} toUnicode=${f.uni}`);
  if (bad.length) failed = true;

  // 2. text extraction
  const extracted = (await $`pdftotext -enc UTF-8 ${pdfPath} -`.text()).replace(/\s+/gu, "");
  const report = expectedTexts.map(({ id, text }) => {
    const want = text.replace(/\s+/gu, "");
    if (extracted.includes(want)) return { id, ok: true };
    // longest prefix that matches, to locate the first divergence
    let lo = 0;
    while (lo < want.length && extracted.includes(want.slice(0, lo + 1))) lo++;
    return { id, ok: false, matchedChars: lo, of: want.length, divergesAt: want.slice(lo, lo + 6) };
  });
  if (opts.fullText !== undefined) {
    // Whole text, in order, exactly once: nothing lost or duplicated at page breaks.
    // raw: the PDF's drawing order. pdftotext's default reading order joins
    // side-by-side text columns line by line, which is not the text order.
    let raw = await (opts.raw ? $`pdftotext -raw -enc UTF-8 ${pdfPath} -` : $`pdftotext -enc UTF-8 ${pdfPath} -`).text();
    for (const x of opts.strip ?? []) raw = raw.replace(x, "");
    const all = squash(raw, true);
    const want = squash(opts.fullText, true);
    const same = all === want;
    console.log(`${same ? "✓" : "✗"} ${name}: full text extracted in order, exactly once (${want.length} chars)`);
    if (!same) {
      failed = true;
      let i = 0;
      while (i < want.length && all[i] === want[i]) i++;
      console.error(`  first difference at ${i}: want "${want.slice(i, i + 12)}" got "${all.slice(i, i + 12)}"`);
    }
  }
  console.log(`${name}.pdf text round-trip (pdftotext):`);
  for (const r of report) console.log(`  ${r.ok ? "✓" : "✗"} ${r.id}${r.ok ? "" : `  matched ${r.matchedChars}/${r.of}, diverges at "${r.divergesAt}" ${[...(r.divergesAt ?? "")].map((c) => c.codePointAt(0)!.toString(16)).join(" ")}`}`);
  results[name] = { fonts: rows, noUnicode: noUnicode.map((f) => f.name), text: report };
  return report;
}

await renderAndCheck("proof-specimen", specimen, entries.map((e) => ({ id: e.id, text: e.text })));
const docTexts = doc.body.flatMap((b) => {
  const one = { ...doc, body: [b] };
  const t = plainText(one);
  return t.trim() ? [{ id: `${b.type}:${b.id.slice(0, 8)}`, text: t }] : [];
});
await renderAndCheck("proof-document", docHtml, docTexts);
const pdoc = paginationDocument();
await renderAndCheck("proof-pagination", renderDocumentHtml(pdoc, { resolveFont }), [], { fullText: plainText(pdoc) });
// Pecha: the pagination document as traditional leaves.
const pechaLayout = { ...defaultPechaLayout("ཚིག་བདུན་གསོལ་འདེབས།"), marginLabel: { text: "", numbering: "digits" as const, direction: "bottom-to-top" as const } };
const pechaText = plainText(pdoc).replace(/\n/g, " ");
await renderAndCheck("proof-pecha", renderPechaHtml(pdoc, pechaLayout, { resolveFont }), [], {
  // The title side and the margin numbers are layout, not text: remove them before comparing.
  fullText: pechaText,
  strip: [pechaLayout.title.text],
});

// Pecha with designed sides: two boxes each side, an outer frame, the margin
// label between the frames, and an illustrated side (image | text | image | text | image).
// The image is a drawn test figure, not a real illustration.
const figure = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"><ellipse cx="30" cy="40" rx="27" ry="37" fill="none" stroke="#000"/><circle cx="30" cy="26" r="9" fill="none" stroke="#000"/><path d="M12 70 Q30 40 48 70Z" fill="none" stroke="#000"/></svg>').toString("base64")}`;
const designed: PechaLayout = structuredClone(pechaLayout);
const cols = (wide: number, narrow: number) => [
  { type: "box" as const, widthMm: wide }, { type: "box" as const, widthMm: narrow }, { type: "text" as const },
  { type: "box" as const, widthMm: narrow }, { type: "box" as const, widthMm: wide },
];
designed.columns = { title: cols(40, 12), opening: cols(40, 12), body: cols(40, 12) };
designed.outerFrame = { style: "single", gapMm: 6 };
designed.marginLabel.position = "margin";
designed.title.framed = false;
designed.title.lines = 1;
const captions = ["ལྷ་དང་པོ།", "ལྷ་གཉིས་པ།", "ལྷ་གསུམ་པ།"];
const img = (i: number) => ({ type: "image" as const, widthMm: 42, asset: `assets/fig${i}.svg`, caption: captions[i] });
designed.sideColumns = { "3": [img(0), { type: "box", widthMm: 8 }, { type: "text" }, img(1), { type: "box", widthMm: 8 }, { type: "text" }, { type: "box", widthMm: 8 }, img(2)] };
await renderAndCheck("proof-pecha-designed", renderPechaHtml(pdoc, designed, { resolveFont, images: { "assets/fig0.svg": figure, "assets/fig1.svg": figure, "assets/fig2.svg": figure } }), [], {
  fullText: pechaText,
  strip: [designed.title.text, ...captions],
  raw: true,
});

await writeFile(join(out, "proof-report.json"), JSON.stringify(results, null, 2));
console.log(`\nPDFs and screenshots in ${out}`);
if (failed) process.exit(1);
