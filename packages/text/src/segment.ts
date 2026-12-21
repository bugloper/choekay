/**
 * Segmentation.
 *
 * - Clusters (one written stack, the unit the cursor moves over) are
 *   Unicode extended grapheme clusters. Subjoined letters, vowel signs and
 *   marks are Grapheme_Extend / SpacingMark, so ICU (and therefore Intl and
 *   Chromium) already keep a whole stack together.
 * - Syllables are delimited by tsheg, shad and whitespace. This is the
 *   traditional counting unit for Tibetan and Dzongkha. Splitting text into
 *   *words* needs a dictionary and is out of scope for this module.
 */

import { classify } from "./chars";

const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });

export function clusters(text: string): string[] {
  return Array.from(graphemes.segment(text), (s) => s.segment);
}

export interface Syllable {
  text: string;
  offset: number;
}

/** Tibetan syllables (runs of Tibetan letters and their signs). */
export function syllables(text: string): Syllable[] {
  const out: Syllable[] = [];
  let start = -1;
  let offset = 0;
  for (const ch of text) {
    const c = classify(ch.codePointAt(0)!);
    const inSyllable =
      c === "consonant" || c === "subjoined" || c === "achung" || c === "vowel" || c === "mark";
    if (inSyllable && start < 0) start = offset;
    if (!inSyllable && start >= 0) {
      out.push({ text: text.slice(start, offset), offset: start });
      start = -1;
    }
    offset += ch.length;
  }
  if (start >= 0) out.push({ text: text.slice(start), offset: start });
  return out;
}

export interface TextCounts {
  /** Tibetan syllables. */
  syllables: number;
  /** Words in non-Tibetan text (whitespace-delimited runs with letters). */
  latinWords: number;
  /** User-perceived characters (grapheme clusters), excluding whitespace. */
  clusters: number;
  /** Unicode code points, including whitespace. */
  codePoints: number;
}

export function count(text: string): TextCounts {
  let codePointCount = 0;
  for (const _ of text) codePointCount++;
  const nonTibetan = text.replace(/[\u0F00-\u0FFF]+/gu, " ");
  return {
    syllables: syllables(text).length,
    latinWords: nonTibetan.split(/\s+/u).filter((w) => /\p{L}/u.test(w)).length,
    clusters: clusters(text).filter((c) => !/^\s+$/u.test(c)).length,
    codePoints: codePointCount,
  };
}
