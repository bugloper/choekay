/**
 * Live Tibetan justification in the editor, using the same measurement as
 * print (@choekay/render measureTshegMargins).
 *
 * Tshegs in justified Tibetan paragraphs are wrapped by inline decorations
 * (ProseMirror renders the spans). Their margins are written to a separate
 * <style> element, not to the editor DOM, so ProseMirror never sees a DOM
 * mutation it would try to "repair".
 */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { measureTshegMargins } from "@choekay/render";

const TIB = /^(bo|dz|sa-Tibt)(-|$)/;
const key = new PluginKey<DecorationSet>("tibetanJustify");

function isTibetanJustified(node: PMNode, docLang: string): boolean {
  return node.type.name === "paragraph" && node.attrs.textAlign === "justify" && TIB.test((node.attrs.lang as string) || docLang);
}

function decorations(doc: PMNode, docLang: string): DecorationSet {
  const decos: Decoration[] = [];
  doc.forEach((node, offset) => {
    if (!isTibetanJustified(node, docLang)) return;
    const blockId = node.attrs.blockId as string;
    let k = 0;
    node.descendants((child, pos) => {
      if (!child.isText) return;
      const text = child.text!;
      for (let i = text.indexOf("\u0F0B"); i >= 0; i = text.indexOf("\u0F0B", i + 1)) {
        const from = offset + 1 + pos + i;
        decos.push(Decoration.inline(from, from + 1, { class: "tj", "data-tj": `${blockId}:${k++}` }));
      }
    });
  });
  return DecorationSet.create(doc, decos);
}

export const TibetanJustify = Extension.create<{ getDocLang: () => string }>({
  name: "tibetanJustify",
  addOptions: () => ({ getDocLang: () => "dz" }),
  addProseMirrorPlugins() {
    const getDocLang = this.options.getDocLang;
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_c, state) => decorations(state.doc, getDocLang()),
          apply: (tr, old) => (tr.docChanged || tr.getMeta(key) ? decorations(tr.doc, getDocLang()) : old),
        },
        props: { decorations: (state) => key.getState(state) },
        view: (view) => {
          const sheet = document.createElement("style");
          document.head.appendChild(sheet);
          let frame = 0;
          const run = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
              sheet.textContent = ""; // measure natural layout
              const rules: string[] = [];
              for (const el of Array.from(view.dom.querySelectorAll<HTMLElement>("p[style*='justify']"))) {
                const spans = Array.from(el.querySelectorAll<HTMLElement>("span.tj"));
                if (!spans.length) continue;
                measureTshegMargins(el, spans, false).forEach((m, i) => {
                  if (m > 0) rules.push(`span.tj[data-tj="${spans[i]!.dataset.tj}"]{margin-inline-end:${m.toFixed(3)}px}`);
                });
              }
              sheet.textContent = rules.join("\n");
            });
          };
          const ro = new ResizeObserver(run);
          ro.observe(view.dom);
          document.fonts.ready.then(run);
          run();
          return { update: run, destroy: () => { ro.disconnect(); sheet.remove(); cancelAnimationFrame(frame); } };
        },
      }),
    ];
  },
});
