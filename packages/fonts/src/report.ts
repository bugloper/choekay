/** bun run corpus:report — font × corpus shaping matrix (markdown). */
import corpus from "../../../corpus/corpus.json";
import { toHex } from "@choekay/text";
import { checkText, missingTibetan } from "./coverage";
import { fontEntries, loadBundled } from "./manifest";

const tib = fontEntries.filter((f) => f.scripts.includes("Tibt"));
const fonts = await Promise.all(tib.map(loadBundled));
const lines: string[] = ["# Font × corpus shaping report", "", `| entry | ${fonts.map((f) => f.id).join(" | ")} |`, `|---|${fonts.map(() => "---").join("|")}|`];
const details: string[] = [];
for (const e of corpus.entries.filter((e) => e.lang !== "sa-Latn")) {
  const cells = fonts.map((f) => {
    const r = checkText(f, e.text);
    if (r.ok) return "ok";
    const bits = [r.unmapped.length && `${r.unmapped.length} unmapped`, r.notdef && `${r.notdef} tofu`, r.dottedCircles && `${r.dottedCircles} ◌`].filter(Boolean);
    // pinpoint the failing token
    for (const tok of e.text.split(/[\s\u0F0B\u0F0D]+/u).filter(Boolean)) {
      const t = checkText(f, tok);
      if (!t.ok) details.push(`- **${f.id}** / ${e.id}: \`${tok}\` (${toHex(tok)}) → ${t.glyphs.map((g) => g.name).join(" ")}`);
    }
    return bits.join(", ");
  });
  lines.push(`| ${e.id} | ${cells.join(" | ")} |`);
}
lines.push("", "## Failing tokens", "", ...(details.length ? details : ["none"]), "", "## Unmapped Tibetan-block code points", "");
for (const f of fonts) {
  const m = missingTibetan(f);
  lines.push(`- **${f.id}**: ${m.length} — ${m.map((c) => c.toString(16).toUpperCase()).join(" ")}`);
}
console.log(lines.join("\n"));
