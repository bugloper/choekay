# Review session with a Dzongkha Lopon / Tibetan-language expert

Goal: validate the typography proof before committing to the full architecture.
Bring:

- `apps/desktop/out/proof-specimen.pdf` and `out/proof-document.pdf`, **printed** on A4 and on screen. Regenerate them with `bun run proof:pdf`.
- The app running with *Typography Lab* open.
- Any fonts the monastery uses, e.g. DDC Uchen or Joyig. Check each with *Check a font file…*.

For each item, record: correct / incorrect (what is right?) / depends (on what?).

## A. Corpus correctness (every entry is currently "unverified")
1. Are the texts in `corpus/corpus.json` spelled correctly for a standard edition? Which edition should be the reference?
2. Can the expert provide 3–5 short authoritative passages for the corpus: Dzongkha prose, a Bhutanese prayer, a colophon? Record their source.

## B. Rendering
3. In each font, are all stacks correctly formed? (Sanskrit stacks, ཧཱུྃ, བསྒྲུབས, ཀྵ.)
4. Is Jomolhari acceptable as the default for Dzongkha? Which fonts do monasteries actually use, and under what licence?
5. Line height: is 1.9 comfortable? Do the stacks ever crowd or touch the line above?
6. Mixed Tibetan/English: is the Tibetan too small next to the Latin? What ratio is right?

## C. Punctuation and spacing
7. Is `ང་།` (tsheg before shad after nga) required everywhere, or only in some styles? Should the software warn when it's missing?
8. Is the verse convention `…། །…` (shad, space, shad) right for Dzongkha books? Is it different in prose?
9. Should lines ever begin with a shad? What happens at a line start after a broken line?

## D. Justification (`proof-specimen.pdf` page 2: compare the four boxes)
10. Is "Choekay tsheg justification" acceptable? Which is better: stretching after tsheg, after shad-space, or both?
11. Is there a maximum gap before a line should instead be broken differently?
12. Do any traditions justify by repeating tshegs or stretching letters instead?

## E. Pecha (last page of `proof-specimen.pdf`)
13. Typical leaf sizes and lines per side used by the monastery.
14. Where does the folio number go, in what form (words or digits), with what volume letter?
15. Framing: single or double lines, margin panel widths, illustration positions.
16. Does each side begin with ༄༅། or only the first side?
17. Which edge do leaves flip on when printed double-sided?

## F. Workflow
18. Who must approve a text before printing? Who may change spelling?
19. Is automatic NFC normalization acceptable? It is the same text, just in a fixed code-point order, and every change is reported.
