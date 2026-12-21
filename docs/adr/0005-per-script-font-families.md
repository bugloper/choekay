# 0005 One CSS font family per script, plus a platform-font preflight

Status: accepted

## Context
The first proof used one family with several `unicode-range` faces. Bold Tibetan and the Noto Serif Tibetan specimen were drawn with the macOS system font Kailasa and embedded in the PDF without any error. Chromium matches weight and style before it checks `unicode-range`.

## Decision
- `@choekay/render` emits one family per script (`"<role> Tibt"`, `"<role> Latn"`) and chains them in language order (`fontRules`). Missing weights are synthesized from the chosen font.
- Before every PDF, `CSS.getPlatformFontsForNode` (Chrome DevTools Protocol) lists the fonts that actually drew glyphs. Any font that is not a bundled, chosen font fails preflight, which is shown in Print Preview. The proof script also exits non-zero.

## Consequences
- Adding a script means adding a range in `SCRIPT_RANGES`.
- User-added fonts must be registered in the font registry, or preflight will flag them.
