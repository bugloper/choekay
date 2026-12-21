/**
 * Tibetan-block (U+0F00–U+0FFF) character classification.
 *
 * Classes follow the Unicode Character Database (General_Category,
 * Canonical_Combining_Class) and The Unicode Standard ch. 13.4 "Tibetan".
 * Dzongkha uses the same block; nothing here is language-specific.
 */

export type TibetanClass =
  | "consonant" // base letters that can head a stack
  | "subjoined" // U+0F90–U+0FBC: stack members below a base
  | "achung" // U+0F71 vowel sign AA (a-chung), sits under the stack
  | "vowel" // dependent vowel signs
  | "mark" // other combining / spacing marks attached to a cluster
  | "tsheg" // syllable delimiter U+0F0B / U+0F0C
  | "shad" // clause/verse delimiters
  | "punct" // other punctuation, head marks, ornaments
  | "digit"
  | "symbol"
  | "other"; // not Tibetan

export const TSHEG = "\u0F0B";
export const TSHEG_NONBREAKING = "\u0F0C";
export const SHAD = "\u0F0D";
export const DOTTED_CIRCLE = 0x25cc;

const inRange = (cp: number, lo: number, hi: number) => cp >= lo && cp <= hi;

/** Unassigned code points inside the Tibetan block (Unicode 15.1). */
export function isUnassignedTibetan(cp: number): boolean {
  return (
    cp === 0x0f48 ||
    inRange(cp, 0x0f6d, 0x0f70) ||
    cp === 0x0f98 ||
    cp === 0x0fbd ||
    cp === 0x0fcd ||
    inRange(cp, 0x0fdb, 0x0fff)
  );
}

export function isTibetan(cp: number): boolean {
  return inRange(cp, 0x0f00, 0x0fff) && !isUnassignedTibetan(cp);
}

export function classify(cp: number): TibetanClass {
  if (!isTibetan(cp)) return "other";
  if (cp === 0x0f0b || cp === 0x0f0c) return "tsheg";
  if (inRange(cp, 0x0f0d, 0x0f12) || cp === 0x0f14) return "shad";
  if (inRange(cp, 0x0f40, 0x0f6c)) return "consonant";
  // Head letters (lce tsa can, mchu can, gru can rjes bzhag …) take subjoined letters.
  if (inRange(cp, 0x0f88, 0x0f8c)) return "consonant";
  if (inRange(cp, 0x0f8d, 0x0fbc)) return "subjoined";
  if (cp === 0x0f71) return "achung";
  if (inRange(cp, 0x0f72, 0x0f7d) || cp === 0x0f80 || cp === 0x0f81) return "vowel";
  if (
    cp === 0x0f7e ||
    cp === 0x0f7f ||
    inRange(cp, 0x0f82, 0x0f84) ||
    cp === 0x0f86 ||
    cp === 0x0f87 ||
    cp === 0x0f18 ||
    cp === 0x0f19 ||
    cp === 0x0f35 ||
    cp === 0x0f37 ||
    cp === 0x0f39 ||
    cp === 0x0f3e ||
    cp === 0x0f3f ||
    cp === 0x0fc6
  )
    return "mark";
  if (inRange(cp, 0x0f20, 0x0f33)) return "digit";
  if (
    inRange(cp, 0x0f01, 0x0f0a) ||
    cp === 0x0f13 ||
    inRange(cp, 0x0f3a, 0x0f3d) ||
    inRange(cp, 0x0fd0, 0x0fd4) ||
    cp === 0x0fd9 ||
    cp === 0x0fda ||
    cp === 0x0f85
  )
    return "punct";
  return "symbol";
}

/** Anything that must follow a base inside one written stack. */
export function isCombining(cp: number): boolean {
  const c = classify(cp);
  return c === "subjoined" || c === "achung" || c === "vowel" || c === "mark";
}

/**
 * Code points the Unicode Standard says not to use. The first three have
 * canonical decompositions (NFC removes them); the last two are deprecated
 * and only have compatibility decompositions, so NFC keeps them.
 */
export const DISCOURAGED: ReadonlyMap<number, string> = new Map([
  [0x0f73, "TIBETAN VOWEL SIGN II: use U+0F71 U+0F72"],
  [0x0f75, "TIBETAN VOWEL SIGN UU: use U+0F71 U+0F74"],
  [0x0f81, "TIBETAN VOWEL SIGN REVERSED II: use U+0F71 U+0F80"],
  [0x0f77, "TIBETAN VOWEL SIGN VOCALIC RR (deprecated): use U+0FB2 U+0F81"],
  [0x0f79, "TIBETAN VOWEL SIGN VOCALIC LL (deprecated): use U+0FB3 U+0F81"],
]);

export function codePoints(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) out.push(ch.codePointAt(0)!);
  return out;
}

export function toHex(s: string): string {
  return codePoints(s)
    .map((c) => "U+" + c.toString(16).toUpperCase().padStart(4, "0"))
    .join(" ");
}
