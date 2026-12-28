/**
 * Spelling check for Dzongkha and Tibetan: syllable structure.
 *
 * A native syllable is built as
 *   [prefix] [superscript] root [subscripts] [vowel] [suffix [second suffix]] [particle]
 * with fixed rules for which letters may fill each position (the
 * traditional orthography: sngon 'jug, mgo can, 'dogs can, rjes 'jug, yang 'jug).
 * This module checks a syllable against those rules. It does not know
 * whether a correctly built syllable is an actual word (that needs a word
 * list), and it skips syllables written with Sanskrit-only letters or
 * signs (mantras, transliterated names), which follow other rules.
 *
 * The rules here are the common textbook rules; they still have to be
 * reviewed by a Lopon (docs/research/lopon-review.md).
 */

const set = (s: string) => new Set(Array.from(s));
const sub = (c: string) => String.fromCodePoint(c.codePointAt(0)! + 0x50);

const NATIVE = set("ཀཁགངཅཆཇཉཏཐདནཔཕབམཙཚཛཝཞཟའཡརལཤསཧཨ");
/** Superscript letter → roots it can stand on. */
const SUPER: Record<string, Set<string>> = {
  "ར": set("ཀགངཇཉཏདནབམཙཛ"),
  "ལ": set("ཀགངཅཇཏདཔབཧ"),
  "ས": set("ཀགངཉཏདནཔབམཙ"),
};
/** Superscript + root that also take a subscript: superscript → subscript → roots. */
const SUPER_SUB: Record<string, Record<string, Set<string>>> = {
  "ར": { [sub("ཡ")]: set("ཀགམ") },
  "ས": { [sub("ཡ")]: set("ཀགཔབམ"), [sub("ར")]: set("ཀགནཔབམ") },
};
/** Subscript (subjoined form) → roots it can stand under. */
const SUBSCRIPT: Record<string, Set<string>> = {
  [sub("ཡ")]: set("ཀཁགཔཕབམཧ"),
  [sub("ར")]: set("ཀཁགཏཐདནཔཕབམསཧ"),
  [sub("ལ")]: set("ཀགབཟརས"),
};
const WAZUR = "\u0FAD";
/** Roots that take wa-zur (alone or after a ya/ra subscript). */
const WAZUR_ROOTS = set("ཀཁགཅཉཏདཙཚཞཟརལཤསཧཕ");
/** Prefix → roots it can precede (bare roots). */
const PREFIX: Record<string, Set<string>> = {
  "ག": set("ཅཉཏདནཙཞཟཡཤས"),
  "ད": set("ཀགངཔབམ"),
  "བ": set("ཀགཅཏདཙཞཟཤས"),
  "མ": set("ཁགངཆཇཉཐདནཚཛ"),
  "འ": set("ཁགཆཇཐདཕབཚཛ"),
};
/** Prefix → subscripted roots it can precede, as root + subscript. */
const PREFIX_SUB: Record<string, Set<string>> = {
  "ད": new Set(["ཀྱ", "གྱ", "པྱ", "བྱ", "མྱ", "ཀྲ", "གྲ", "པྲ", "བྲ"]),
  "བ": new Set(["ཀྱ", "གྱ", "ཀྲ", "གྲ", "ཀླ", "ཟླ", "རླ", "སླ"]),
  "མ": new Set(["ཁྱ", "གྱ", "ཁྲ", "གྲ"]),
  "འ": new Set(["ཁྱ", "གྱ", "ཕྱ", "བྱ", "ཁྲ", "གྲ", "དྲ", "ཕྲ", "བྲ"]),
};
const SUFFIX = set("གངདནབམའརལས");
const VOWELS = set("\u0F72\u0F74\u0F7A\u0F7C");

/**
 * Letters and signs used only for Sanskrit (and other loan) spelling:
 * a-chung, long and vocalic vowels, anusvara/visarga and their variants,
 * the reversed i, retroflex and aspirated voiced letters, ksa, fixed-form
 * letters and the virama.
 */
const SANSKRIT = /[\u0F71\u0F73\u0F75-\u0F79\u0F7B\u0F7D-\u0F7F\u0F80-\u0F84\u0F86\u0F87\u0F43\u0F4A-\u0F4E\u0F52\u0F57\u0F5C\u0F69\u0F6A-\u0F6C\u0FB5\u0F93\u0F9A-\u0F9E\u0FA2\u0FA7\u0FAC\u0FB9\u0FBA-\u0FBC\u0F39\u0F35\u0F37]/u;

/**
 * Stacks found only in Sanskrit spelling (Padma, Vajra, Siddhi, Indra, …).
 * A syllable with one of them is treated as Sanskrit and not checked.
 */
const SANSKRIT_STACKS = new Set([
  "དྨ", "ཛྲ", "དྡ", "ཏྟ", "ནྡ", "ནྟ", "ཧྣ", "ཧྨ", "ཧྭ", "སྭ", "ཤྭ", "ཛྙ", "ཀྟ", "པྟ", "མྦ", "མྤ", "ཉྫ", "ཉྩ", "ངྐ", "ངྒ",
  "ཏྱ", "དྱ", "ནྱ", "ཤྲ", "ཤྩ", "ཏྨ", "ཏྣ", "དྷ", "ཀྐ", "ཀྨ", "ལླ", "ཙྪ", "ཛྫ", "ཉྪ", "པྤ", "བྦ", "མྨ", "ནྣ",
  "ཡྱ", "རྱ", "ལྱ", "ཤྱ", "སྱ", "ཧྱ", "ཀྭ", "གྭ", "ཏྭ", "དྭ", "ནྭ", "ཙྭ", "བྷ",
]);

interface Stack {
  base: string;
  subs: string[];
  vowel: string | null;
  vowels: number;
}

export type SyllableCheck = { ok: true } | { ok: false; reason: string } | { skipped: true };

function stacks(s: string): Stack[] | string {
  const out: Stack[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x0f40 && cp <= 0x0f6c) out.push({ base: ch, subs: [], vowel: null, vowels: 0 });
    else if (cp >= 0x0f90 && cp <= 0x0fbc) {
      const last = out[out.length - 1];
      if (!last) return "starts with a subjoined letter";
      if (last.vowel) return "letter subjoined after a vowel sign";
      last.subs.push(ch);
    } else if (VOWELS.has(ch)) {
      const last = out[out.length - 1];
      if (!last) return "starts with a vowel sign";
      last.vowel = ch;
      last.vowels++;
    } else return `unexpected character U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
  }
  return out;
}

/** Is this stack (without its vowel) a correctly built native stack? Returns its root letter. */
function stackRoot(st: Stack): string | null {
  if (!NATIVE.has(st.base)) return null;
  let subs = st.subs;
  let wazur = false;
  if (subs[subs.length - 1] === WAZUR) {
    wazur = true;
    subs = subs.slice(0, -1);
  }
  let root: string;
  if (subs.length === 0) root = st.base;
  else if (SUPER[st.base] && SUPER[st.base]!.has(base(subs[0]!))) {
    // superscript + root (+ subscript)
    root = base(subs[0]!);
    if (subs.length === 2 && !SUPER_SUB[st.base]?.[subs[1]!]?.has(root)) return null;
    if (subs.length > 2) return null;
  } else {
    root = st.base;
    if (subs.length > 1 || !SUBSCRIPT[subs[0]!]?.has(root)) return null;
  }
  if (wazur && !WAZUR_ROOTS.has(root)) return null;
  return root;
}
const base = (subjoined: string) => String.fromCodePoint(subjoined.codePointAt(0)! - 0x50);

function prefixAllowed(prefix: string, st: Stack, root: string): boolean {
  const subs = st.subs.filter((c) => c !== WAZUR);
  if (subs.length === 0) return PREFIX[prefix]?.has(root) ?? false;
  // Superscripted stacks take only the prefix ba.
  if (SUPER[st.base]?.has(base(subs[0]!))) return prefix === "བ";
  return PREFIX_SUB[prefix]?.has(st.base + subs[0]) ?? false;
}

const bare = (st: Stack) => st.subs.length === 0 && st.vowels === 0;

/** Suffixes and particles after the root stack. */
function tailOk(rest: Stack[]): boolean {
  let i = 0;
  // Particles written after the syllable: འི འོ འུ (a-chung with a vowel), འམ, འང.
  const particleAt = (k: number) => {
    const t = rest[k];
    if (!t || t.base !== "འ" || t.subs.length) return 0;
    if (t.vowels === 1 && k === rest.length - 1) return 1;
    const n = rest[k + 1];
    if (t.vowels === 0 && n && bare(n) && (n.base === "མ" || n.base === "ང") && k + 2 === rest.length) return 2;
    return 0;
  };
  if (rest.length === 0) return true;
  if (particleAt(0)) return true;
  if (!bare(rest[0]!) || !SUFFIX.has(rest[0]!.base)) return false;
  const s1 = rest[0]!.base;
  i = 1;
  if (i === rest.length) return true;
  if (particleAt(i) && s1 !== "འ") return false; // e.g. ཀགའི: no particle after a consonant suffix
  const s2 = rest[i]!;
  if (!bare(s2)) return false;
  if (s2.base === "ས" && "གངབམ".includes(s1)) return i + 1 === rest.length;
  if (s2.base === "ད" && "ནརལ".includes(s1)) return i + 1 === rest.length;
  return false;
}

/** Check one Tibetan syllable (without tsheg or shad). */
export function checkSyllable(syl: string): SyllableCheck {
  if (SANSKRIT.test(syl)) return { skipped: true };
  const st = stacks(syl);
  if (typeof st === "string") return { ok: false, reason: st };
  if (st.length === 0) return { skipped: true };
  // Stacks whose first two letters form a Sanskrit-only conjunct.
  if (st.some((s) => s.subs.length && SANSKRIT_STACKS.has(s.base + s.subs[0]))) return { skipped: true };
  if (st.some((s) => s.vowels > 1)) return { ok: false, reason: "two vowel signs on one letter" };
  // Try: no prefix, or the first letter as prefix.
  for (const p of [0, 1]) {
    if (p === 1 && (st.length < 2 || !bare(st[0]!) || !PREFIX[st[0]!.base])) continue;
    const main = st[p]!;
    const root = stackRoot(main);
    if (!root) continue;
    if (p === 1 && !prefixAllowed(st[0]!.base, main, root)) continue;
    if (tailOk(st.slice(p + 1))) return { ok: true };
  }
  // Explain the most likely problem.
  if (st.some((s) => s.subs.length && !stackRoot(s))) return { ok: false, reason: "these letters do not stack in native spelling" };
  if (st.length > 1 && st.slice(1).some((s) => s.vowels && s.base !== "འ")) return { ok: false, reason: "vowel sign on a letter that cannot carry it" };
  return { ok: false, reason: "prefix, root and suffix letters do not combine this way" };
}

export interface SpellingIssue {
  offset: number;
  length: number;
  syllable: string;
  reason: string;
}

/** Unusual syllables in a text (Tibetan script only; other text is ignored). */
export function checkSpelling(text: string, ignore?: (syllable: string) => boolean): SpellingIssue[] {
  const out: SpellingIssue[] = [];
  const re = /[\u0F40-\u0FBC]+/gu;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const syl = m[0];
    if (ignore?.(syl)) continue;
    const r = checkSyllable(syl);
    if ("ok" in r && !r.ok) out.push({ offset: m.index, length: syl.length, syllable: syl, reason: r.reason });
  }
  return out;
}
