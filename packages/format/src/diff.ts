/**
 * Differences between two versions of a document, block by block.
 *
 * Blocks are matched by their stable id first and by identical text
 * otherwise (copies of one document share ids; separately made documents
 * do not). Changed blocks get a word/syllable-level diff for display.
 */
import type { Block, ChoekayDocument, Inline } from "./model";

export type DiffPart = { kind: "same" | "added" | "removed"; text: string };
export type BlockChange =
  | { kind: "same"; a: Block; b: Block }
  | { kind: "changed"; a: Block; b: Block; parts: DiffPart[] }
  | { kind: "removed"; a: Block }
  | { kind: "added"; b: Block };

const inlineText = (l: Inline[]) => l.map((i) => (i.type === "text" ? i.text : "\n")).join("");
export function blockText(b: Block): string {
  if (b.type === "pageBreak") return "— page break —";
  if (b.type === "verse") return b.lines.map(inlineText).join("\n");
  return inlineText(b.content);
}
/** Equal including formatting and block type (not only the text). */
const sameBlock = (a: Block, b: Block) => JSON.stringify({ ...a, id: "" }) === JSON.stringify({ ...b, id: "" });

/** Longest common subsequence alignment of two lists. */
function lcs<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): [number, number][] {
  const n = a.length;
  const m = b.length;
  const t: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i]![j] = eq(a[i]!, b[j]!) ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (eq(a[i]!, b[j]!)) { pairs.push([i, j]); i++; j++; }
    else if (t[i + 1]![j]! >= t[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

/** Word/syllable-level differences of two texts. */
export function textDiff(a: string, b: string): DiffPart[] {
  // A syllable keeps its tsheg or shad: matching on bare tshegs would
  // interleave unrelated syllables in the display.
  const tok = (s: string) => s.match(/[^\s\u0F0B-\u0F14]+[\u0F0B-\u0F14]*|\s+|[\u0F0B-\u0F14]+/gu) ?? [];
  const ta = tok(a);
  const tb = tok(b);
  if (ta.length * tb.length > 4_000_000) return [{ kind: "removed", text: a }, { kind: "added", text: b }];
  const out: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  for (const [pi, pj] of lcs(ta, tb, (x, y) => x === y)) {
    while (i < pi) push("removed", ta[i++]!);
    while (j < pj) push("added", tb[j++]!);
    push("same", ta[i++]!);
    j++;
  }
  while (i < ta.length) push("removed", ta[i++]!);
  while (j < tb.length) push("added", tb[j++]!);
  return out;
}

/** The block-level changes from document a to document b, in reading order. */
export function diffDocuments(a: ChoekayDocument, b: ChoekayDocument): BlockChange[] {
  const A = a.body;
  const B = b.body;
  const pairs = lcs(A, B, (x, y) => x.id === y.id || sameBlock(x, y));
  const out: BlockChange[] = [];
  let i = 0;
  let j = 0;
  const flush = (ti: number, tj: number) => {
    while (i < ti) out.push({ kind: "removed", a: A[i++]! });
    while (j < tj) out.push({ kind: "added", b: B[j++]! });
  };
  for (const [pi, pj] of pairs) {
    flush(pi, pj);
    const x = A[i++]!;
    const y = B[j++]!;
    out.push(sameBlock(x, y) ? { kind: "same", a: x, b: y } : { kind: "changed", a: x, b: y, parts: textDiff(blockText(x), blockText(y)) });
  }
  flush(A.length, B.length);
  return out;
}

/**
 * Merge: for every change, keep a's block or take b's. `takeB[k]` refers to
 * the k-th non-"same" change of diffDocuments(a, b). Returns a's body with
 * the chosen changes applied.
 */
export function applyChanges(changes: BlockChange[], takeB: boolean[]): Block[] {
  const body: Block[] = [];
  let k = 0;
  for (const c of changes) {
    if (c.kind === "same") { body.push(c.a); continue; }
    const b = takeB[k++] ?? false;
    if (c.kind === "changed") body.push(b ? c.b : c.a);
    else if (c.kind === "removed") { if (!b) body.push(c.a); }
    else if (b) body.push(c.b);
  }
  return body;
}
