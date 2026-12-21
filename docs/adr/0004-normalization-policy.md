# 0004 Normalization: NFC storage, every change reported, NFKC banned

Status: accepted. Lopon confirmation requested (review item 19).

## Context
"Never silently alter religious text" must be reconciled with the fact that canonically equivalent code-point sequences differ in their bytes. Different bytes break search, comparison and spellchecking.

## Decision
- Text is stored in NFC.
  - For Tibetan, NFC = NFD (verified for the whole block), so NFC only decomposes discouraged characters and orders a-chung before vowels.
  - The result is by definition the same text.
- The editor converts on save and shows the number of changed sequences, with before/after code points.
- The format validator **rejects** non-NFC text instead of fixing it, so a file can never be normalized behind the user's back.
- NFKC/NFKD are never applied: NFKC turns the non-breaking tsheg U+0F0C into U+0F0B. The same applies to search indexes (Phase 4).
- Structural problems that normalization cannot fix (a vowel before a subjoined letter, orphan marks, deprecated characters) are only *flagged*.

## Consequences
Importers (Phase 3) must report normalization per file and keep the original file as an asset, so the source bytes are preserved.
