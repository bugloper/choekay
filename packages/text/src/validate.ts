/**
 * Structural checks on Tibetan/Dzongkha text. These find sequences that no
 * font can render correctly (the shaper inserts a dotted circle) and code
 * points the standard discourages. They never change the text: a finding is
 * shown to a human, who decides.
 *
 * Only orthography-independent Unicode structure is checked here. Spelling
 * (is this a valid Dzongkha syllable?) is a dictionary question and belongs
 * to the proofreading module.
 */

import { classify, DISCOURAGED, isUnassignedTibetan, toHex } from "./chars";

export type Severity = "error" | "warning" | "info";

export interface Finding {
  code: string;
  severity: Severity;
  /** UTF-16 offset and length of the offending code point(s). */
  offset: number;
  length: number;
  text: string;
  hex: string;
  message: string;
}

const INVISIBLES: ReadonlyMap<number, string> = new Map([
  [0x200c, "ZERO WIDTH NON-JOINER"],
  [0x200d, "ZERO WIDTH JOINER"],
  [0xfeff, "BYTE ORDER MARK / ZERO WIDTH NO-BREAK SPACE"],
  [0x00ad, "SOFT HYPHEN"],
  [0x2060, "WORD JOINER"],
]);

/** Characters often typed where a Tibetan character was meant. */
const LOOKALIKES: ReadonlyMap<number, string> = new Map([
  [0x0964, "DEVANAGARI DANDA used instead of TIBETAN MARK SHAD U+0F0D"],
  [0x007c, "VERTICAL LINE used instead of TIBETAN MARK SHAD U+0F0D"],
  [0x00b7, "MIDDLE DOT used instead of TIBETAN MARK INTERSYLLABIC TSHEG U+0F0B"],
  [0x2022, "BULLET used instead of TIBETAN MARK INTERSYLLABIC TSHEG U+0F0B"],
]);

export function validateTibetan(text: string): Finding[] {
  const findings: Finding[] = [];
  const add = (
    code: string,
    severity: Severity,
    offset: number,
    s: string,
    message: string,
  ) =>
    findings.push({
      code,
      severity,
      offset,
      length: s.length,
      text: s,
      hex: toHex(s),
      message,
    });

  // State of the current written stack (orthographic cluster).
  let hasBase = false;
  let baseIsTibetan = false;
  let seenAchung = false;
  let vowels: number[] = [];
  let prevTibetanContext = false;
  // A combining mark after a space is Unicode's way of citing the sign on its
  // own (e.g. in a grammar lesson: "the vowel ི"); shapers render it without a
  // dotted circle. Anywhere else an unattached mark is an error.
  let afterSpace = false;

  let offset = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const cls = classify(cp);

    if (cp >= 0x0f00 && cp <= 0x0fff && isUnassignedTibetan(cp)) {
      add("unassigned", "error", offset, ch, "Unassigned code point in the Tibetan block.");
    }
    const disc = DISCOURAGED.get(cp);
    if (disc) add("discouraged", "warning", offset, ch, `Discouraged code point: ${disc}.`);

    const inv = INVISIBLES.get(cp);
    if (inv) add("invisible", "warning", offset, ch, `Invisible formatting character ${inv}.`);

    const look = LOOKALIKES.get(cp);
    if (look && prevTibetanContext) add("lookalike", "warning", offset, ch, `Possible look-alike: ${look}.`);

    switch (cls) {
      case "consonant":
        hasBase = true;
        baseIsTibetan = true;
        seenAchung = false;
        vowels = [];
        break;
      case "subjoined":
        if (!hasBase && afterSpace) {
          add("isolated-mark", "warning", offset, ch, "Subjoined letter standing alone after a space. Correct only when citing the letter itself.");
        } else if (!hasBase) {
          add("orphan-mark", "error", offset, ch, "Subjoined letter with no head letter before it; fonts will show a dotted circle.");
        } else if (!baseIsTibetan) {
          add("mixed-script", "error", offset, ch, "Subjoined Tibetan letter attached to a non-Tibetan character.");
        } else if (vowels.length > 0 || seenAchung) {
          add(
            "mark-order",
            "error",
            offset,
            ch,
            "Subjoined letter typed after a vowel sign. In Unicode the whole stack comes first, then the vowel; fonts will show a dotted circle.",
          );
        }
        break;
      case "achung":
      case "vowel":
      case "mark":
        if (!hasBase && afterSpace) {
          add("isolated-mark", "warning", offset, ch, "Sign standing alone after a space. Correct only when citing the sign itself.");
        } else if (!hasBase) {
          add("orphan-mark", "error", offset, ch, "Combining sign with no letter before it; fonts will show a dotted circle.");
        } else if (!baseIsTibetan) {
          add("mixed-script", "error", offset, ch, "Tibetan combining sign attached to a non-Tibetan character.");
        } else if (cls === "achung") {
          if (seenAchung) add("duplicate-mark", "warning", offset, ch, "A-chung (U+0F71) appears twice on one stack.");
          seenAchung = true;
        } else if (cls === "vowel") {
          if (vowels.includes(cp)) {
            add("duplicate-mark", "warning", offset, ch, "The same vowel sign appears twice on one stack (often a typing slip).");
          } else if (vowels.length > 0) {
            add(
              "multiple-vowels",
              "info",
              offset,
              ch,
              "More than one vowel sign on one stack. This occurs in some Sanskrit and abbreviated writing; please confirm.",
            );
          }
          vowels.push(cp);
        }
        break;
      default:
        // A space, punctuation, digit or non-Tibetan base ends the stack.
        hasBase = cls === "other" && !/\s/u.test(ch) && !isCombiningOther(cp);
        baseIsTibetan = false;
        seenAchung = false;
        vowels = [];
    }

    afterSpace = /\s/u.test(ch) || (afterSpace && !hasBase && cls !== "other");
    if (cls !== "other") prevTibetanContext = true;
    else if (!/\s/u.test(ch) && !LOOKALIKES.has(cp)) prevTibetanContext = false;

    offset += ch.length;
  }
  return findings;
}

/** Non-Tibetan combining marks (e.g. Latin diacritics) keep a non-Tibetan base alive. */
function isCombiningOther(cp: number): boolean {
  return /\p{M}/u.test(String.fromCodePoint(cp));
}
