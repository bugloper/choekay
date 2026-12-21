# Choekay: architecture and implementation plan

*Choekay* (ཆོས་སྐད།, "language of the Dharma") is the working name of the project, taken from the repository name.

## 1. Existing architecture assessment
The repository was empty (December 2026), so there was no code to preserve. The stack follows the owner's decision:

- Electron, React/TypeScript and Tiptap/ProseMirror
- a versioned open JSON format
- HarfBuzz and Chromium for typography and PDF
- SQLite on the desktop
- a Go/Echo backend with PostgreSQL, Yjs and S3-compatible storage later

It is adopted **subject to the typography proof**. Phase 1 has now run that proof (§8), and the results support the stack, with two changes: Paged.js is deferred, and justification is our own.

Bun is the only package manager. Note: Bun did not run Electron's postinstall, so the binary download needs `bun pm trust electron` or running `node_modules/electron/install.js` once (see README).

## 2. Product requirements (condensed)
These are the non-negotiables. They test every design decision:

1. Dzongkha is first-class. Correct shaping, cursor movement and selection in every font.
2. **Religious text is never silently changed.** Normalization is reported. Validation only flags; a human decides. No AI writes into a text without an explicit action.
3. What you see is what prints: one shaping engine for screen and PDF, and a preview that is the PDF itself.
4. Documents outlive the software: an open, documented, versioned, checksummed format.
5. Offline by default. Network features are optional add-ons.
6. Simple enough for a monk with little computer experience; deep enough for a publishing house, through progressive disclosure.

## 3. Feature breakdown → modules

| Module | Package | Status |
|---|---|---|
| Text and language processing: normalization, validation, segmentation, numerals | `packages/text` | Phase 1 ✓ |
| Document model and format: model, validation, ZIP container | `packages/format` | Phase 1 ✓ (v1) |
| Font management: registry, HarfBuzz coverage checks | `packages/fonts`, `fonts/` | Phase 1 ✓ (bundled fonts plus user file check) |
| Layout and rendering: print HTML, per-script fonts, Tibetan justification | `packages/render` | Phase 1 ✓ |
| Editor (an editing view of the model) | `apps/desktop/src/renderer/editor` | Phase 1 ✓ (core) |
| Publishing: PDF, preflight | `apps/desktop/src/main/pdf.ts` | Phase 1 ✓ |
| Pecha generation | `packages/pecha` | Phase 2 |
| Input methods (Wylie, ACIP, IAST) | `packages/input` | Phase 3 |
| Proofreading and comparison | `packages/proof` | Phase 3 |
| Reference library: SQLite FTS5 | `packages/library` | Phase 4 |
| Import/export: DOCX, RTF, HTML, EPUB, legacy | `packages/convert` | Phases 3–5 |
| Collaboration and sync: Go service, Yjs | `services/api` | Phase 6 |
| AI/OCR: pluggable, local-first | `services/ocr` | Phase 6 |

## 4. Technical architecture

```
┌──────────── Electron renderer (Chromium; HarfBuzz shaping) ─────────────┐
│ React UI ── Tiptap/ProseMirror view ⇄ convert.ts ⇄ Choekay model        │
│              (justify plugin, text-check panel)                         │
│ @choekay/render → print HTML (CSS Paged Media) ──┐                      │
└──────────────────────────────────────────────────┼──────────────────────┘
                                   IPC (preload, contextIsolation, sandbox)
┌──────────── Electron main (Node) ────────────────▼──────────────────────┐
│ hidden window → fonts loaded → Tibetan justification → platform-font    │
│ preflight (CDP) → printToPDF (Skia: subset embedding, ToUnicode, tags)  │
│ .choekay read/write (atomic) · autosave/recovery · HarfBuzz font check  │
│ [Phase 4] SQLite (library, versions, FTS5)                              │
└──────────────────────────────────────────────────────────────────────────┘
        [Phase 6] Go/Echo API · PostgreSQL · S3 · Yjs relay · OCR workers
```

Key decisions (ADRs in `docs/adr/`):

1. **Electron, not Tauri** (0001). Tauri uses the operating system's web view: CoreText on macOS, Chromium on Windows, WebKitGTK on Linux. Shaping, line breaking and print output would differ per OS. Electron ships one Chromium everywhere.
2. **Open format independent of the editor** (0002). Tiptap JSON exists only in memory; `convert.ts` is the boundary.
3. **One shaping engine for screen and PDF** (0003). Chromium's printToPDF does the printing. Paged.js is deferred because Chromium 156 natively supports page margin boxes, `counter(page, tibetan)` and named pages with different sizes.
4. **NFC storage and reported normalization; NFKC never** (0004).
5. **One font family per script, plus a platform-font preflight** (0005).
6. **Tibetan justification is ours** (0006): spacing at tshegs, the same code on screen and in print.

### Pagination plan
- Today the editor is a single sheet with the true page width and margins, plus page-height guides.
- Print Preview shows the exact PDF.
- True paginated editing (separate page boxes in the editor) is Phase 1b. The planned design runs the print layout in a hidden window, maps block ids to page numbers and line boxes, and has the editor draw page breaks as widget decorations at those positions. The PDF stays the single source of truth for page geometry, so screen and print cannot drift apart.

## 5. Domain model (desktop first; the server mirrors it later)

| Entity | Notes |
|---|---|
| Document | `.choekay` package. Identity = `id`. |
| DocumentVersion | Immutable snapshot (package bytes and hash), author, message. Kept in SQLite. Never overwritten. |
| BookProject | Ordered Chapters (each a Document), front and back matter, book-level page setup. |
| Font | Registry entry: file, licence, scripts, coverage report. Fonts are referenced by documents, never embedded in source files. |
| Template | Document plus page setup and styles (prayer, sadhana, pecha layouts …). |
| ReferenceCollection / ReferenceEntry | Library items: imported files with source, rights and tags. |
| Citation | Link from a block id to an entry, with a passage locator. |
| Dictionary | Term entries for lookup and spellcheck, per language. |
| PublicationJob / PublishedFile | Rendered PDFs with preflight report, hash and the source version they came from (provenance). |
| *Server (Phase 6)* User, Organization (monastery), Workspace, Role, Comment, Review, Approval, AuditEvent | — |

Deliberately *not* entities: pages (derived from layout) and language settings (BCP 47 tags on blocks and inlines).

## 6. UX structure
- **Write**: outline on the left; the page on a desk in the centre; document, page and *Text check* settings on the right; formatting toolbar on top. The calm palette uses maroon and saffron accents, and the app follows the system's dark mode.
- **Typography Lab**: every corpus text in every font; size and line-height sliders; a code-point inspector; *Check a font file…*. This is the screen for review sessions with Lopons.
- Planned navigation: Home · Documents · Book Projects · Pecha Studio · Library · Fonts · Templates · Settings. Contextual panels only; no dashboard look.

## 7. Roadmap

| Phase | Deliverable | Exit criterion |
|---|---|---|
| 1 ✓ | Proof, format v1, editor core, PDF and preflight, autosave/recovery | Proof passes; **Lopon review done** (`docs/research/lopon-review.md`) |
| 1b | Paginated editing, version history (SQLite), find/replace, lists, tables, footnotes, images (format v2), per-script size-adjust, Windows/Linux proof runs | Proof passes on 3 OSes |
| 2 | Pecha Studio: templates from the Lopon's answers, text distribution into leaves, folio numbering, frames, covers, duplex imposition | Physical test print approved |
| 3 | Input (Wylie ⇄ Unicode, ACIP, IAST) with round-trip tests; spellcheck; text comparison with accept/reject | Conversion test suite against reference tables |
| 4 | Library: import, FTS5 (Tibetan, Wylie, English), dictionary lookup from the editor | Search quality reviewed with users |
| 5 | Books: chapters, front/back matter, TOC, running heads, covers, bleed, PDF/A, DOCX/EPUB | Preflight and PDF/A validation |
| 6 | Workspaces, roles, review and approval, Yjs collaboration, sync, OCR with side-by-side correction | Monastery pilot |

## 8. Key technical risks

| Risk | Status / mitigation |
|---|---|
| Silent OS font fallback in PDFs | **Found and fixed**: per-script families plus CDP preflight. |
| Tibetan justification | **Confirmed gap in Chromium**; own implementation in place; conventions await the Lopon. |
| Screen/print layout divergence | Found (pecha); the body is fixed to print width. Paginated editing must use the print layout (§4). |
| Text extraction in non-poppler PDF readers | Untested. Test Acrobat, Preview and Chrome next. |
| Paginated WYSIWYG editing complexity | Highest engineering risk; design in §4. |
| Font licences (DDC, Monlam) | Not bundled until confirmed. |
| Yjs vs. versioned open format | Yjs is a transport; the canonical state remains Choekay JSON, snapshotted per version. |
| Wylie ambiguity (e.g. `g.y` vs `gy`) | Phase 3: explicit ambiguity tests; never drop characters. |

## 9. Testing strategy
- `bun test`: text rules, format and container round-trips (every code point), font coverage matrix against `corpus/corpus.json`. Known font issues are pinned, so any change fails the build.
- `bun run proof:pdf`: real Electron → PDF, then embedding check, OS-fallback check (CDP) and `pdftotext` round-trip per corpus entry. Exits non-zero on failure.
- Visual: proof PNG/PDF pages compared by reviewers. Next step: pixel-diff against approved references (`out/` → `tests/reference/`) once a Lopon has approved them.
- Human: Lopon review checklist. No claim of "full Dzongkha support" until it is complete.
