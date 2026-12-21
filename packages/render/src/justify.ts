/**
 * Tibetan justification.
 *
 * Chromium justifies only at spaces (and inter-character for CJK);
 * `text-justify: inter-character` has no effect on Tibetan (verified in the
 * typography proof, docs/research/typography.md §5). Tibetan has no spaces
 * between syllables, so a justified Tibetan paragraph comes out ragged, or
 * with huge gaps at the few spaces after shad.
 *
 * This distributes each line's slack evenly over the tshegs inside the line.
 * [ASSUMPTION — to be validated by a Lopon: whether space after shad should
 * also stretch, and whether a minimum/maximum per-tsheg gap applies.]
 *
 * It only adds margins to spans around tshegs, never characters, so copied
 * and extracted text is unchanged. Justification is measured in the live
 * layout, so the measured box must have its final (print) width.
 *
 * Both functions must stay self-contained: they are serialized with
 * Function.prototype.toString into print HTML.
 */

/**
 * For each tsheg span inside `el`, the extra inline-end margin in px (0 for
 * none). Spans must currently carry no margin.
 */
export function measureTshegMargins(el: HTMLElement, spans: HTMLElement[], justifyLast: boolean): number[] {
  const cs = getComputedStyle(el);
  const box = el.getBoundingClientRect();
  const right = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
  const lineTol = parseFloat(cs.fontSize) * 0.5;

  const range = document.createRange();
  range.selectNodeContents(el);
  const lines: { top: number; right: number }[] = [];
  for (const r of Array.from(range.getClientRects())) {
    if (r.width === 0) continue;
    const line = lines.find((l) => Math.abs(l.top - r.top) < lineTol);
    if (line) line.right = Math.max(line.right, r.right);
    else lines.push({ top: r.top, right: r.right });
  }
  lines.sort((a, b) => a.top - b.top);

  const out = spans.map(() => 0);
  const byLine: number[][] = lines.map(() => []);
  const rects = spans.map((s) => s.getBoundingClientRect());
  rects.forEach((r, k) => {
    const i = lines.findIndex((l) => Math.abs(l.top - r.top) < lineTol);
    if (i >= 0) byLine[i]!.push(k);
  });
  lines.forEach((line, i) => {
    if (i === lines.length - 1 && !justifyLast) return;
    const ks = byLine[i]!;
    // A tsheg that ends the line is not stretched.
    const lastK = ks[ks.length - 1];
    if (lastK !== undefined && Math.abs(rects[lastK]!.right - line.right) < 0.5) ks.pop();
    const slack = right - line.right - 0.5;
    if (slack <= 0 || ks.length === 0) return;
    const per = slack / ks.length;
    for (const k of ks) out[k] = per;
  });
  return out;
}

/** Wrap tshegs of every [data-justify='tibetan'] element in spans and justify. */
export function justifyTibetan(root: ParentNode): number {
  let adjusted = 0;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-justify='tibetan']"))) {
    if (!el.dataset.tjWrapped) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
      for (const t of nodes) {
        const parts = t.data.split(/(\u0F0B)/u);
        if (parts.length === 1) continue;
        const frag = document.createDocumentFragment();
        for (const p of parts) {
          if (!p) continue;
          if (p === "\u0F0B") {
            const s = document.createElement("span");
            s.className = "tj";
            s.textContent = p;
            frag.appendChild(s);
          } else frag.appendChild(document.createTextNode(p));
        }
        t.replaceWith(frag);
      }
      el.dataset.tjWrapped = "1";
    }
    const spans = Array.from(el.querySelectorAll<HTMLElement>("span.tj"));
    for (const s of spans) s.style.marginInlineEnd = "";
    const margins = measureTshegMargins(el, spans, el.dataset.justifyLast === "true");
    margins.forEach((m, k) => {
      if (m > 0) spans[k]!.style.marginInlineEnd = `${m.toFixed(3)}px`;
    });
    adjusted++;
  }
  return adjusted;
}

/** Inline script for HTML that only needs justification (e.g. specimens). */
export function justifyScript(): string {
  return `<script>const ${measureTshegMargins.name} = (${measureTshegMargins.toString()});
const ${justifyTibetan.name} = (${justifyTibetan.toString()});
window.__choekayReady = document.fonts.ready.then(() => ${justifyTibetan.name}(document));</script>`;
}
