# 0002 An open document format independent of the editor

Status: accepted

## Context
Texts must remain readable for generations. Tiptap/ProseMirror JSON changes with the editor's schema and versions.

## Decision
- The `.choekay` format (`docs/format/spec-v1.md`) is a ZIP of UTF-8 JSON with a manifest of SHA-256 digests.
- It uses a semantic block vocabulary: verse, mantra, colophon and so on.
- The editor's JSON exists only in memory. `apps/desktop/src/renderer/editor/convert.ts` is the only bridge, and it fails loudly on unmapped node types.

## Consequences
- Every editor feature needs a format representation first (format v2 for lists, tables and footnotes).
- Damaged files are refused, not repaired silently.
- Writes are atomic (temporary file plus rename).
