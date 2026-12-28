import { describe, expect, test } from "bun:test";
import corpus from "../../../corpus/corpus.json";
import {
  classify,
  clusters,
  count,
  fromTibetanDigits,
  isStorageForm,
  normalizeForStorage,
  syllables,
  toTibetanDigits,
  validateTibetan,
} from "./index";

describe("normalization policy", () => {
  test("NFC equals NFD across the whole Tibetan block", () => {
    for (let cp = 0x0f00; cp <= 0x0fff; cp++) {
      const s = String.fromCodePoint(cp);
      expect(s.normalize("NFC")).toBe(s.normalize("NFD"));
    }
  });

  test("decomposes discouraged precomposed vowels and reports it", () => {
    const r = normalizeForStorage("\u0F40\u0F73");
    expect(r.text).toBe("\u0F40\u0F71\u0F72");
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]!.beforeHex).toBe("U+0F40 U+0F73");
  });

  test("puts a-chung before vowel (canonical order) and reports it", () => {
    const r = normalizeForStorage("\u0F40\u0F72\u0F71");
    expect(r.text).toBe("\u0F40\u0F71\u0F72");
    expect(r.changed).toBe(true);
  });

  test("keeps the non-breaking tsheg (NFKC would destroy it)", () => {
    const r = normalizeForStorage("\u0F40\u0F0C\u0F41");
    expect(r.changed).toBe(false);
    expect("\u0F0C".normalize("NFKC")).toBe("\u0F0B"); // the reason NFKC is banned
  });

  test("does not reorder a vowel typed before a subjoined letter", () => {
    // Subjoined letters have ccc=0, so normalization cannot fix this; validation must flag it.
    expect(normalizeForStorage("\u0F40\u0F72\u0FB1").changed).toBe(false);
  });

  test("every verse/mantra in the corpus is already in storage form", () => {
    for (const e of corpus.entries) expect({ id: e.id, ok: isStorageForm(e.text) }).toEqual({ id: e.id, ok: true });
  });
});

describe("validation", () => {
  test("well-formed corpus text has no errors", () => {
    for (const e of corpus.entries) {
      const errors = validateTibetan(e.text).filter((f) => f.severity === "error");
      expect({ id: e.id, errors }).toEqual({ id: e.id, errors: [] });
    }
  });

  test.each(corpus.malformed.map((m) => [m.id, m] as const))("%s is flagged", (_id, m) => {
    const codes = validateTibetan(m.text).map((f) => f.code);
    for (const c of m.expect) expect(codes).toContain(c);
  });

  test("Latin with combining diacritics is not flagged", () => {
    expect(validateTibetan("Avalokites\u0301vara ma\u0323n\u0323i")).toEqual([]);
  });
});

describe("segmentation", () => {
  test("a stack is one cursor position (grapheme cluster)", () => {
    expect(clusters("བསྒྲུབས")).toEqual(["བ", "སྒྲུ", "བ", "ས"]);
    expect(clusters("ཧཱུྃ")).toEqual(["ཧཱུྃ"]);
    expect(clusters("ཨཱཿ")).toEqual(["ཨཱཿ"]); // visarga is a spacing mark, still in the cluster
  });

  test("syllables split on tsheg, shad and space", () => {
    expect(syllables("ཀུ་ཟུ་ཟང་པོ་ལ།").map((s) => s.text)).toEqual(["ཀུ", "ཟུ", "ཟང", "པོ", "ལ"]);
  });

  test("counts mixed text", () => {
    const c = count("The syllable བསྒྲུབས (bsgrubs).");
    expect(c.syllables).toBe(1);
    expect(c.latinWords).toBe(3);
  });

  test("classify", () => {
    expect(classify(0x0f0b)).toBe("tsheg");
    expect(classify(0x0f0d)).toBe("shad");
    expect(classify(0x0fb2)).toBe("subjoined");
    expect(classify(0x0041)).toBe("other");
  });
});

test("Tibetan digits round-trip", () => {
  expect(toTibetanDigits(2026)).toBe("༢༠༢༦");
  expect(fromTibetanDigits("༡༠༨")).toBe(108);
});

test("Tibetan number words (unverified forms, pinned)", async () => {
  const { toTibetanNumberWords } = await import("./numerals");
  expect(toTibetanNumberWords(1)).toBe("གཅིག");
  expect(toTibetanNumberWords(15)).toBe("བཅོ་ལྔ");
  expect(toTibetanNumberWords(20)).toBe("ཉི་ཤུ");
  expect(toTibetanNumberWords(43)).toBe("ཞེ་གསུམ"); // matches TibetDoc's "Back of Folio 43" margin convention
  expect(toTibetanNumberWords(100)).toBe("བརྒྱ");
  expect(toTibetanNumberWords(101)).toBe("བརྒྱ་དང་གཅིག");
  expect(() => toTibetanNumberWords(0)).toThrow();
  for (let i = 1; i <= 999; i++) expect(toTibetanNumberWords(i).normalize("NFC")).toBe(toTibetanNumberWords(i));
});

test("spelling: native syllables pass, malformed ones are flagged, Sanskrit is skipped", async () => {
  const { checkSyllable, checkSpelling } = await import("./spell");
  const good = "བསྒྲུབས འབྲུག རྫོང ཁ དཔལ བཀྲ ཤིས སྐྱབས མཆོད བརྒྱུད དབྱངས གཡུ དགའི ཀྱི བའོ ལའང ཡིན འདི མིའི ཆོས ཞེས སངས རྒྱས བྱང ཆུབ སེམས དཔའ ཐམས ཅད མཁྱེན གསོལ འདེབས བླ མ རིན པོ ཆེ ཞྭ གྲྭ སྤྲུལ སྒྲོལ ལྷ ལྗོངས བརླབས བཟླས དམིགས རྒྱལ ཡོད མེད ཨིན བཞུགས སྐུ གསུང ཐུགས ཀླུ ཟླ རླུང སློབ བཀག སྟོང སྨྲ ལྟ རྟ ཕྲིན བརྟན".split(" ");
  for (const w of good) expect([w, checkSyllable(w)]).toEqual([w, { ok: true }]);
  const bad = ["ཀཀཀཀ", "ཀིུ", "སྒྲྐ", "གཀ", "ཀཔ", "དངཔ", "ཀགའི", "ཀྲྐ"];
  for (const w of bad) expect([w, "ok" in checkSyllable(w) && (checkSyllable(w) as { ok: boolean }).ok]).toEqual([w, false]);
  for (const w of ["པདྨ", "བཛྲ", "སིདྡྷི", "ཧཱུྃ", "ཨོཾ", "ཀྵ"]) expect([w, checkSyllable(w)]).toEqual([w, { skipped: true }]);
  const issues = checkSpelling("བཀྲ་ཤིས་ཀཀཀཀ། hello", (s) => s === "ཤིས");
  expect(issues.map((i) => [i.syllable, i.offset])).toEqual([["ཀཀཀཀ", 8]]);
});
