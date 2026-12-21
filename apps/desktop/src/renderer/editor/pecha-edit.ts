/**
 * Editing the pecha in place.
 *
 * The pecha shows the document's text as one continuous flow (pechaFlowHtml:
 * blocks and verse lines joined by a space, hard breaks as a space). An edit
 * made on a pecha side is a replacement in that flow: [from, to) → text. This
 * module maps flow offsets back to positions in the editor document, so the
 * edit lands in the same ProseMirror document that Write shows (one text, one
 * undo history, saved the same way).
 *
 * The flow is NFC (the storage form the pecha renders); the editor may hold
 * text as typed. Offsets are mapped per block through the normalization, so
 * typed text is never rewritten here: normalization happens on save, as for
 * Write, and is reported there.
 */
import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

interface Segment {
  node: PMNode;
  /** Position of the node's content start. */
  pos: number;
  raw: string;
  nfc: string;
  /** Flow offset of the segment's first character. */
  start: number;
}

const TEXT_BLOCKS = new Set(["paragraph", "heading", "mantra", "colophon"]);

/** The flow's segments, in the order and with the rules of pechaFlowHtml. */
export function pechaSegments(doc: PMNode): Segment[] {
  const segs: Segment[] = [];
  let at = 0;
  const add = (node: PMNode, pos: number) => {
    let raw = "";
    node.forEach((c) => { raw += c.isText ? c.text! : c.type.name === "hardBreak" ? " " : ""; });
    if (!raw.trim()) return;
    if (segs.length) at += 1; // the space between blocks
    const nfc = raw.normalize("NFC");
    segs.push({ node, pos, raw, nfc, start: at });
    at += nfc.length;
  };
  doc.forEach((node, pos) => {
    if (node.type.name === "verse") node.forEach((line, off) => add(line, pos + 1 + off + 1));
    else if (TEXT_BLOCKS.has(node.type.name)) add(node, pos + 1);
  });
  return segs;
}

export const flowText = (segs: Segment[]) => segs.map((s) => s.nfc).join(" ");

/** Offset in the typed text for an offset in its NFC form. */
function rawOffset(s: Segment, o: number): number {
  if (s.raw === s.nfc) return o;
  let lo = 0;
  let hi = s.raw.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (s.raw.slice(0, mid).normalize("NFC").length >= o) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Document position for a raw offset in the segment (a hard break counts as one character). */
function docPos(s: Segment, r: number): number {
  let p = s.pos;
  let left = r;
  let out: number | null = null;
  s.node.forEach((c) => {
    if (out !== null) return;
    const len = c.isText ? c.text!.length : c.type.name === "hardBreak" ? 1 : 0;
    if (left <= len && c.isText) out = p + left;
    else if (left === 0) out = p;
    left -= len;
    p += c.nodeSize;
  });
  return out ?? p;
}

function flowToDoc(doc: PMNode, segs: Segment[], o: number): number {
  for (const s of segs) if (o >= s.start && o <= s.start + s.nfc.length) return docPos(s, rawOffset(s, o - s.start));
  if (segs.length) {
    const last = segs[segs.length - 1]!;
    return docPos(last, last.raw.length);
  }
  // Empty document: the first block that holds text.
  let first: number | null = null;
  doc.descendants((n, pos) => {
    if (first === null && n.isTextblock) first = pos + 1;
    return first === null;
  });
  return first ?? 1;
}

/** Replace flow[from, to) with text in the editor document. */
export function applyFlowEdit(editor: Editor, from: number, to: number, text: string) {
  const { state } = editor;
  const segs = pechaSegments(state.doc);
  const a = flowToDoc(state.doc, segs, from);
  const b = flowToDoc(state.doc, segs, to);
  const tr = text ? state.tr.insertText(text, a, b) : state.tr.delete(a, b);
  editor.view.dispatch(tr);
}

/**
 * The single replacement that turns before into after, placed so that it ends
 * at caret (the cursor after the edit) when the text alone is ambiguous.
 */
export function flowDiff(before: string, after: string, caret: number): { from: number; to: number; text: string } | null {
  if (before === after) return null;
  const maxSuffix = Math.min(before.length, after.length, Math.max(0, after.length - caret));
  let s = 0;
  while (s < maxSuffix && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  const maxPrefix = Math.min(before.length - s, after.length - s);
  let p = 0;
  while (p < maxPrefix && before[p] === after[p]) p++;
  return { from: p, to: before.length - s, text: after.slice(p, after.length - s) };
}
