# 0003 One shaping engine: Chromium for screen and PDF; Paged.js deferred

Status: accepted

## Context
Separate engines for editing and PDF (e.g. a browser for editing and PDFKit, LaTeX or InDesign Server for output) would shape text twice, and the results could differ.

## Decision
The PDF is printed by Chromium (`webContents.printToPDF`) from HTML produced by `@choekay/render`. Paged.js is not used at present.

## Evidence (proof run, Chromium 156)
- Fonts are embedded as subsets with ToUnicode; `pdftotext` recovers every corpus entry exactly, including ligatures (ཨོཾ → U+0F00 glyph).
- Native `@page` margin boxes, `counter(page, tibetan)` and named pages with different sizes in one PDF all work.
- Tagged PDF and an outline are produced.

## Consequences
- PDF/A, CMYK and bleed marks need post-processing (Phase 5).
- Text extraction in readers other than poppler is not yet verified.
