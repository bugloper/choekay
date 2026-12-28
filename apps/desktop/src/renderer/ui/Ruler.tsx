import { useRef, useState } from "react";

const PX_PER_MM = 96 / 25.4;

/**
 * Horizontal ruler over the page, in millimetres from the page's left edge.
 * The shaded ends are the left and right margins; drag their handles to
 * change them. While dragging, a guide line runs down the page.
 */
export function Ruler({ widthMm, left, right, zoom, onChange }: {
  widthMm: number; left: number; right: number; zoom: number;
  onChange: (side: "left" | "right", mm: number) => void;
}) {
  const pxmm = PX_PER_MM * zoom;
  const [drag, setDrag] = useState<{ side: "left" | "right"; mm: number } | null>(null);
  const start = useRef(0);
  const l = drag?.side === "left" ? drag.mm : left;
  const r = drag?.side === "right" ? drag.mm : right;
  const MIN_TEXT_MM = 30;

  const ticks = [];
  const every = zoom < 0.75 ? 5 : 1;
  for (let mm = 0; mm <= widthMm; mm += every) {
    const cls = mm % 10 === 0 ? "major" : mm % 5 === 0 ? "mid" : "minor";
    ticks.push(<span key={mm} className={`tick ${cls}`} style={{ left: mm * pxmm }} />);
    if (mm % 10 === 0 && mm > 0 && mm < widthMm) ticks.push(<span key={`n${mm}`} className="num" style={{ left: mm * pxmm }}>{mm / 10}</span>);
  }

  const handle = (side: "left" | "right") => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as Element).setPointerCapture(e.pointerId);
      start.current = e.clientX;
      setDrag({ side, mm: side === "left" ? left : right });
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!drag || drag.side !== side) return;
      const d = (e.clientX - start.current) / pxmm;
      const base = side === "left" ? left : right;
      const other = side === "left" ? right : left;
      const raw = side === "left" ? base + d : base - d;
      const mm = Math.round(Math.max(0, Math.min(widthMm - other - MIN_TEXT_MM, raw)) * 2) / 2;
      setDrag({ side, mm });
    },
    onPointerUp: () => {
      if (drag && drag.mm !== (side === "left" ? left : right)) onChange(side, drag.mm);
      setDrag(null);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 5 : 0.5;
      const cur = side === "left" ? left : right;
      const dir = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!dir) return;
      e.preventDefault();
      const other = side === "left" ? right : left;
      const next = Math.max(0, Math.min(widthMm - other - MIN_TEXT_MM, cur + (side === "left" ? dir : -dir) * step));
      onChange(side, next);
    },
  });

  return (
    <div className="ruler" style={{ width: widthMm * pxmm }} aria-label="Ruler (millimetres)">
      <span className="margin-zone" style={{ left: 0, width: l * pxmm }} />
      <span className="margin-zone" style={{ right: 0, width: r * pxmm }} />
      {ticks}
      <span className="margin-handle" role="slider" tabIndex={0} aria-label="Left margin" aria-valuenow={l} aria-valuemin={0} aria-valuemax={widthMm}
        title={`Left margin ${l} mm — drag, or use the arrow keys`} style={{ left: l * pxmm }} {...handle("left")} />
      <span className="margin-handle" role="slider" tabIndex={0} aria-label="Right margin" aria-valuenow={r} aria-valuemin={0} aria-valuemax={widthMm}
        title={`Right margin ${r} mm — drag, or use the arrow keys`} style={{ left: (widthMm - r) * pxmm }} {...handle("right")} />
      {drag && (
        <>
          <span className="drag-guide" style={{ left: (drag.side === "left" ? drag.mm : widthMm - drag.mm) * pxmm }} />
          <span className="drag-label" style={{ left: (drag.side === "left" ? drag.mm : widthMm - drag.mm) * pxmm }}>
            {drag.side === "left" ? "Left" : "Right"} margin {drag.mm} mm
          </span>
        </>
      )}
    </div>
  );
}
