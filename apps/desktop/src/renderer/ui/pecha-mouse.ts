/**
 * Editing the pecha layout with the mouse, in the preview frame:
 * - drag a column border to resize the box, image or fixed-width text column next to it;
 * - drag the frame's edges to move it in from the leaf edge;
 * - with an outer frame, drag the inner frame's edges to change the gap between the frames;
 * - drag a box or image sideways to move it to another column position;
 * - drop an image file on a side to add it there as an image column.
 *
 * The handles exist only in the preview (never in the printed file). While
 * dragging, the frame is adjusted in place; on release the change is saved to
 * the layout, which lays the text out again. The Layout Settings pane shows
 * the same values, so both ways of editing stay in step.
 */
import { pechaColumns, type PechaColumn, type PechaLayout, type PechaSideKind } from "@choekay/format";

const PX_PER_MM = 96 / 25.4;
const round = (mm: number) => Math.round(mm * 2) / 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
type Edge = "top" | "bottom" | "left" | "right";
const OPPOSITE: Record<Edge, Edge> = { top: "bottom", bottom: "top", left: "right", right: "left" };
const EDGE_NAME: Record<Edge, string> = { top: "Top", bottom: "Bottom", left: "Left", right: "Right" };

export interface MouseContext {
  layout: PechaLayout;
  setLayout: (f: (l: PechaLayout) => void) => void;
  storeImage: (ext: string, bytes: Uint8Array) => Promise<string>;
  selectSide: (el: HTMLElement) => void;
  notify: (message: string) => void;
}

/** --inv is 1 / preview scale, so handles and labels keep their size on screen at any zoom. */
export const MOUSE_CSS = `
.lh { position: absolute; z-index: 5; user-select: none; }
.lh:hover, .lh.active { background: rgb(196 138 28 / 0.4); }
.lh-col, .lh-edge.v { width: calc(10px * var(--inv, 1)); margin-left: calc(-5px * var(--inv, 1)); cursor: col-resize; }
.lh-edge.h { height: calc(10px * var(--inv, 1)); margin-top: calc(-5px * var(--inv, 1)); cursor: row-resize; }
#pecha-sides .box:not(.label) { cursor: grab; }
#pecha-sides .side.drop-target { outline: 3px dashed #c48a1c; outline-offset: 2px; }
.lh-tip { position: absolute; z-index: 20; pointer-events: none; padding: 4px 8px; border-radius: 4px; background: #1f2633; color: #fff;
  font: 600 13px -apple-system, "Segoe UI", sans-serif; white-space: nowrap; transform-origin: 0 0; transform: scale(var(--inv, 1)) translate(14px, 16px); }
.lh-marker { position: absolute; z-index: 15; width: calc(4px * var(--inv, 1)); margin-left: calc(-2px * var(--inv, 1)); background: #c48a1c; pointer-events: none; border-radius: 2px; }
`;

const isAuto = (c: PechaColumn) => c.type === "text" && c.widthMm === undefined;

/**
 * Which columns a drag on the border after column i resizes. A border next
 * to an automatic text column resizes its other neighbour; between fixed
 * columns, the one further from the text grows (the text gives way), and
 * between two stretches of text the width moves from one to the other.
 */
export function resizeTargets(cols: PechaColumn[], i: number): { idx: number; sign: 1 | -1 }[] | null {
  const a = cols[i]!, b = cols[i + 1]!;
  if (isAuto(a) && isAuto(b)) return null;
  if (isAuto(a)) return [{ idx: i + 1, sign: -1 }];
  if (isAuto(b)) return [{ idx: i, sign: 1 }];
  const autos = cols.map((c, k) => (isAuto(c) ? k : -1)).filter((k) => k >= 0);
  if (autos.length && i + 1 < autos[0]!) return [{ idx: i, sign: 1 }];
  if (autos.length && i > autos[autos.length - 1]!) return [{ idx: i + 1, sign: -1 }];
  return [{ idx: i, sign: 1 }, { idx: i + 1, sign: -1 }];
}

export const gridTracks = (cols: PechaColumn[]) => cols.map((c) => (isAuto(c) ? "minmax(0, 1fr)" : `${c.widthMm}mm`)).join(" ");

function sideInfo(el: HTMLElement, layout: PechaLayout) {
  const n = el.dataset.side!;
  const kind: PechaSideKind = el.classList.contains("title") ? "title" : el.classList.contains("opening") ? "opening" : "body";
  const own = layout.sideColumns?.[n];
  return { n, kind, own: !!own, cols: structuredClone(own ?? pechaColumns(layout, kind)), key: own ? `side:${n}` : `kind:${kind}`, rotated: el.classList.contains("rotated") };
}

/** Save a side's columns: its own columns, or those of its kind of side. */
function saveColumns(ctx: MouseContext, info: ReturnType<typeof sideInfo>, cols: PechaColumn[]) {
  ctx.setLayout((l) => {
    if (info.own) l.sideColumns = { ...l.sideColumns, [info.n]: cols };
    else l.columns = { ...l.columns, [info.kind]: cols };
  });
}

/** Add the drag handles to every side (after each layout). */
export function decorateSides(fd: Document, layout: PechaLayout) {
  for (const el of Array.from(fd.querySelectorAll<HTMLElement>("#pecha-sides .side"))) {
    const info = sideInfo(el, layout);
    el.dataset.cols = info.key;
    const frame = el.querySelector<HTMLElement>(".frame");
    if (!frame) continue;
    const s = el.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    const add = (cls: string, style: Partial<CSSStyleDeclaration>, data: Record<string, string>, title: string) => {
      const h = fd.createElement("div");
      h.className = `lh ${cls}`;
      h.contentEditable = "false";
      h.title = title;
      Object.assign(h.style, style);
      Object.assign(h.dataset, data);
      el.appendChild(h);
    };
    const cells = Array.from(frame.children) as HTMLElement[];
    info.cols.forEach((_, i) => {
      if (i === info.cols.length - 1 || !resizeTargets(info.cols, i) || !cells[i]) return;
      const r = cells[i]!.getBoundingClientRect();
      const x = info.rotated ? r.left : r.right;
      add("lh-col", { left: `${x - s.left}px`, top: `${f.top - s.top}px`, height: `${f.height}px` }, { col: String(i) }, "Drag to change the column width");
    });
    const outer = el.querySelector<HTMLElement>(".outer");
    const hasOuter = !!outer && fd.defaultView!.getComputedStyle(outer).display !== "none";
    const edges = (box: DOMRect, kind: "offset" | "gap", title: string) => {
      const v = { left: `${box.left - s.left}px`, top: `${box.top - s.top}px`, height: `${box.height}px` };
      add("lh-edge v", v, { edge: "left", kind }, title);
      add("lh-edge v", { ...v, left: `${box.right - s.left}px` }, { edge: "right", kind }, title);
      const h = { left: `${box.left - s.left}px`, top: `${box.top - s.top}px`, width: `${box.width}px` };
      add("lh-edge h", h, { edge: "top", kind }, title);
      add("lh-edge h", { ...h, top: `${box.bottom - s.top}px` }, { edge: "bottom", kind }, title);
    };
    edges((hasOuter ? outer! : frame).getBoundingClientRect(), "offset", "Drag to move the frame in from the edge of the leaf");
    if (hasOuter) edges(f, "gap", "Drag to change the gap between the two frames");
  }
}

/** Listen for drags and drops in the preview frame. Call once per loaded frame. */
export function attachLayoutMouse(fd: Document, ctx: () => MouseContext) {
  const tip = fd.createElement("div");
  tip.className = "lh-tip";
  tip.hidden = true;
  const marker = fd.createElement("div");
  marker.className = "lh-marker";
  marker.hidden = true;
  fd.body.append(tip, marker);
  const showTip = (e: PointerEvent | DragEvent, text: string) => {
    tip.textContent = text;
    tip.style.left = `${e.pageX}px`;
    tip.style.top = `${e.pageY}px`;
    tip.hidden = false;
  };
  const sidesWith = (key: string) => Array.from(fd.querySelectorAll<HTMLElement>(`#pecha-sides .side[data-cols="${key}"]`));
  const allSides = () => Array.from(fd.querySelectorAll<HTMLElement>("#pecha-sides .side"));

  /** Insertion point (0…cols) nearest to x in a side, with the border's position for the marker. */
  function insertion(el: HTMLElement, x: number): { at: number; x: number; top: number; height: number } | null {
    const frame = el.querySelector<HTMLElement>(".frame");
    if (!frame) return null;
    const rotated = el.classList.contains("rotated");
    const cells = (Array.from(frame.children) as HTMLElement[]).map((c) => c.getBoundingClientRect());
    const f = frame.getBoundingClientRect();
    // Borders in reading order: before cell 0, between cells, after the last.
    const borders = cells.map((r) => (rotated ? r.right : r.left)).concat(rotated ? cells[cells.length - 1]!.left : cells[cells.length - 1]!.right);
    let best = 0;
    borders.forEach((bx, k) => { if (Math.abs(bx - x) < Math.abs(borders[best]! - x)) best = k; });
    return { at: best, x: borders[best]! + fd.defaultView!.scrollX, top: f.top + fd.defaultView!.scrollY, height: f.height };
  }
  const showMarker = (p: { x: number; top: number; height: number }) => {
    Object.assign(marker.style, { left: `${p.x}px`, top: `${p.top}px`, height: `${p.height}px` });
    marker.hidden = false;
  };

  fd.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const side = target.closest?.<HTMLElement>("#pecha-sides .side");
    if (!side) return;
    const handle = target.closest<HTMLElement>(".lh");
    const box = handle ? null : target.closest<HTMLElement>(".frame > .box");
    if (!handle && !box) return;
    e.preventDefault();
    const c = ctx();
    const info = sideInfo(side, c.layout);
    const x0 = e.clientX, y0 = e.clientY;
    let onMove: (ev: PointerEvent) => void = () => {};
    let onUp: () => void = () => {};

    if (handle?.dataset.col) {
      // Column border.
      const i = Number(handle.dataset.col);
      const targets = resizeTargets(info.cols, i)!;
      const start = info.cols.map((col) => col.widthMm ?? 0);
      const left0 = parseFloat(handle.style.left);
      let cols = info.cols;
      onMove = (ev) => {
        let d = ((ev.clientX - x0) / PX_PER_MM) * (info.rotated ? -1 : 1);
        // Keep every resized column at 2 mm or more.
        for (const t of targets) d = t.sign > 0 ? Math.max(d, 2 - start[t.idx]!) : Math.min(d, start[t.idx]! - 2);
        cols = info.cols.map((col, k) => {
          const t = targets.find((x) => x.idx === k);
          return t ? { ...col, widthMm: round(clamp(start[k]! + t.sign * d, 2, 1200)) } : col;
        });
        for (const s of sidesWith(info.key)) s.querySelector<HTMLElement>(".frame")!.style.gridTemplateColumns = gridTracks(cols);
        handle.style.left = `${left0 + d * PX_PER_MM * (info.rotated ? -1 : 1)}px`;
        showTip(ev, targets.map((t) => `${cols[t.idx]!.widthMm} mm`).join("  |  "));
      };
      onUp = () => { if (cols !== info.cols) saveColumns(c, info, cols); };
    } else if (handle?.dataset.edge) {
      // Frame edge: distance from the leaf edge, or the gap between the frames.
      const visual = handle.dataset.edge as Edge;
      const edge = info.rotated ? OPPOSITE[visual] : visual;
      const isGap = handle.dataset.kind === "gap";
      const o0 = { ...c.layout.frame.offsetsMm };
      const g0 = c.layout.outerFrame?.gapMm ?? 0;
      const { widthMm: W, heightMm: H } = c.layout.leaf;
      const horizontal = visual === "left" || visual === "right";
      let value = isGap ? g0 : o0[edge];
      onMove = (ev) => {
        const px = horizontal ? ev.clientX - x0 : ev.clientY - y0;
        const inward = (visual === "left" || visual === "top" ? px : -px) / PX_PER_MM;
        if (isGap) {
          // The inner frame keeps at least 20 × 10 mm.
          const max = Math.min((W - o0.left - o0.right - 20) / 2, (H - o0.top - o0.bottom - 10) / 2, 100);
          value = round(clamp(g0 + inward, 0, Math.max(0, max)));
        } else {
          const room = horizontal ? W - o0.left - o0.right - 2 * g0 - 20 : H - o0.top - o0.bottom - 2 * g0 - 10;
          value = round(clamp(o0[edge] + inward, 0, o0[edge] + Math.max(0, room)));
        }
        const off = isGap ? o0 : { ...o0, [edge]: value };
        const gap = isGap ? value : g0;
        for (const s of allSides()) {
          const fr = s.querySelector<HTMLElement>(".frame")!;
          const ou = s.querySelector<HTMLElement>(".outer")!;
          for (const k of ["top", "bottom", "left", "right"] as Edge[]) {
            fr.style[k] = `${off[k] + gap}mm`;
            ou.style[k] = `${off[k]}mm`;
          }
        }
        handle.classList.add("active");
        showTip(ev, isGap ? `Gap between frames: ${value} mm` : `${EDGE_NAME[edge]} margin: ${value} mm`);
      };
      onUp = () => {
        if (isGap ? value === g0 : value === o0[edge]) return;
        c.setLayout((l) => {
          if (isGap && l.outerFrame) l.outerFrame.gapMm = value;
          else l.frame.offsetsMm[edge] = value;
        });
      };
    } else if (box) {
      // Move a box or image to another position among the columns.
      const from = Array.from(box.parentElement!.children).indexOf(box);
      let at: number | null = null;
      onMove = (ev) => {
        if (at === null && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        box.style.cursor = "grabbing";
        const p = insertion(side, ev.clientX);
        if (!p) return;
        at = p.at;
        showMarker(p);
        showTip(ev, at === from || at === from + 1 ? "Drop to keep it here" : "Drop to move it here");
      };
      onUp = () => {
        box.style.cursor = "";
        if (at === null || at === from || at === from + 1) return;
        const cols = info.cols.slice();
        const [moved] = cols.splice(from, 1);
        cols.splice(at > from ? at - 1 : at, 0, moved!);
        saveColumns(c, info, cols);
      };
    }

    const target0 = e.target as HTMLElement;
    target0.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => onMove(ev);
    const up = () => {
      target0.removeEventListener("pointermove", move);
      target0.removeEventListener("pointerup", up);
      target0.removeEventListener("pointercancel", up);
      tip.hidden = true;
      marker.hidden = true;
      handle?.classList.remove("active");
      // Keyboard focus to the leaves, so ⌘Z undoes the drag (no caret is placed).
      fd.defaultView!.focus();
      onUp();
    };
    target0.addEventListener("pointermove", move);
    target0.addEventListener("pointerup", up);
    target0.addEventListener("pointercancel", up);
  }, true);

  // Image files dropped on a side become an image column of that side.
  const sideAt = (e: DragEvent) => (e.target as HTMLElement).closest?.<HTMLElement>("#pecha-sides .side") ?? null;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
  const clearDrop = () => {
    for (const s of allSides()) s.classList.remove("drop-target");
    marker.hidden = true;
    tip.hidden = true;
  };
  fd.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const side = sideAt(e);
    for (const s of allSides()) s.classList.toggle("drop-target", s === side);
    const p = side && insertion(side, e.clientX);
    if (p) { showMarker(p); showTip(e, "Drop an image to add it here"); }
    else { marker.hidden = true; tip.hidden = true; }
  }, true);
  fd.addEventListener("dragleave", (e) => { if (!e.relatedTarget) clearDrop(); });
  fd.addEventListener("drop", async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const side = sideAt(e);
    const p = side && insertion(side, e.clientX);
    clearDrop();
    if (!side || !p) return;
    const file = Array.from(e.dataTransfer!.files)[0];
    const ext = file && ({ "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg" } as Record<string, string>)[file.type];
    const c = ctx();
    if (!file || !ext) { c.notify("Only PNG, JPEG and SVG images can be added."); return; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Width from the image's proportions at the frame's height.
    const url = URL.createObjectURL(file);
    const ratio = await new Promise<number>((done) => {
      const img = new Image();
      img.onload = () => done(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0.6);
      img.onerror = () => done(0.6);
      img.src = url;
    });
    URL.revokeObjectURL(url);
    const frameH = side.querySelector<HTMLElement>(".frame")!.getBoundingClientRect().height / PX_PER_MM;
    const widthMm = round(clamp(frameH * ratio, 10, 200));
    const asset = await c.storeImage(ext, bytes);
    const info = sideInfo(side, c.layout);
    const cols = info.cols.slice();
    cols.splice(p.at, 0, { type: "image", widthMm, asset });
    // Images belong to the side they were dropped on.
    c.setLayout((l) => { l.sideColumns = { ...l.sideColumns, [info.n]: cols }; });
    c.selectSide(side);
  }, true);
}
