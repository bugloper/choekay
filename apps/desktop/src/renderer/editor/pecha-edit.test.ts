import { expect, test } from "bun:test";
import { getSchema, type Editor, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { EditorState } from "@tiptap/pm/state";
import { pechaFlowHtml } from "@choekay/render";
import { emptyDocument } from "@choekay/format";
import { BlockAttributes, Colophon, Mantra, PageBreak, Verse, VerseLine } from "./extensions";
import { toChoekay } from "./convert";
import { applyFlowEdit, flowDiff, flowText, pechaSegments } from "./pecha-edit";

const schema = getSchema([StarterKit, BlockAttributes, Verse, VerseLine, Mantra, Colophon, PageBreak]);

/** Just enough of an editor for applyFlowEdit: state plus dispatch. */
function fakeEditor(json: JSONContent) {
  const ed = { state: EditorState.create({ schema, doc: schema.nodeFromJSON(json) }) } as unknown as Editor & { state: EditorState };
  (ed as { view: unknown }).view = { dispatch: (tr: Parameters<EditorState["apply"]>[0]) => { (ed as { state: EditorState }).state = ed.state.apply(tr); } };
  return ed;
}

const p = (id: string, ...content: JSONContent[]): JSONContent => ({ type: "paragraph", attrs: { blockId: id }, content });
const t = (text: string): JSONContent => ({ type: "text", text });

const sample: JSONContent = {
  type: "doc",
  content: [
    p("a", t("ཀ་ཁ་"), { type: "hardBreak" }, t("ག་")),
    p("empty"),
    p("ws", t("  ")),
    { type: "pageBreak", attrs: { blockId: "pb" } },
    { type: "verse", attrs: { blockId: "v" }, content: [{ type: "verseLine", content: [t("ང་ཅ།")] }, { type: "verseLine", content: [t("ཆ་ཇ།")] }] },
    p("b", t("ཉ་ཏ།")),
  ],
};

/** Text of the flow the pecha actually renders. */
function renderedFlow(json: JSONContent): string {
  const html = pechaFlowHtml(toChoekay(json, emptyDocument("t", "bo")).doc);
  return html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
}

test("segments follow the rendered pecha flow exactly", () => {
  const segs = pechaSegments(schema.nodeFromJSON(sample));
  expect(flowText(segs)).toBe("ཀ་ཁ་ ག་ ང་ཅ། ཆ་ཇ། ཉ་ཏ།");
  expect(flowText(segs)).toBe(renderedFlow(sample));
});

test("an edit inside a block lands at the same place in the document", () => {
  const ed = fakeEditor(sample);
  const flow = flowText(pechaSegments(ed.state.doc));
  const at = flow.indexOf("ཅ");
  applyFlowEdit(ed, at, at + 1, "ཆ");
  expect(flowText(pechaSegments(ed.state.doc))).toBe(flow.slice(0, at) + "ཆ" + flow.slice(at + 1));
  expect(ed.state.doc.child(4).child(0).textContent).toBe("ང་ཆ།");
});

test("deleting the space between two blocks joins them", () => {
  const ed = fakeEditor({ type: "doc", content: [p("a", t("ཀ་")), p("b", t("ཁ་"))] });
  applyFlowEdit(ed, 2, 3, "");
  expect(ed.state.doc.childCount).toBe(1);
  expect(ed.state.doc.textContent).toBe("ཀ་ཁ་");
});

test("typing into an empty document goes into its first block", () => {
  const ed = fakeEditor({ type: "doc", content: [p("a")] });
  applyFlowEdit(ed, 0, 0, "ཀ་");
  expect(flowText(pechaSegments(ed.state.doc))).toBe("ཀ་");
});

test("text held in another canonical order is mapped, not rewritten", () => {
  // U+0F7A U+0F71 sorts to U+0F71 U+0F7A in NFC; the typed order stays in the document.
  const typed = "ཀ\u0F7A\u0F71་ཁ";
  const ed = fakeEditor({ type: "doc", content: [p("a", t(typed))] });
  const flow = flowText(pechaSegments(ed.state.doc));
  expect(flow).toBe(typed.normalize("NFC"));
  const at = flow.indexOf("ཁ");
  applyFlowEdit(ed, at, at + 1, "ག");
  expect(ed.state.doc.textContent).toBe("ཀ\u0F7A\u0F71་ག");
});

test("flowDiff places an ambiguous edit at the caret", () => {
  // Typing a second "ཀ" after the first: the text alone cannot tell which one is new.
  expect(flowDiff("ཀ་", "ཀཀ་", 2)).toEqual({ from: 1, to: 1, text: "ཀ" });
  expect(flowDiff("ཀ་", "ཀཀ་", 1)).toEqual({ from: 0, to: 0, text: "ཀ" });
  expect(flowDiff("ཀ་ཁ", "ཀ་ཁ", 3)).toBeNull();
});
