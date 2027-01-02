# Choekay ཆོས་སྐད།

A desktop app for writing and publishing Dzongkha, Tibetan and Buddhist texts, on Windows, macOS and Linux.

- **Write**: an editor with paragraphs, headings, verse, mantras, colophons and per-passage language. It shows page breaks exactly where the PDF will break, with a ruler (drag the margins), margin guides, zoom, an outline and a page list.
- **Pecha**: lays the same text out as traditional loose leaves (choe poti / དཔེ་ཆ). You set the framed sides, the lines per side, the title side and the margin label with folio numbers. Each kind of side is built from columns (boxes, text, images) left to right, so the common designs can be made: two boxes on each side, an outer frame with the folio label between the frames, a one-line title side, and illustrated sides with deity images and captions between the text columns. Your own images are saved inside the .choekay file. You type and edit directly on the leaves: the text reflows across the sides as you write, and it is the same text as in Write. The layout can be edited with the mouse on the leaves too: drag a column border or a frame edge to resize it, drag a box or image to another position, or drop an image file on a side to add it there; the Layout Settings fields follow along, and ⌘Z / Ctrl+Z undoes layout changes and typing in the order they were made.
- **PDF export**: every font is embedded, text copies out of the PDF correctly, and a check flags any glyph drawn by an operating-system font instead of a bundled one.
- **Text check**: finds Unicode sequences that fonts cannot render correctly. It never changes your text by itself.
- **Find and replace**, with Replace All as one undo step.
- **Spelling (syllable check)**: underlines Dzongkha and Tibetan syllables that are not built the usual way (prefix, superscript, root, subscript, suffix). It does not know whether a word exists, and it skips mantras and Sanskrit. Add syllables to your own dictionary. The rules still need a Lopon's review.
- **Import**: Word (.docx) files with Unicode text (paragraphs, headings, bold/italic/underline, alignment, page breaks) and text files in Unicode or Wylie (converted with BDRC's [jsewts](https://github.com/buda-base/jsewts)). Word files in legacy (non-Unicode) Tibetan fonts such as Sambhota or TibetanMachine are detected and refused, with the fonts named: they are not converted yet.
- **Version history**: every save keeps a version inside the .choekay file (the last 50). Compare any version with the open document and restore it.
- **Compare copy**: open another copy of a document (for example one a colleague edited) to see what changed, paragraph by paragraph, and take over the changes you want.
- **Open format**: `.choekay` files are a documented, versioned ZIP + JSON format ([spec](docs/format/spec-v1.md)).

**Status: early preview (0.1).** The typography still has to be validated by a Dzongkha Lopon ([open questions](docs/research/lopon-review.md)). Pecha conventions are adjustable settings, not claims about any tradition.

**Interface**: a ribbon like desktop word processors (File, Home, Insert, Layout, Review, View; a Pecha tab in Pecha view), Navigation and Properties panes, and a status bar with page count, view buttons and a zoom slider. Double-click a ribbon tab to collapse or pin the ribbon.

**Keyboard**: ⌘1 / ⌘2 / ⌘3 switch between Write, Pecha and Typography Lab; ⌘= / ⌘- / ⌘0 / ⌘9 zoom in, out, to 100 % and to the page width; ⌘\ shows or hides the side panels; ⌘; shows or hides margin guides; ⌘⌥0–3 set Paragraph, Title and headings; ⌘⇧L / E / R / J align; ⌘F finds, ⌘⌥F replaces (Ctrl+H on Windows and Linux), ⌘G / ⌘⇧G go to the next or previous match. On Windows and Linux use Ctrl instead of ⌘ and Alt instead of ⌥.

## Install

Download the file for your system from the [latest release](https://github.com/bugloper/choekay/releases/latest), then follow **[docs/install.md](docs/install.md)**:

| System | File |
|---|---|
| Windows 10/11 (64-bit Intel/AMD) | `Choekay-<version>-windows-x64-setup.exe` |
| Windows 11 on ARM | `Choekay-<version>-windows-arm64-setup.exe` |
| Windows, either of the above | `Choekay-<version>-windows-setup.exe` (both architectures, larger) |
| macOS, Apple silicon | `Choekay-<version>-mac-arm64.dmg` |
| macOS, Intel | `Choekay-<version>-mac-x64.dmg` |
| Linux (Debian/Ubuntu) | `Choekay-<version>-linux-amd64.deb` |
| Linux (other) | `Choekay-<version>-linux-x86_64.AppImage` |

The builds are not code-signed yet. The install guide shows how to get past the Windows SmartScreen and macOS Gatekeeper warnings.

## Develop

Requires [Bun](https://bun.sh) 1.4 or later.

```sh
bun install
# Bun does not run Electron's postinstall. Download the Electron binary once:
#   macOS/Linux:
(cd node_modules/.bun/electron@*/node_modules/electron && bun install.js)
#   Windows (PowerShell):
#   Get-ChildItem node_modules/.bun -Filter "electron@*" | ForEach-Object { Push-Location "$($_.FullName)/node_modules/electron"; bun install.js; Pop-Location }

bun run desktop:start     # build and run the app
```

| Command | What it does |
|---|---|
| `bun test` | text rules, format round-trips, font coverage matrix |
| `bun run typecheck` | TypeScript |
| `bun run desktop:package` | installers for the current OS into `apps/desktop/release/` (`--dir` for an unpacked app only) |
| `bun run desktop:smoke` | renders sample documents and a pecha with the packaged app; fails on OS fallback fonts or page-count mismatch |
| `bun run proof:pdf` | full typography proof (needs poppler: `pdffonts`, `pdftotext`) |
| `bun run corpus:report` | font × corpus shaping matrix |

App flags for development: `--open file.choekay`, `--devtools`, `--log-console`, `--screenshot out.png [--tab write|pecha|lab] [--eval "js"] [--drag x1,y1,x2,y2 [--hold]] [--click x,y] [--keys "text{Backspace}{Cmd+Z}"]`.

### Releasing

Push a tag `vX.Y.Z` with release notes in `docs/release-notes/vX.Y.Z.md`. GitHub Actions builds and smoke-tests the app on Windows, macOS and Linux, then publishes the installers, `SHA256SUMS.txt` and the update feed (`latest.yml`, `latest-mac.yml`, `latest-linux.yml`, `*.blockmap`) as a release. Installed copies find the new release through that feed and offer to update. Bump `version` in `apps/desktop/package.json` to match the tag: the feed and the installer names come from it.

## Repository

```
packages/text     Tibetan Unicode: normalization policy, validation, clusters, syllables, numerals
packages/format   .choekay open format v1: model, validator, ZIP container with checksums
packages/fonts    HarfBuzz (WASM) font coverage checks against the corpus
packages/render   print HTML: per-script fonts, pagination, Tibetan justification, pecha layout
apps/desktop      Electron app: editor, Pecha Studio, Typography Lab, PDF export with font preflight
corpus/           test texts (all scripture entries still unverified)
fonts/            bundled fonts (SIL Open Font License) and their licences
docs/             architecture, research, format spec, ADRs
```

Design documents: [architecture](docs/architecture.md) · [typography research](docs/research/typography.md) · [ADRs](docs/adr)

## License

MIT, see [LICENSE](LICENSE). The bundled fonts (Jomolhari, Noto Serif Tibetan, Gentium Plus) are under the SIL Open Font License 1.1; see `fonts/*/OFL.txt`.
