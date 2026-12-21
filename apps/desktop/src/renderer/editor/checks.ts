/** Run text validation over every textblock and map findings to editor positions. */
import type { Node as PMNode } from "@tiptap/pm/model";
import { validateTibetan, type Finding } from "@choekay/text";

export interface PositionedFinding extends Finding {
  from: number;
  to: number;
  blockText: string;
}

export function checkDocument(doc: PMNode): PositionedFinding[] {
  const out: PositionedFinding[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Build textContent with an offset → position map (hard breaks have no text).
    let text = "";
    const map: number[] = [];
    node.descendants((child, childPos) => {
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) map.push(pos + 1 + childPos + i);
        text += child.text!;
      } else if (child.type.name === "hardBreak") {
        map.push(pos + 1 + childPos);
        text += "\n";
      }
    });
    map.push(pos + node.nodeSize - 1);
    for (const f of validateTibetan(text)) {
      out.push({ ...f, from: map[f.offset]!, to: map[f.offset + f.length] ?? map[f.offset]! + f.length, blockText: text });
    }
    return false;
  });
  return out;
}
