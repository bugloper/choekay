/**
 * Pagination engine.
 *
 * Runs on the print HTML laid out at print width (body width = page content
 * width). It moves blocks into explicit `.page` containers, splitting
 * paragraphs at real line boundaries and verses between lines, then prints
 * one container per sheet. Chromium's own fragmentation never decides a
 * break, so:
 *   - the PDF has exactly the pages computed here, and
 *   - the editor, which runs the same function on the same HTML, shows page
 *     gaps at exactly the text positions where the PDF breaks.
 *
 * Rules: forced page breaks; paragraphs keep at least MIN_LINES lines on each
 * side of a break (orphans/widows); verses likewise in verse lines; headings,
 * mantras and colophons are never split; a heading is kept with the block
 * after it.
 *
 * Must stay self-contained (serialized into print HTML) and must only use
 * the element's own document/window, because the editor calls it on an
 * iframe's document.
 */

export interface PageBreakAt {
  /** 0-based index of the page that starts here (always ≥ 1). */
  page: number;
  blockId: string;
  /** Where in the block the page starts: at its beginning, at a UTF-16 offset of its text, or at a verse line. */
  at: { kind: "block" } | { kind: "offset"; offset: number } | { kind: "line"; line: number };
}

export interface PaginationResult {
  pages: number;
  breaks: PageBreakAt[];
  /** Height in CSS px used on each page (for the editor's page gaps). */
  usedPx: number[];
  contentHeightPx: number;
  /** Blocks taller than a page that could not be split (they will be clipped or overflow). */
  oversized: string[];
}

export function paginateDocument(body: HTMLElement, contentHeightPx: number): PaginationResult {
  const doc = body.ownerDocument;
  const win = doc.defaultView!;
  const MIN_LINES = 2;
  const limit = contentHeightPx - 0.5;
  const blockIdOf = (el: Element) => (el as HTMLElement).dataset.continuedOf || (el.id.startsWith("b-") ? el.id.slice(2) : "");

  const source = Array.from(body.children) as HTMLElement[];
  for (const b of source) b.remove();
  // Text between blocks (e.g. newlines in the HTML source) would render as
  // blank lines under white-space: break-spaces and push page 1 down.
  for (const n of Array.from(body.childNodes)) if (n.nodeType !== 1) n.remove();

  const pages: HTMLElement[] = [];
  const oversized: string[] = [];
  const newPage = () => {
    const p = doc.createElement("div");
    p.className = "page";
    body.appendChild(p);
    pages.push(p);
    return p;
  };
  const bottomOf = (p: HTMLElement) => {
    const last = p.lastElementChild;
    return last ? last.getBoundingClientRect().bottom - p.getBoundingClientRect().top : 0;
  };

  /** Split a paragraph-like block at a line boundary so the head fits. Returns the tail or null. */
  function splitText(b: HTMLElement, pageTop: number): HTMLElement | null {
    const tol = parseFloat(win.getComputedStyle(b).fontSize) * 0.5;
    const walker = doc.createTreeWalker(b, 4 /* NodeFilter.SHOW_TEXT */);
    const lines: { start: number; node: Text; nodeOffset: number; top: number; bottom: number }[] = [];
    const range = doc.createRange();
    let offset = 0;
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const data = n.data;
      for (let i = 0; i < data.length; i++) {
        const c = data.charCodeAt(i);
        if (c >= 0xdc00 && c <= 0xdfff) continue; // low surrogate
        const len = c >= 0xd800 && c <= 0xdbff ? 2 : 1;
        range.setStart(n, i);
        range.setEnd(n, i + len);
        const r = range.getBoundingClientRect();
        if (r.height === 0 && r.width === 0) continue;
        const line = lines[lines.length - 1];
        if (!line || r.top > line.top + tol) lines.push({ start: offset + i, node: n, nodeOffset: i, top: r.top, bottom: r.bottom });
        else line.bottom = Math.max(line.bottom, r.bottom);
      }
      offset += data.length;
    }
    let k = lines.filter((l) => l.bottom - pageTop <= limit).length;
    k = Math.min(k, lines.length - MIN_LINES);
    if (k < MIN_LINES) return null;
    const at = lines[k]!;
    range.setStart(at.node, at.nodeOffset);
    range.setEndAfter(b.lastChild!);
    const tail = b.cloneNode(false) as HTMLElement;
    tail.removeAttribute("id");
    tail.dataset.continuedOf = blockIdOf(b);
    tail.dataset.offset = String(Number(b.dataset.offset ?? 0) + at.start);
    tail.appendChild(range.extractContents());
    if (b.dataset.justify) b.dataset.justifyLast = "true";
    return tail;
  }

  function splitVerse(b: HTMLElement, pageTop: number): HTMLElement | null {
    const lines = Array.from(b.children) as HTMLElement[];
    let k = lines.filter((l) => l.getBoundingClientRect().bottom - pageTop <= limit).length;
    k = Math.min(k, lines.length - MIN_LINES);
    if (k < MIN_LINES) return null;
    const tail = b.cloneNode(false) as HTMLElement;
    tail.removeAttribute("id");
    tail.dataset.continuedOf = blockIdOf(b);
    tail.dataset.line = String(Number(b.dataset.line ?? 0) + k);
    for (const l of lines.slice(k)) tail.appendChild(l);
    return tail;
  }

  const isHeading = (el: Element | null) => !!el && /^H[1-6]$/.test(el.tagName);
  let page = newPage();
  const queue = source.slice();
  while (queue.length) {
    const b = queue.shift()!;
    if (b.classList.contains("page-break")) {
      if (page.childElementCount) page = newPage();
      continue;
    }
    page.appendChild(b);
    if (bottomOf(page) <= limit) continue;

    const pageTop = page.getBoundingClientRect().top;
    const splittable = b.tagName === "P" && !b.classList.contains("mantra") && !b.classList.contains("colophon");
    const tail = splittable ? splitText(b, pageTop) : b.classList.contains("verse") ? splitVerse(b, pageTop) : null;
    if (tail) {
      page = newPage();
      queue.unshift(tail);
      continue;
    }
    if (page.childElementCount > 1) {
      b.remove();
      const moved = [b];
      // Keep a heading with the block after it.
      const prev = page.lastElementChild;
      if (isHeading(prev) && page.childElementCount > 1) {
        prev!.remove();
        moved.unshift(prev as HTMLElement);
      }
      page = newPage();
      queue.unshift(...moved);
      continue;
    }
    oversized.push(blockIdOf(b)); // alone on its page and still too tall
  }
  if (pages.length > 1 && !pages[pages.length - 1]!.childElementCount) pages.pop()!.remove();

  const breaks: PageBreakAt[] = [];
  pages.forEach((p, i) => {
    if (i === 0) return;
    const first = p.firstElementChild as HTMLElement | null;
    if (!first) return;
    const blockId = blockIdOf(first);
    if (first.dataset.offset) breaks.push({ page: i, blockId, at: { kind: "offset", offset: Number(first.dataset.offset) } });
    else if (first.dataset.line) breaks.push({ page: i, blockId, at: { kind: "line", line: Number(first.dataset.line) } });
    else breaks.push({ page: i, blockId, at: { kind: "block" } });
  });
  return { pages: pages.length, breaks, usedPx: pages.map(bottomOf), contentHeightPx, oversized };
}

export const mmToPx = (mm: number) => (mm * 96) / 25.4;
