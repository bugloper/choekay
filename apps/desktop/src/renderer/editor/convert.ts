/**
 * Editor JSON (Tiptap/ProseMirror) ⇄ Choekay document.
 *
 * Text is normalized to the storage form (NFC) on the way out; every change
 * is counted and reported to the user, never applied silently.
 */
import type { JSONContent } from "@tiptap/core";
import { newId, type Block, type ChoekayDocument, type Inline, type Mark, type Align } from "@choekay/format";
import { normalizeForStorage, type NormalizationChange } from "@choekay/text";

const ALIGN_IN: Record<string, Align> = { left: "start", center: "center", right: "end", justify: "justify" };
const ALIGN_OUT: Record<Align, string> = { start: "left", center: "center", end: "right", justify: "justify" };

function marksOut(marks: JSONContent["marks"]): Mark[] | undefined {
  const out: Mark[] = [];
  for (const m of marks ?? []) {
    if (m.type === "bold" || m.type === "italic" || m.type === "underline" || m.type === "strike") out.push({ type: m.type });
  }
  return out.length ? out : undefined;
}

function inlinesOut(content: JSONContent[] | undefined, changes: NormalizationChange[]): Inline[] {
  const out: Inline[] = [];
  for (const n of content ?? []) {
    if (n.type === "hardBreak") out.push({ type: "hardBreak" });
    else if (n.type === "text" && n.text) {
      const r = normalizeForStorage(n.text);
      changes.push(...r.changes);
      const marks = marksOut(n.marks);
      const prev = out[out.length - 1];
      // Merge adjacent runs with identical marks (ProseMirror may split them).
      if (prev && prev.type === "text" && JSON.stringify(prev.marks) === JSON.stringify(marks)) prev.text = (prev.text + r.text).normalize("NFC");
      else out.push(marks ? { type: "text", text: r.text, marks } : { type: "text", text: r.text });
    }
  }
  return out;
}

export function toChoekay(json: JSONContent, base: ChoekayDocument): { doc: ChoekayDocument; changes: NormalizationChange[] } {
  const changes: NormalizationChange[] = [];
  const body: Block[] = [];
  for (const n of json.content ?? []) {
    const id = (n.attrs?.blockId as string) || newId();
    const lang = (n.attrs?.lang as string) || undefined;
    const common = lang ? { id, lang } : { id };
    switch (n.type) {
      case "paragraph": {
        const align = ALIGN_IN[n.attrs?.textAlign as string];
        body.push({ type: "paragraph", ...common, ...(align && align !== "start" ? { align } : {}), content: inlinesOut(n.content, changes) });
        break;
      }
      case "heading": {
        const align = ALIGN_IN[n.attrs?.textAlign as string];
        body.push({ type: "heading", ...common, level: Math.min(3, Math.max(1, Number(n.attrs?.level) || 1)) as 1 | 2 | 3, ...(align && align !== "start" ? { align } : {}), content: inlinesOut(n.content, changes) });
        break;
      }
      case "verse":
        body.push({ type: "verse", ...common, lines: (n.content ?? []).map((l) => inlinesOut(l.content, changes)) });
        break;
      case "mantra":
        body.push({ type: "mantra", ...common, content: inlinesOut(n.content, changes) });
        break;
      case "colophon":
        body.push({ type: "colophon", ...common, content: inlinesOut(n.content, changes) });
        break;
      case "pageBreak":
        body.push({ type: "pageBreak", id });
        break;
      default:
        throw new Error(`editor node "${n.type}" has no Choekay mapping`);
    }
  }
  return { doc: { ...base, body, metadata: { ...base.metadata, modified: new Date().toISOString() } }, changes };
}

function inlinesIn(list: Inline[]): JSONContent[] {
  return list.map((i) =>
    i.type === "hardBreak"
      ? { type: "hardBreak" }
      : { type: "text", text: i.text, ...(i.marks?.length ? { marks: i.marks.filter((m) => ["bold", "italic", "underline", "strike"].includes(m.type)).map((m) => ({ type: m.type })) } : {}) },
  );
}

export function fromChoekay(doc: ChoekayDocument): JSONContent {
  const content: JSONContent[] = doc.body.map((b) => {
    const attrs: Record<string, unknown> = { blockId: b.id, lang: b.lang ?? null };
    switch (b.type) {
      case "paragraph": return { type: "paragraph", attrs: { ...attrs, textAlign: b.align ? ALIGN_OUT[b.align] : null }, content: inlinesIn(b.content) };
      case "heading": return { type: "heading", attrs: { ...attrs, level: b.level, textAlign: b.align ? ALIGN_OUT[b.align] : null }, content: inlinesIn(b.content) };
      case "verse": return { type: "verse", attrs, content: b.lines.map((l) => ({ type: "verseLine", content: inlinesIn(l) })) };
      case "mantra": return { type: "mantra", attrs, content: inlinesIn(b.content) };
      case "colophon": return { type: "colophon", attrs, content: inlinesIn(b.content) };
      case "pageBreak": return { type: "pageBreak", attrs };
    }
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}
