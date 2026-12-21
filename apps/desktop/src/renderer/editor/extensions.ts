/**
 * Tiptap/ProseMirror schema for the editor. This is an *editing view* of a
 * Choekay document, not its storage format: convert.ts maps between the two,
 * so the editor can change without touching saved documents.
 */
import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

const BLOCKS_WITH_ID = ["paragraph", "heading", "verse", "mantra", "colophon", "pageBreak"];

/** Stable block ids and per-block language, kept as node attributes. */
export const BlockAttributes = Extension.create({
  name: "blockAttributes",
  addGlobalAttributes() {
    return [
      {
        types: BLOCKS_WITH_ID,
        attributes: {
          blockId: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-block-id"),
            renderHTML: (a) => (a.blockId ? { "data-block-id": a.blockId } : {}),
          },
          lang: {
            default: null,
            parseHTML: (el) => el.getAttribute("lang"),
            renderHTML: (a) => (a.lang ? { lang: a.lang } : {}),
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    // Splitting a block copies its attributes, which would duplicate the id.
    // Give every block without a unique id a fresh one.
    return [
      new Plugin({
        key: new PluginKey("uniqueBlockIds"),
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((t) => t.docChanged)) return null;
          const seen = new Set<string>();
          const tr = state.tr;
          state.doc.descendants((node, pos) => {
            if (!BLOCKS_WITH_ID.includes(node.type.name)) return;
            const id = node.attrs.blockId as string | null;
            if (!id || seen.has(id)) tr.setNodeAttribute(pos, "blockId", crypto.randomUUID());
            else seen.add(id);
          });
          return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
        },
      }),
    ];
  },
});

export const Verse = Node.create({
  name: "verse",
  group: "block",
  content: "verseLine+",
  defining: true,
  parseHTML: () => [{ tag: "div.verse" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { class: "verse" }), 0],
});

export const VerseLine = Node.create({
  name: "verseLine",
  content: "inline*",
  defining: true,
  parseHTML: () => [{ tag: "div.line" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { class: "line" }), 0],
});

export const Mantra = Node.create({
  name: "mantra",
  group: "block",
  content: "inline*",
  defining: true,
  parseHTML: () => [{ tag: "p.mantra" }],
  renderHTML: ({ HTMLAttributes }) => ["p", mergeAttributes(HTMLAttributes, { class: "mantra", spellcheck: "false" }), 0],
});

export const Colophon = Node.create({
  name: "colophon",
  group: "block",
  content: "inline*",
  defining: true,
  parseHTML: () => [{ tag: "p.colophon" }],
  renderHTML: ({ HTMLAttributes }) => ["p", mergeAttributes(HTMLAttributes, { class: "colophon" }), 0],
});

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div.page-break" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { class: "page-break", contenteditable: "false" })],
  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: this.name }),
    };
  },
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.insertPageBreak() };
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: { insertPageBreak: () => ReturnType };
  }
}
