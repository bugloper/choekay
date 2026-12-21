/** Tibetan digits U+0F20–U+0F29, used for page and folio numbers. */
export function toTibetanDigits(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`not a non-negative integer: ${n}`);
  return String(n).replace(/[0-9]/g, (d) => String.fromCodePoint(0x0f20 + Number(d)));
}

export function fromTibetanDigits(s: string): number {
  if (!/^[\u0F20-\u0F29]+$/u.test(s)) throw new RangeError(`not Tibetan digits: ${s}`);
  return Number(s.replace(/[\u0F20-\u0F29]/gu, (d) => String(d.codePointAt(0)! - 0x0f20)));
}

/**
 * Number in Tibetan words, 1–999, in the short forms commonly written in
 * pecha margins (e.g. 21 ཉེར་གཅིག, 43 ཞེ་གསུམ, 101 བརྒྱ་དང་གཅིག).
 *
 * [ASSUMPTION — to be verified by a Lopon: the connector forms, whether
 * 21–29 should be ཉེར་ or ཉི་ཤུ་རྩ་, and the form used above 100. Until then
 * the application offers this only as an explicitly unverified option.]
 */
export const NUMBER_WORDS_VERIFIED = false;

const UNITS = ["", "གཅིག", "གཉིས", "གསུམ", "བཞི", "ལྔ", "དྲུག", "བདུན", "བརྒྱད", "དགུ"];
const TEENS = ["བཅུ", "བཅུ་གཅིག", "བཅུ་གཉིས", "བཅུ་གསུམ", "བཅུ་བཞི", "བཅོ་ལྔ", "བཅུ་དྲུག", "བཅུ་བདུན", "བཅོ་བརྒྱད", "བཅུ་དགུ"];
const TENS = ["", "", "ཉི་ཤུ", "སུམ་ཅུ", "བཞི་བཅུ", "ལྔ་བཅུ", "དྲུག་ཅུ", "བདུན་ཅུ", "བརྒྱད་ཅུ", "དགུ་བཅུ"];
const CONNECT = ["", "", "ཉེར", "སོ", "ཞེ", "ང", "རེ", "དོན", "གྱ", "གོ"];
const HUNDREDS = ["", "བརྒྱ", "ཉིས་བརྒྱ", "སུམ་བརྒྱ", "བཞི་བརྒྱ", "ལྔ་བརྒྱ", "དྲུག་བརྒྱ", "བདུན་བརྒྱ", "བརྒྱད་བརྒྱ", "དགུ་བརྒྱ"];

function below100(n: number): string {
  if (n < 10) return UNITS[n]!;
  if (n < 20) return TEENS[n - 10]!;
  const t = Math.floor(n / 10);
  const u = n % 10;
  return u === 0 ? TENS[t]! : `${CONNECT[t]}་${UNITS[u]}`;
}

export function toTibetanNumberWords(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999) throw new RangeError(`supported range is 1–999: ${n}`);
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) return below100(rest);
  return rest === 0 ? HUNDREDS[h]! : `${HUNDREDS[h]}་དང་${below100(rest)}`;
}
