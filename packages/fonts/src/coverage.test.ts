import { beforeAll, describe, expect, test } from "bun:test";
import corpus from "../../../corpus/corpus.json";
import { validateTibetan } from "@choekay/text";
import { checkText, type LoadedFont } from "./coverage";
import { fontEntries, loadBundled } from "./manifest";

/**
 * Known, reviewed shortcomings of bundled fonts. A new failure that is not
 * listed here fails the build; a listed failure that disappears also fails,
 * so this list cannot go stale.
 */
const KNOWN_ISSUES: Record<string, string[]> = {
  // Jomolhari does not support fixed-form RA (U+0F6A) heading a stack.
  jomolhari: ["\u0F6A\u0F90", "\u0F6A\u0F92"],
  "noto-serif-tibetan": [],
};

const tibetanFonts = fontEntries.filter((f) => f.scripts.includes("Tibt"));
const loaded = new Map<string, LoadedFont>();
beforeAll(async () => {
  for (const e of tibetanFonts) loaded.set(e.id, await loadBundled(e));
});

const tokens = (s: string) => s.split(/[\s\u0F0B\u0F0D]+/u).filter(Boolean);

describe.each(tibetanFonts.map((f) => [f.id]))("%s", (id) => {
  test("shapes every corpus token without tofu or dotted circles, except known issues", () => {
    const failing = new Set<string>();
    for (const e of corpus.entries.filter((e) => e.lang !== "sa-Latn"))
      for (const t of tokens(e.text)) if (!checkText(loaded.get(id)!, t).ok) failing.add(t);
    expect([...failing].sort()).toEqual([...KNOWN_ISSUES[id]!].sort());
  });

  test("agrees with the corpus on which malformed sequences the shaper exposes", () => {
    // Where the shaper shows no dotted circle (e.g. a vowel typed after a tsheg is
    // silently stacked on the tsheg) a malformed text *looks* acceptable; that is
    // why validation cannot be delegated to rendering.
    for (const m of corpus.malformed) {
      if (!("shaperShowsDottedCircle" in m)) continue;
      const circles = checkText(loaded.get(id)!, m.text).dottedCircles > 0;
      const want = m.shaperShowsDottedCircle as boolean | Record<string, boolean>;
      const expected = typeof want === "boolean" ? want : want[id];
      expect({ id: m.id, circles }).toEqual({ id: m.id, circles: expected! });
    }
  });

  test("renders the canonically reordered and unordered a-chung + i identically", () => {
    const f = loaded.get(id)!;
    const a = checkText(f, "\u0F40\u0F71\u0F72").glyphs.map((g) => g.gid);
    const b = checkText(f, "\u0F40\u0F72\u0F71").glyphs.map((g) => g.gid);
    expect(b).toEqual(a);
  });
});
