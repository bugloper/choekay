/**
 * Find and replace in the editor.
 *
 * Matches are found per text block (a match never spans two paragraphs) and
 * highlighted with decorations. The query and the replacement are
 * normalized to NFC, the form Choekay stores text in. Replacing is always
 * an explicit action and one undo step (Replace All included).
 */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

export interface FindState {
  query: string;
  caseSensitive: boolean;
  matches: { from: number; to: number }[];
  current: number;
  decorations: DecorationSet;
}

export const findKey = new PluginKey<FindState>("find");
const empty = (doc: PMNode): FindState => ({ query: "", caseSensitive: false, matches: [], current: -1, decorations: DecorationSet.empty });

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function search(doc: PMNode, query: string, caseSensitive: boolean): { from: number; to: number }[] {
  if (!query) return [];
  const re = new RegExp(escape(query.normalize("NFC")), caseSensitive ? "gu" : "giu");
  const out: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // The block's text, with the document position of each character.
    let text = "";
    const at: number[] = [];
    node.forEach((child, off) => {
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) at.push(pos + 1 + off + i);
        text += child.text;
      } else {
        at.push(pos + 1 + off);
        text += "\uFFFC"; // a line break: never part of a match
      }
    });
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      out.push({ from: at[m.index]!, to: at[m.index + m[0].length - 1]! + 1 });
    }
    return false;
  });
  return out;
}

function build(doc: PMNode, query: string, caseSensitive: boolean, near: number): FindState {
  const matches = search(doc, query, caseSensitive);
  let current = matches.findIndex((m) => m.from >= near);
  if (current < 0) current = matches.length ? 0 : -1;
  return { query, caseSensitive, matches, current, decorations: decorate(doc, matches, current) };
}

function decorate(doc: PMNode, matches: { from: number; to: number }[], current: number) {
  return DecorationSet.create(doc, matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? "find-hit current" : "find-hit" })));
}

export const Find = Extension.create({
  name: "find",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: (_c, state) => empty(state.doc),
          apply(tr, prev, _old, state): FindState {
            const meta = tr.getMeta(findKey) as Partial<FindState> | undefined;
            if (meta && "query" in meta) return build(state.doc, meta.query ?? "", meta.caseSensitive ?? prev.caseSensitive, state.selection.from);
            if (meta && "current" in meta) return { ...prev, current: meta.current!, decorations: decorate(state.doc, prev.matches, meta.current!) };
            if (tr.docChanged && prev.query) {
              const s = build(state.doc, prev.query, prev.caseSensitive, tr.mapping.map(prev.matches[prev.current]?.from ?? 0));
              return s;
            }
            return prev;
          },
        },
        props: { decorations: (state) => findKey.getState(state)?.decorations },
      }),
    ];
  },
});

export const findState = (state: EditorState) => findKey.getState(state)!;

export function setQuery(view: EditorView, query: string, caseSensitive: boolean) {
  view.dispatch(view.state.tr.setMeta(findKey, { query, caseSensitive }));
  reveal(view);
}

/** Move to the next (dir 1) or previous (dir -1) match and scroll to it. */
export function step(view: EditorView, dir: 1 | -1) {
  const s = findState(view.state);
  if (!s.matches.length) return;
  const current = (s.current + dir + s.matches.length) % s.matches.length;
  view.dispatch(view.state.tr.setMeta(findKey, { current }));
  reveal(view);
}

function reveal(view: EditorView) {
  const s = findState(view.state);
  const m = s.matches[s.current];
  if (!m) return;
  const tr: Transaction = view.state.tr.setSelection(TextSelection.create(view.state.doc, m.from, m.to)).scrollIntoView();
  view.dispatch(tr);
}

export function replaceCurrent(view: EditorView, replacement: string) {
  const s = findState(view.state);
  const m = s.matches[s.current];
  if (!m) return;
  const text = replacement.normalize("NFC");
  const tr = text ? view.state.tr.insertText(text, m.from, m.to) : view.state.tr.delete(m.from, m.to);
  view.dispatch(tr);
  reveal(view);
}

/** Replace every match in one step; returns how many were replaced. */
export function replaceAll(view: EditorView, replacement: string): number {
  const s = findState(view.state);
  if (!s.matches.length) return 0;
  const text = replacement.normalize("NFC");
  const tr = view.state.tr;
  for (const m of [...s.matches].reverse()) {
    if (text) tr.insertText(text, m.from, m.to);
    else tr.delete(m.from, m.to);
  }
  view.dispatch(tr);
  return s.matches.length;
}

export function clearFind(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(findKey, { query: "" }));
}
