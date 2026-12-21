/**
 * Normalization policy (see docs/adr/0004-normalization-policy.md).
 *
 * - Storage form is NFC. In the Tibetan block NFC equals NFD, because every
 *   precomposed Tibetan character is a composition exclusion, so this only
 *   ever decomposes (U+0F43 → U+0F42 U+0FB7, U+0F73 → U+0F71 U+0F72 …) and puts
 *   marks into canonical order. The result is canonically equivalent:
 *   the same text, by definition, in one spelling.
 * - NFKC/NFKD are never applied to document text: NFKC turns the
 *   non-breaking tsheg U+0F0C into the ordinary tsheg U+0F0B, which
 *   changes line breaking.
 * - Every change is reported, never silent.
 */

import { toHex } from "./chars";

export interface NormalizationChange {
  /** UTF-16 offset of the changed run in the input. */
  offset: number;
  before: string;
  after: string;
  beforeHex: string;
  afterHex: string;
}

export interface NormalizationResult {
  text: string;
  changed: boolean;
  changes: NormalizationChange[];
}

/**
 * Normalize to the storage form and report exactly which runs changed.
 * Runs are split at characters that are their own NFC and start a new
 * cluster, so a report names the smallest changed spans.
 */
export function normalizeForStorage(input: string): NormalizationResult {
  const text = input.normalize("NFC");
  if (text === input) return { text, changed: false, changes: [] };

  const changes: NormalizationChange[] = [];
  // Segment on grapheme clusters: normalization never crosses a cluster
  // boundary for Tibetan, so cluster-wise comparison is exact.
  const seg = new Intl.Segmenter("und", { granularity: "grapheme" });
  for (const { segment, index } of seg.segment(input)) {
    const n = segment.normalize("NFC");
    if (n !== segment) {
      changes.push({
        offset: index,
        before: segment,
        after: n,
        beforeHex: toHex(segment),
        afterHex: toHex(n),
      });
    }
  }
  return { text, changed: true, changes };
}

export function isStorageForm(s: string): boolean {
  return s.normalize("NFC") === s;
}
