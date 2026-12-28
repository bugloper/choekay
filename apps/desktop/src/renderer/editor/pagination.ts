/**
 * Paginated editing.
 *
 * The page breaks come from the print layout, not from the editor:
 *   1. the current document is rendered to print HTML (without scripts) in a
 *      hidden iframe at print width, with the print fonts and CSS;
 *   2. paginateDocument() (the same function the PDF step runs) decides the pages;
 *   3. this plugin draws a page gap at each break position (block id plus
 *      text offset or verse line), sized from the space used on each page.
 * Editor and print share block CSS (@choekay/render blockCss), so the pages
 * on screen match the PDF; the break positions are exact by construction.
 */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { paginateDocument, type PaginationResult } from "@choekay/render";
import { toTibetanDigits } from "@choekay/text";

export interface PageChrome {
  marginsMm: { top: number; right: number; bottom: number; left: number };
  numbering: "none" | "arabic" | "tibetan";
  start: number;
}

interface PState {
  layout: PaginationResult | null;
  chrome: PageChrome | null;
  decos: DecorationSet;
}

export const paginationKey = new PluginKey<PState>("pagination");

function findBlock(doc: PMNode, blockId: string): { node: PMNode; pos: number } | null {
  let found: { node: PMNode; pos: number } | null = null;
  doc.forEach((node, pos) => {
    if (!found && node.attrs.blockId === blockId) found = { node, pos };
  });
  return found;
}

/** Position of a UTF-16 offset into the block's text (hard breaks carry no text, as in print). */
function posAtOffset(node: PMNode, pos: number, offset: number): number | null {
  let acc = 0;
  let out: number | null = null;
  node.descendants((child, childPos) => {
    if (out !== null) return false;
    if (child.isText) {
      const len = child.text!.length;
      if (offset < acc + len) out = pos + 1 + childPos + (offset - acc);
      acc += len;
    }
    return true;
  });
  return out;
}

function posAtLine(node: PMNode, pos: number, line: number): number | null {
  if (line >= node.childCount) return null;
  let p = pos + 1;
  for (let i = 0; i < line; i++) p += node.child(i).nodeSize;
  return p;
}

const number = (n: number, style: PageChrome["numbering"]) => (style === "tibetan" ? toTibetanDigits(n) : style === "arabic" ? String(n) : "");

function gapDom(fillPx: number, chrome: PageChrome, endingPage: number, inline: boolean): HTMLElement {
  const el = document.createElement(inline ? "span" : "div");
  el.className = "page-gap";
  el.contentEditable = "false";
  el.setAttribute("aria-hidden", "true");
  const m = chrome.marginsMm;
  el.style.setProperty("--fill", `${Math.max(0, fillPx)}px`);
  el.style.setProperty("--mb", `${m.bottom}mm`);
  el.style.setProperty("--mt", `${m.top}mm`);
  const label = number(endingPage, chrome.numbering);
  el.innerHTML = `<span class="pg-end"><span class="pg-num">${label}</span></span><span class="pg-desk"></span><span class="pg-top"></span>`;
  return el;
}

function buildDecorations(doc: PMNode, layout: PaginationResult | null, chrome: PageChrome | null): DecorationSet {
  if (!layout || !chrome) return DecorationSet.empty;
  const decos: Decoration[] = [];
  const first = doc.firstChild;
  if (first) decos.push(Decoration.node(0, first.nodeSize, { class: "page-start" }));
  for (const br of layout.breaks) {
    const b = findBlock(doc, br.blockId);
    if (!b) continue; // document changed since layout; the next layout run fixes it
    const fill = layout.contentHeightPx - (layout.usedPx[br.page - 1] ?? 0);
    const endingPage = chrome.start + br.page - 1;
    let pos: number | null = b.pos;
    let inline = false;
    if (br.at.kind === "offset") {
      pos = posAtOffset(b.node, b.pos, br.at.offset);
      inline = true;
    } else if (br.at.kind === "line") pos = posAtLine(b.node, b.pos, br.at.line);
    else decos.push(Decoration.node(b.pos, b.pos + b.node.nodeSize, { class: "page-start" }));
    if (pos === null) continue;
    decos.push(
      Decoration.widget(pos, () => gapDom(fill, chrome, endingPage, inline), {
        side: -1,
        ignoreSelection: true,
        key: `gap-${br.page}-${fill.toFixed(1)}-${chrome.numbering}-${endingPage}-${inline}`,
      }),
    );
  }
  return DecorationSet.create(doc, decos);
}

export const Pagination = Extension.create({
  name: "pagination",
  addProseMirrorPlugins() {
    return [
      new Plugin<PState>({
        key: paginationKey,
        state: {
          init: () => ({ layout: null, chrome: null, decos: DecorationSet.empty }),
          apply(tr, prev) {
            const meta = tr.getMeta(paginationKey) as { layout: PaginationResult; chrome: PageChrome } | undefined;
            if (meta) return { ...meta, decos: buildDecorations(tr.doc, meta.layout, meta.chrome) };
            // Until the next layout arrives, keep the gaps where they were.
            return tr.docChanged ? { ...prev, decos: prev.decos.map(tr.mapping, tr.doc) } : prev;
          },
        },
        props: { decorations: (state) => paginationKey.getState(state)?.decos },
      }),
    ];
  },
});

export function applyLayout(view: EditorView, layout: PaginationResult, chrome: PageChrome) {
  view.dispatch(view.state.tr.setMeta(paginationKey, { layout, chrome }).setMeta("addToHistory", false));
}

/**
 * Runs pagination on print HTML in a hidden iframe. Requests are coalesced:
 * only the newest document is laid out.
 */
export class LayoutRunner {
  private frame: HTMLIFrameElement;
  private running = false;
  private pending: { html: string; contentHeightPx: number; done: (r: PaginationResult) => void } | null = null;

  constructor() {
    this.frame = document.createElement("iframe");
    this.frame.setAttribute("aria-hidden", "true");
    this.frame.tabIndex = -1;
    Object.assign(this.frame.style, { position: "fixed", left: "-20000px", top: "0", width: "2400px", height: "1200px", visibility: "hidden", border: "0" });
    document.body.appendChild(this.frame);
  }

  request(html: string, contentHeightPx: number, done: (r: PaginationResult) => void) {
    this.pending = { html, contentHeightPx, done };
    if (!this.running) void this.drain();
  }

  private async drain() {
    this.running = true;
    while (this.pending) {
      const job = this.pending;
      this.pending = null;
      try {
        const result = await this.run(job.html, job.contentHeightPx);
        if (!this.pending) job.done(result); // a newer request supersedes this result
      } catch (e) {
        console.error("layout failed", e);
      }
    }
    this.running = false;
  }

  private run(html: string, contentHeightPx: number): Promise<PaginationResult> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      this.frame.onload = async () => {
        URL.revokeObjectURL(url);
        try {
          const d = this.frame.contentDocument!;
          await d.fonts.ready;
          resolve(paginateDocument(d.body, contentHeightPx));
        } catch (e) {
          reject(e);
        }
      };
      this.frame.src = url;
    });
  }

  destroy() {
    this.frame.remove();
  }
}

/** Where each page starts in the editor document (a text position inside its first block). */
export function pageStarts(doc: PMNode, layout: PaginationResult): number[] {
  const starts = [doc.firstChild ? 1 : 0];
  for (const br of layout.breaks) {
    const b = findBlock(doc, br.blockId);
    if (!b) continue;
    const pos = br.at.kind === "offset" ? posAtOffset(b.node, b.pos, br.at.offset)
      : br.at.kind === "line" ? posAtLine(b.node, b.pos, br.at.line)
      : b.pos;
    if (pos !== null) starts[br.page] = Math.min(doc.content.size, pos + (br.at.kind === "offset" ? 0 : 1));
  }
  return starts;
}

export const pageLabel = (n: number, style: PageChrome["numbering"]) => number(n, style) || String(n);
