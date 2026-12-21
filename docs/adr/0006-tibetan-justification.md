# 0006 Tibetan justification by tsheg spacing

Status: accepted as a prototype. Conventions await the Lopon review (items 10–12).

## Context
Chromium justifies only at spaces. `text-justify: inter-character` has no effect on Tibetan. Pecha text blocks must be rectangular.

## Decision
- `measureTshegMargins` (in `packages/render/src/justify.ts`) spreads each line's slack evenly over the tshegs inside that line, never the one that ends the line.
- Print wraps tshegs in spans and applies the margins before `printToPDF`.
- The editor uses ProseMirror inline decorations, with the margins in a separate stylesheet so ProseMirror's DOM observer is never triggered.
- Both use the same measurement function.

## Consequences
- Justification must be measured at final print width, so the print HTML fixes `body` to the content width.
- Text extraction is unchanged (margins only).
