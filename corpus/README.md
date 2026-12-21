# Typography corpus

`corpus.json` drives the text tests, the font coverage matrix, the PDF proof and the Typography Lab.

- `entries`: well-formed texts. Each has a `status`:
  - `unverified`: entered from common knowledge. It **must** be checked against an authoritative edition by a Lopon or Tibetan-language expert before being marked `verified`, and the edition recorded in `source`.
  - `constructed`: synthetic test strings (stress tests, explanatory sentences), not quotations.
  - `verified`: checked by a named reviewer against a named edition. No entry has this status yet.
- `malformed`: deliberately broken sequences, written as `\u` escapes so the bytes are unambiguous. `expect` lists the validator codes that must fire. `shaperShowsDottedCircle` records whether HarfBuzz exposes the error visually (per font where they differ).

Add only texts you have the right to redistribute. Sacred texts in the corpus are test material; tests never modify them.
