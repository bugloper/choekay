import { expect, test } from "bun:test";
import { defaultPechaLayout } from "@choekay/format";
import { LayoutHistory } from "./layout-history";

const L = (w: number) => ({ ...defaultPechaLayout("t"), leaf: { widthMm: w, heightMm: 95 } });

test("layout and text undo interleave in the order they were made", () => {
  const h = new LayoutHistory();
  const a = L(500), b = L(510);
  h.record(a, b, 3, 0); // layout change after 3 text steps
  // 2 more text steps: depth 5, so undo goes to the text first.
  expect(h.undo(5)).toBeNull();
  expect(h.undo(4)).toBeNull();
  expect(h.undo(3)).toEqual({ layout: a });
  expect(h.undo(3)).toBeNull(); // then the earlier text
  // Redo: the layout first (at depth 3), then text.
  expect(h.redo(2)).toBeNull();
  expect(h.redo(3)).toEqual({ layout: b });
  expect(h.redo(3)).toBeNull();
});

test("quick successive changes merge; typing clears redo; undo of creating the layout", () => {
  const h = new LayoutHistory();
  h.record(undefined, L(500), 0, 0);
  h.record(L(500), L(51), 0, 5000);
  h.record(L(51), L(510), 0, 5300); // typing "510" into a field
  expect(h.undo(0)).toEqual({ layout: L(500) });
  h.textEdited();
  expect(h.redo(0)).toBeNull();
  expect(h.undo(0)).toEqual({ layout: undefined });
});
