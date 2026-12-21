/** Tibetan digits U+0F20–U+0F29, used for page and folio numbers. */
export function toTibetanDigits(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`not a non-negative integer: ${n}`);
  return String(n).replace(/[0-9]/g, (d) => String.fromCodePoint(0x0f20 + Number(d)));
}

export function fromTibetanDigits(s: string): number {
  if (!/^[\u0F20-\u0F29]+$/u.test(s)) throw new RangeError(`not Tibetan digits: ${s}`);
  return Number(s.replace(/[\u0F20-\u0F29]/gu, (d) => String(d.codePointAt(0)! - 0x0f20)));
}
