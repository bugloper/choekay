/**
 * Font coverage and shaping checks with HarfBuzz (WASM build, the same
 * shaping engine Chromium uses). Fonts differ in which code points they map
 * and which stacks their GSUB/GPOS tables handle, so nothing about one
 * Tibetan font may be assumed of another: every font is checked against the
 * corpus.
 */
import * as hb from "harfbuzzjs";
import { isTibetan } from "@choekay/text";

export interface LoadedFont {
  id: string;
  font: hb.Font;
  face: hb.Face;
  unicodes: Set<number>;
  dottedCircleGlyph: number | undefined;
}

export function loadFont(id: string, data: ArrayBuffer): LoadedFont {
  const face = new hb.Face(new hb.Blob(data));
  const font = new hb.Font(face);
  return {
    id,
    face,
    font,
    unicodes: new Set(face.collectUnicodes()),
    dottedCircleGlyph: font.nominalGlyph(0x25cc),
  };
}

export interface ShapedGlyph {
  gid: number;
  name: string;
  cluster: number;
  advance: number;
}

export interface ShapeCheck {
  glyphs: ShapedGlyph[];
  /** Code points in the input the font has no cmap entry for. */
  unmapped: number[];
  /** Glyph 0 (.notdef, the "tofu" box) in the output. */
  notdef: number;
  /**
   * Dotted circles in the output that were not in the input: the shaper or
   * the font is showing a mark it could not attach. Detected by glyph id and,
   * where the font has glyph names, by names containing 25CC (some fonts
   * ligate the dotted circle with the mark).
   */
  dottedCircles: number;
  ok: boolean;
}

export function shapeText(f: LoadedFont, text: string, language = "bo"): ShapedGlyph[] {
  const buf = new hb.Buffer();
  buf.addText(text);
  buf.guessSegmentProperties();
  buf.setLanguage(language);
  hb.shape(f.font, buf);
  const infos = buf.getGlyphInfos();
  const pos = buf.getGlyphPositions();
  return infos.map((g, i) => ({
    gid: g.codepoint,
    name: f.font.glyphName(g.codepoint),
    cluster: g.cluster,
    advance: pos[i]!.xAdvance,
  }));
}

export function checkText(f: LoadedFont, text: string, language = "bo"): ShapeCheck {
  const unmapped = new Set<number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (!/\s/u.test(ch) && !f.unicodes.has(cp)) unmapped.add(cp);
  }
  const glyphs = shapeText(f, text, language);
  const inputHasCircle = text.includes("\u25CC");
  const notdef = glyphs.filter((g) => g.gid === 0).length;
  const dottedCircles = inputHasCircle
    ? 0
    : glyphs.filter((g) => g.gid === f.dottedCircleGlyph || /25CC/i.test(g.name)).length;
  return {
    glyphs,
    unmapped: [...unmapped],
    notdef,
    dottedCircles,
    ok: unmapped.size === 0 && notdef === 0 && dottedCircles === 0,
  };
}

/** Assigned Tibetan-block code points the font does not map. */
export function missingTibetan(f: LoadedFont): number[] {
  const out: number[] = [];
  for (let cp = 0x0f00; cp <= 0x0fff; cp++) if (isTibetan(cp) && !f.unicodes.has(cp)) out.push(cp);
  return out;
}
