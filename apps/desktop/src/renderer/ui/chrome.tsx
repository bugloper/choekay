/** Shared interface pieces: buttons, tabs, zoom, keyboard-shortcut labels. */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

const mac = window.choekay.platform === "darwin";

/** A shortcut as the platform writes it: "⌘B" on macOS, "Ctrl+B" elsewhere. */
export function kbd(keys: string): string {
  if (!mac) return keys.replace(/Mod/g, "Ctrl").replace(/Alt/g, "Alt").replace(/Shift/g, "Shift");
  return keys
    .replace(/Mod\+?/g, "⌘")
    .replace(/Alt\+?/g, "⌥")
    .replace(/Shift\+?/g, "⇧");
}

export const tip = (label: string, keys?: string) => (keys ? `${label} (${kbd(keys)})` : label);

export function IconButton({ icon: Icon, label, keys, pressed, disabled, onClick, children }: {
  icon: LucideIcon; label: string; keys?: string; pressed?: boolean; disabled?: boolean; onClick: () => void; children?: ReactNode;
}) {
  return (
    <button type="button" className={children ? "tb-btn with-label" : "tb-btn"} title={tip(label, keys)} aria-label={label}
      aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon size={16} strokeWidth={1.75} aria-hidden />
      {children}
    </button>
  );
}

export const Sep = () => <span className="tb-sep" aria-hidden />;

export function Tabs<T extends string>({ value, onChange, items, label }: {
  value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; title?: string }[]; label: string;
}) {
  return (
    <div className="panel-tabs" role="tablist" aria-label={label}>
      {items.map((t) => (
        <button key={t.id} role="tab" type="button" aria-selected={value === t.id} title={t.title} onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

/** "fit": the page fills the width of the workspace. */
export type Zoom = number | "fit";
export const ZOOM_STEPS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2];

export function stepZoom(z: number, dir: 1 | -1): number {
  const next = dir > 0 ? ZOOM_STEPS.find((s) => s > z + 0.001) : [...ZOOM_STEPS].reverse().find((s) => s < z - 0.001);
  return next ?? z;
}

export function ZoomSelect({ zoom, effective, onChange }: { zoom: Zoom; effective: number; onChange: (z: Zoom) => void }) {
  const steps = ZOOM_STEPS.includes(effective) ? ZOOM_STEPS : [...ZOOM_STEPS, effective].sort((a, b) => a - b);
  return (
    <select className="tb-select zoom" value={zoom === "fit" ? "fit" : String(zoom)} aria-label="Zoom"
      title={`Zoom (${kbd("Mod+=")} / ${kbd("Mod+-")})`}
      onChange={(e) => onChange(e.target.value === "fit" ? "fit" : Number(e.target.value))}>
      <option value="fit">{zoom === "fit" ? `Fit · ${Math.round(effective * 100)}%` : "Fit width"}</option>
      {steps.map((s) => <option key={s} value={String(s)}>{Math.round(s * 100)}%</option>)}
    </select>
  );
}

/** A labelled field in a side panel. */
export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? "field wide" : "field"}><span>{label}</span>{children}</label>;
}

export function PanelSection({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="panel-section">
      <h3>{title}{aside}</h3>
      {children}
    </section>
  );
}

/** Remembered interface choices (panels, guides). */
export function stored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(`choekay.${key}`);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
export function store(key: string, value: unknown) {
  localStorage.setItem(`choekay.${key}`, JSON.stringify(value));
}
