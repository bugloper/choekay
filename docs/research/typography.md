# Typography research: Dzongkha and Tibetan in a publishing engine

Status: findings from the Phase 1 typography proof (December 2026).
Every claim is tagged:

- **[VERIFIED]**: established fact, demonstrated by a test or proof run in this repository (file named).
- **[STANDARD]**: stated by Unicode, OpenType or CSS specifications.
- **[ASSUMPTION]**: our working belief. It needs a Lopon or Tibetan-language expert before we rely on it.

## 1. Unicode model

- Dzongkha and Tibetan share the Tibetan block U+0F00–U+0FFF. Nothing in encoding distinguishes them; language is metadata (BCP 47 `dz` / `bo`). **[STANDARD]**
- A written stack is encoded as: head letter (U+0F40–U+0F6C), then subjoined letters (U+0F90–U+0FBC), then a-chung U+0F71, then vowel signs, then other marks. Subjoined letters have canonical combining class 0. Normalization therefore never moves a vowel typed before a subjoined letter: `ཀ + ི + ྱ` stays broken. **[STANDARD]** **[VERIFIED]** `packages/text/src/text.test.ts`
- **NFC equals NFD across the whole Tibetan block.** Every precomposed Tibetan character (U+0F43, U+0F69, U+0F73, U+0F76 …) is a composition exclusion, so NFC only ever decomposes and reorders marks. **[VERIFIED]** in the test "NFC equals NFD across the whole Tibetan block".
- **NFKC/NFKD must never touch document text.** They turn the non-breaking tsheg U+0F0C into U+0F0B, which changes line breaking. This matters beyond the editor: search engines and database "unaccent"/ICU folding filters often apply NFKC. **[VERIFIED]**
- U+0F73, U+0F75 and U+0F81 are discouraged (NFC decomposes them). U+0F77 and U+0F79 are deprecated and only compatibility-decomposable, so NFC keeps them and validation must flag them. **[STANDARD]**
- Unicode's convention for citing a sign on its own is a combining mark after a space (e.g. "the vowel ི"). Shapers render it without a dotted circle. Validation treats it as a warning, not an error. **[VERIFIED]** `corpus.json` → `cited-mark-on-space`

## 2. Shaping

- Chromium shapes text with HarfBuzz. We use HarfBuzz again, via harfbuzzjs (WASM), for automated coverage checks. Both the editor and the PDF therefore use one shaping engine. **[STANDARD]**
- HarfBuzz reorders a-chung + vowel canonically before shaping (`ཀ ི ཱ` and `ཀ ཱ ི` produce identical glyphs in both bundled fonts). **[VERIFIED]** `packages/fonts/src/coverage.test.ts`
- **Rendering does not prove the text is correct.**
  - A vowel typed after a tsheg (`ཀ་ི`) is silently stacked on the tsheg, with no dotted circle.
  - A doubled vowel shows a dotted circle in Jomolhari but not in Noto Serif Tibetan.
  - So validation must be its own step, never inferred from how the text looks. **[VERIFIED]** `corpus.json` → `shaperShowsDottedCircle`
- **Fonts differ in which stacks they support.**
  - Jomolhari cannot head a stack with fixed-form RA (U+0F6A, used in Sanskrit transliteration, e.g. ཪྐ). It shows a dotted circle.
  - Jomolhari also lacks 16 code points: U+0F6B–0F6C, U+0F8C–0F8F, U+0FCE, U+0FD2–0FDA.
  - Noto Serif Tibetan covers the whole block.
  - The font tests pin these as known issues. A new failure or a fixed one breaks the build, so the list cannot go stale. **[VERIFIED]**
- Fonts substitute whole syllables. Jomolhari draws `ཨོཾ` as the single glyph of U+0F00, yet copy-paste from the PDF still yields the original three code points (see §6). **[VERIFIED]**
- Cursor movement: ICU/Intl extended grapheme clusters treat a whole stack (including visarga U+0F7F, a spacing mark) as one cluster, so the cursor moves over stacks, not code points. **[VERIFIED]** `clusters()` tests
- Word segmentation: ICU splits Tibetan only at tsheg/shad (syllables). Real word segmentation needs a dictionary (e.g. the open-source *botok* segmenter, Python). Counts are therefore in syllables, the traditional unit. **[VERIFIED]** (ICU) / **[ASSUMPTION]** that syllable counts are what users expect.

## 3. Fonts

| Font | Licence | Style | Notes |
|---|---|---|---|
| Jomolhari (C. Fynn) | OFL 1.1 | Bhutanese uchen | Default for Dzongkha. No fixed-form RA stacks. |
| Noto Serif Tibetan | OFL 1.1 | Modern uchen, variable 400–900 | Full block coverage. |
| Gentium Plus (SIL) | OFL 1.1 | Latin book serif | Full IAST/Wylie diacritics. |

- DDC fonts (Uchen, Joyig, Tshug) and Monlam fonts are widely used in Bhutan and Tibet. Their redistribution licences are unclear to us, so they are **not bundled**. Users can check them with *Typography Lab → Check a font file…*, which runs the same HarfBuzz checks. **[ASSUMPTION]** about licences; to confirm with DDC.
- Tibetan glyphs need far more vertical room than Latin: deep stacks such as བསྒྲུབས need line-height ≈ 1.8–2.0. Tibetan inside English text also looks visibly smaller at the same point size. A per-script size-adjust is on the roadmap. **[VERIFIED]** (proof screenshots) / **[ASSUMPTION]** on preferred ratios.

## 4. Font selection in Chromium: silent OS fallback

- **Finding:** our first design used one CSS family with several `unicode-range` faces (Tibetan regular-only, Latin with bold/italic). Bold Tibetan and the whole Noto section were then drawn with **Kailasa**, the macOS system Tibetan font, and it was embedded in the PDF without any error.
  - Cause: Chromium picks faces by weight and style first and checks `unicode-range` only afterwards.
  - On Windows a different fallback font would have appeared.
  - **[VERIFIED]**, fixed in `packages/render/src/fonts.ts`.
- **Fix:**
  - One family per script, chained in language-aware order: Tibetan first for `dz`/`bo`, so spaces between Tibetan phrases come from the Tibetan font.
  - Missing bold is now synthesized from the chosen font.
- **Preflight:** before printing, the app asks Chromium (DevTools `CSS.getPlatformFontsForNode`) which fonts actually drew the text. It flags any font that is not a chosen, bundled one.
  - It works on users' machines without poppler, and is shown in Print Preview.
  - The proof script fails on it. **[VERIFIED]** `apps/desktop/src/main/pdf.ts`, `scripts/proof.ts`

## 5. Line breaking and justification

- Line breaking follows UAX #14. The tsheg U+0F0B allows a break after it; U+0F0C does not. Chromium handles this correctly. **[STANDARD]** **[VERIFIED]** (proof)
- **Chromium cannot justify Tibetan.**
  - `text-align: justify` stretches only the few spaces after shad, which produces large gaps; lines without spaces stay ragged.
  - `text-justify: inter-character` has no effect.
  - **[VERIFIED]** `out/proof-specimen.pdf` page 2.
- **Our justification** spreads each line's slack over the tshegs inside the line (`packages/render/src/justify.ts`). The editor uses the same measurement code as print, applied through ProseMirror decorations and a separate stylesheet. PDF text extraction is unchanged. **[VERIFIED]**
  - Constraint: justification is measured in the live layout, so the measured box must have its final print width. Proof run 3 broke the pecha page by measuring at screen width; the print renderer now fixes the body width to the page's content width. **[VERIFIED]**
  - **[ASSUMPTION]** that tsheg spacing is the right place to stretch. Still to confirm with an expert:
    - should space after shad stretch too?
    - is there a maximum gap?
    - should the tsheg itself be repeated, as some woodblock traditions do?
- Spacing conventions around shad (`ང་།`, verse-final `། །`) are typed by the author and never inserted automatically. **[ASSUMPTION]** that automatic insertion would be unwelcome; to confirm.

## 6. PDF output (Chromium → Skia PDF)

- Fonts are embedded and subset, with ToUnicode maps. **[VERIFIED]** (`pdffonts`)
- **Copy-paste and search work.** `pdftotext` recovers every corpus entry exactly, including OM ligatures and deep Sanskrit stacks. **[VERIFIED]** (poppler only). Still to test: Acrobat, macOS Preview, Chrome's PDF viewer, Windows readers.
- Tagged PDF and a document outline are generated (`generateTaggedPDF`). One PDF can mix page sizes through CSS named pages: A4 pages plus a 520×95 mm pecha leaf in a single file. **[VERIFIED]**
- CSS page margin boxes (`@bottom-center`) and `counter(page, tibetan)` work natively in Chromium 156. Paged.js is therefore not needed for page numbers or running heads at present. **[VERIFIED]**
- PDF/A is not produced by Chromium. It needs a post-processing step (e.g. veraPDF validation plus Ghostscript or qpdf conversion). **[ASSUMPTION]** to prototype in Phase 5.

## 7. Traditional pecha conventions (all **[ASSUMPTION]** until reviewed)

- A pecha is loose oblong leaves, typically 6–8 lines of text per side, inside a ruled frame with left and right margin panels. Sizes vary by tradition and monastery. Our proof page uses 520×95 mm only as a feasibility test.
- Folio (leaf) numbering, not page numbering. The number is commonly written in words, with a volume letter (ཀ, ཁ …) in the left margin of one side.
- Front-side title page; the first text side often has illustrations in circular frames at left and right; each side may open with the head mark ༄༅།.
- Duplex: leaves are flipped toward the reader over the long edge. The verso orientation must be validated with a physical test print on the monastery's printer.

None of these may be hard-coded. Phase 2 represents each as a template parameter.
