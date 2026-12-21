/**
 * Per-script font assignment.
 *
 * Each script gets its own CSS family ("<role> Tibt", "<role> Latn"),
 * restricted by unicode-range to that script, and text uses a chain of those
 * families. The order of the chain depends on the language of the text, so
 * shared characters (spaces, digits) come from the main script's font.
 *
 * Why not one family with several unicode-range faces: Chromium first picks
 * the faces whose weight/style descriptors best match, and only then looks at
 * unicode-range. When the Tibetan font is regular-only and the Latin font has
 * a bold face, bold Tibetan matched only the Latin bold face and fell through
 * to an OS font (Kailasa on macOS), silently, in the PDF. With one family per
 * script, each family is matched on its own and missing weights are
 * synthesized from the chosen font instead.
 */

export interface FontSource {
  family: string;
  /** URL the renderer can load (file://, app://, data:). */
  url: string;
  weight?: string; // "400", or "100 900" for variable fonts
  style?: "normal" | "italic";
}

/** Characters shared between scripts that the main script's font should supply. */
const SHARED = "U+0020, U+00A0, U+200B-200D, U+2060";

export const SCRIPT_RANGES: Record<string, string> = {
  // Tibetan block plus the dotted circle the shaper may insert.
  Tibt: `U+0F00-0FFF, U+25CC, ${SHARED}`,
  // Latin, IPA, combining diacritics, Latin Extended Additional (IAST), punctuation, symbols.
  Latn: `U+0000-024F, U+0250-02FF, U+0300-036F, U+1E00-1EFF, U+2000-206F, U+20A0-20CF, U+2100-214F, U+25CC`,
};

/** Languages whose text is primarily Tibetan script. */
export const TIBETAN_LANGS = ["bo", "dz", "sa-Tibt", "xsr", "lbj"];

export const familyName = (role: string, script: string) => `${role} ${script}`;

export function fontFaceCss(role: string, byScript: Record<string, FontSource[]>): string {
  const rules: string[] = [];
  for (const [script, sources] of Object.entries(byScript)) {
    const range = SCRIPT_RANGES[script];
    for (const s of sources) {
      rules.push(
        `@font-face { font-family: "${familyName(role, script)}"; src: url("${s.url}"); font-weight: ${s.weight ?? "400"}; font-style: ${s.style ?? "normal"};${range ? ` unicode-range: ${range};` : ""} font-display: block; }`,
      );
    }
  }
  return rules.join("\n");
}

/** font-family value with `first` script's family first. */
export function fontStack(role: string, scripts: string[], first: string): string {
  const ordered = [first, ...scripts.filter((s) => s !== first)];
  return ordered.map((s) => `"${familyName(role, s)}"`).join(", ");
}

/**
 * CSS that applies the role's families to `selector`, Tibetan-first for
 * Tibetan-script languages and Latin-first otherwise.
 */
export function fontRules(role: string, scripts: string[], selector: string, defaultLang: string): string {
  const tibFirst = fontStack(role, scripts, "Tibt");
  const latFirst = fontStack(role, scripts, "Latn");
  const isTib = TIBETAN_LANGS.some((l) => defaultLang === l || defaultLang.startsWith(l + "-"));
  const langSel = (sel: string) => TIBETAN_LANGS.map((l) => `${sel}:lang(${l})`).join(", ");
  return [
    `${selector} { font-family: ${isTib ? tibFirst : latFirst}; }`,
    `${langSel(selector)}, ${langSel(selector + " [lang]")} { font-family: ${tibFirst}; }`,
    `${selector} [lang]:not(${TIBETAN_LANGS.map((l) => `:lang(${l})`).join(", ")}) { font-family: ${latFirst}; }`,
  ].join("\n");
}
