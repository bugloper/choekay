/**
 * Spelling underlines for Dzongkha and Tibetan (syllable structure, see
 * @choekay/text spell.ts). Mantras and Sanskrit paragraphs are not checked.
 * Words added to the dictionary are kept on this computer.
 */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { checkSyllable } from "@choekay/text";

const CHECKED = /^(bo|dz)(-|$)/;
const DICT_KEY = "choekay.dictionary";
export const spellKey = new PluginKey<DecorationSet>("spell");

let dictionary = new Set<string>(loadDictionary());
const listeners = new Set<() => void>();
function loadDictionary(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DICT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}
export function addToDictionary(word: string) {
  dictionary = new Set([...dictionary, word]);
  localStorage.setItem(DICT_KEY, JSON.stringify([...dictionary].sort()));
  listeners.forEach((f) => f());
}
export function removeFromDictionary(word: string) {
  dictionary = new Set([...dictionary].filter((w) => w !== word));
  localStorage.setItem(DICT_KEY, JSON.stringify([...dictionary].sort()));
  listeners.forEach((f) => f());
}
export const dictionaryWords = () => [...dictionary].sort();
export function onDictionaryChange(f: () => void) {
  listeners.add(f);
  return () => listeners.delete(f);
}

const cache = new Map<string, string | null>();
function problem(syl: string): string | null {
  let r = cache.get(syl);
  if (r === undefined) {
    const c = checkSyllable(syl);
    r = "ok" in c && !c.ok ? c.reason : null;
    cache.set(syl, r);
  }
  return r;
}

export interface SpellingIssueAt { from: number; to: number; syllable: string; reason: string }

/** Unusual syllables in the document, with their positions. */
export function spellingIssues(doc: PMNode, docLang: string): SpellingIssueAt[] {
  const out: SpellingIssueAt[] = [];
  const walk = (node: PMNode, pos: number, lang: string) => {
    if (node.type.name === "mantra") return;
    const l = (node.attrs.lang as string | null) || lang;
    if (node.isTextblock) {
      if (!CHECKED.test(l)) return;
      node.forEach((child, off) => {
        if (!child.isText) return;
        const re = /[\u0F40-\u0FBC]+/gu;
        for (let m = re.exec(child.text!); m; m = re.exec(child.text!)) {
          if (dictionary.has(m[0])) continue;
          const reason = problem(m[0]);
          if (reason) out.push({ from: pos + 1 + off + m.index, to: pos + 1 + off + m.index + m[0].length, syllable: m[0], reason });
        }
      });
      return;
    }
    node.forEach((child, off) => walk(child, pos + 1 + off, l));
  };
  doc.forEach((child, off) => walk(child, off, docLang));
  return out;
}

export const Spelling = Extension.create<{ getDocLang: () => string; enabled: () => boolean }>({
  name: "spelling",
  addOptions: () => ({ getDocLang: () => "dz", enabled: () => true }),
  addProseMirrorPlugins() {
    const { getDocLang, enabled } = this.options;
    const decorate = (doc: PMNode) => (enabled()
      ? DecorationSet.create(doc, spellingIssues(doc, getDocLang()).map((i) => Decoration.inline(i.from, i.to, { class: "misspelt", title: `Unusual spelling: ${i.reason}` })))
      : DecorationSet.empty);
    return [
      new Plugin<DecorationSet>({
        key: spellKey,
        state: {
          init: (_c, state) => decorate(state.doc),
          apply: (tr, old) => (tr.docChanged || tr.getMeta(spellKey) ? decorate(tr.doc) : old.map(tr.mapping, tr.doc)),
        },
        props: { decorations: (state) => spellKey.getState(state) },
        view: (view) => {
          // Re-check when the dictionary changes.
          const off = onDictionaryChange(() => view.dispatch(view.state.tr.setMeta(spellKey, true)));
          return { destroy: () => { off(); } };
        },
      }),
    ];
  },
});
