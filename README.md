# Choekay ཆོས་སྐད།

A publishing suite for Dzongkha, Tibetan and Buddhist texts. **Status: Phase 1, typography proof of concept.**

Read first: [`docs/architecture.md`](docs/architecture.md) · [`docs/research/typography.md`](docs/research/typography.md) · [`docs/research/lopon-review.md`](docs/research/lopon-review.md) · [`docs/format/spec-v1.md`](docs/format/spec-v1.md) · [`docs/adr/`](docs/adr)

## Layout
```
packages/text     Tibetan Unicode: normalization policy, validation, clusters, syllables, numerals
packages/format   .choekay open format v1: model, validator, ZIP container with checksums
packages/fonts    HarfBuzz (WASM) font coverage checks against the corpus
packages/render   document → print HTML: per-script fonts, CSS paged media, Tibetan justification
apps/desktop      Electron app: editor (Tiptap), Typography Lab, PDF export with font preflight
corpus/           test texts (all scripture entries still unverified)
fonts/            bundled OFL fonts and their licences
```

## Setup
```sh
bun install
# Bun does not run Electron's postinstall. Download the Electron binary once:
(cd node_modules/.bun/electron@*/node_modules/electron && bun install.js)
```
The proof script also needs poppler (`pdffonts`, `pdftotext`), e.g. `brew install poppler`.

## Commands
```sh
bun test                  # text rules, format round-trips, font coverage matrix
bun run typecheck
bun run corpus:report     # font × corpus shaping matrix (markdown)
bun run proof:pdf         # render corpus to PDF via Electron; check embedding, OS fallback, text round-trip
bun run desktop:start     # run the app
```
Development flags for the app: `--open file.choekay`, `--devtools`, `--log-console`, `--screenshot out.png [--tab lab]`.
