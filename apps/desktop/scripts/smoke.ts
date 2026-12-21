/**
 * Smoke test of a packaged app on the current OS: renders the sample
 * document and a pecha layout to PDF with the packaged executable's headless
 * --render mode, and checks that
 *   - every font loaded, and only bundled fonts drew glyphs (no OS fallback),
 *   - the PDF has exactly the pages the layout planned.
 * Needs no external tools, so it runs on Windows, macOS and Linux CI.
 *
 *   bun scripts/smoke.ts [path/to/executable]   (default: the unpacked build in release/)
 */
import { $ } from "bun";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import fontsManifest from "../../../fonts/fonts.json";
import { defaultPechaLayout } from "@choekay/format";
import { renderDocumentHtml, renderPechaHtml, type FontSource } from "@choekay/render";
import { paginationDocument, sampleDocument } from "./sample-doc";

const root = join(import.meta.dir, "..");
const out = join(root, "out", "smoke");
await mkdir(out, { recursive: true });

function defaultExecutable(): string {
  const r = join(root, "release");
  const candidates = {
    win32: [join(r, "win-unpacked", "Choekay.exe"), join(r, "win-arm64-unpacked", "Choekay.exe")],
    darwin: [join(r, "mac-arm64", "Choekay.app", "Contents", "MacOS", "Choekay"), join(r, "mac", "Choekay.app", "Contents", "MacOS", "Choekay")],
    linux: [join(r, "linux-unpacked", "choekay")],
  }[process.platform as "win32" | "darwin" | "linux"] ?? [];
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error(`no packaged app found; run "bun scripts/package.ts --dir" first (looked in ${candidates.join(", ")})`);
  return found;
}
const exe = Bun.argv[2] ?? defaultExecutable();

const fontsDir = join(root, "../../fonts");
const byId = new Map(fontsManifest.fonts.map((f) => [f.id, f]));
const url = (file: string) => pathToFileURL(join(fontsDir, file)).href;
const resolveFont = (ref: { family: string; id?: string }): FontSource[] => {
  const f = (ref.id && byId.get(ref.id)) || fontsManifest.fonts.find((x) => x.family === ref.family);
  if (!f) throw new Error(`font not bundled: ${ref.family}`);
  const faces: FontSource[] = [{ family: f.family, url: url(f.file), weight: "variable" in f && f.variable ? "100 900" : "400" }];
  if ("faces" in f && f.faces) {
    faces.push({ family: f.family, url: url(f.faces.bold), weight: "700" });
    faces.push({ family: f.family, url: url(f.faces.italic), style: "italic" });
  }
  return faces;
};
const bundled = new Set(fontsManifest.fonts.map((f) => f.family));

const pecha = paginationDocument();
pecha.pecha = defaultPechaLayout("ཚིག་བདུན་གསོལ་འདེབས།");
const jobs = {
  document: renderDocumentHtml(sampleDocument(), { resolveFont }),
  pagination: renderDocumentHtml(paginationDocument(), { resolveFont }),
  pecha: renderPechaHtml(pecha, pecha.pecha, { resolveFont }),
};

let failed = false;
const fail = (m: string) => { failed = true; console.error(`✗ ${m}`); };
console.log(`smoke test: ${exe} on ${process.platform}-${process.arch}`);
for (const [name, html] of Object.entries(jobs)) {
  const htmlPath = join(out, `${name}.html`);
  const pdfPath = join(out, `${name}.pdf`);
  await writeFile(htmlPath, html, "utf8");
  // CI runners cannot use Chromium's setuid sandbox helper from an unpacked build.
  const extra = process.platform === "linux" ? ["--no-sandbox"] : [];
  const r = await $`${exe} ${extra} --render ${htmlPath} ${pdfPath}`.nothrow().quiet();
  const line = r.stdout.toString().trim().split("\n").find((l) => l.startsWith("{"));
  if (r.exitCode !== 0 || !line) {
    fail(`${name}: render exited ${r.exitCode}\n${r.stderr.toString()}`);
    continue;
  }
  const res = JSON.parse(line) as {
    fontsFailed: string[]; platformFonts: { familyName: string; isCustomFont: boolean; glyphCount: number }[];
    layout?: { pages: number; oversized: string[] }; pdfPages: number;
  };
  const used = res.platformFonts.map((f) => `${f.familyName} (${f.glyphCount})`).join(", ");
  if (res.fontsFailed.length) fail(`${name}: fonts failed to load: ${res.fontsFailed.join(", ")}`);
  const foreign = res.platformFonts.filter((f) => !f.isCustomFont || !bundled.has(f.familyName));
  if (foreign.length) fail(`${name}: OS fonts drew glyphs: ${foreign.map((f) => f.familyName).join(", ")}`);
  if (!res.layout) fail(`${name}: layout did not report`);
  else if (res.layout.pages !== res.pdfPages) fail(`${name}: layout planned ${res.layout.pages} pages, PDF has ${res.pdfPages}`);
  else if (res.layout.oversized.length) fail(`${name}: oversized: ${res.layout.oversized.join("; ")}`);
  if (!failed) console.log(`✓ ${name}: ${res.pdfPages} page(s); fonts: ${used}`);
}
if (failed) process.exit(1);
console.log(`PDFs in ${out}`);
