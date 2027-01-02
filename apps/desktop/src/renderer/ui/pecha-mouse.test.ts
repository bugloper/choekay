import { expect, test } from "bun:test";
import type { PechaColumn } from "@choekay/format";
import { gridTracks, resizeTargets } from "./pecha-mouse";

const box = (w: number): PechaColumn => ({ type: "box", widthMm: w });
const text: PechaColumn = { type: "text" };
const img = (w: number): PechaColumn => ({ type: "image", widthMm: w, asset: "assets/a.png" });

test("a border drag resizes the column away from the text; text gives way", () => {
  const cols = [box(40), box(12), text, box(12), box(40)];
  expect(resizeTargets(cols, 0)).toEqual([{ idx: 0, sign: 1 }]); // outer left box
  expect(resizeTargets(cols, 1)).toEqual([{ idx: 1, sign: 1 }]); // box next to the text
  expect(resizeTargets(cols, 2)).toEqual([{ idx: 3, sign: -1 }]);
  expect(resizeTargets(cols, 3)).toEqual([{ idx: 4, sign: -1 }]); // outer right box
});

test("an image between two text columns; two text columns; fixed columns between text", () => {
  expect(resizeTargets([text, img(40), text], 0)).toEqual([{ idx: 1, sign: -1 }]);
  expect(resizeTargets([text, img(40), text], 1)).toEqual([{ idx: 1, sign: 1 }]);
  expect(resizeTargets([text, text], 0)).toBeNull();
  expect(resizeTargets([text, img(30), box(10), text], 1)).toEqual([{ idx: 1, sign: 1 }, { idx: 2, sign: -1 }]);
  expect(gridTracks([box(12), text, { type: "text", widthMm: 80 }])).toBe("12mm minmax(0, 1fr) 80mm");
});
