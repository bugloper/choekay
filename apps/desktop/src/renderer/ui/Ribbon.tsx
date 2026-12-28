/**
 * The ribbon: command tabs with labelled groups, in the manner of desktop
 * word processors. Every command here acts on the document or the window;
 * the detailed settings stay in the side panes.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { LucideIcon } from "lucide-react";
import {
  AArrowDown, AArrowUp, BetweenHorizontalStart, Bold, BookMarked, Check, ChevronDown, ChevronUp, ClipboardPaste, Columns3, Copy, FileDown,
  FilePlus, FlaskConical, FolderOpen, Frame, Hash, Heading, Italic, Languages, MoveHorizontal, PanelLeft, PenLine,
  Printer, Proportions, RectangleHorizontal, RectangleVertical, RefreshCw, Rows3, Save, SaveAll, Scissors,
  FileInput, GitCompare, History, Replace, ScanText, Search, ScrollText, SeparatorHorizontal, Settings2, Sparkles, SpellCheck, SquareDashed, Strikethrough, TextAlignCenter, TextAlignEnd,
  TextAlignJustify, TextAlignStart, Underline, ZoomIn, ZoomOut,
} from "lucide-react";
import { defaultPechaLayout, PAGE_SIZES, type ChoekayDocument, type PechaLayout } from "@choekay/format";
import type { BundledFont } from "../../shared/api";
import { tip } from "./chrome";
import { DESIGNS, LEAF_PRESETS } from "./PechaStudio";
import { LANGUAGES } from "../App";
import { useFindings } from "./WritePanels";

const api = window.choekay;
const mac = api.platform === "darwin";
type Update = (f: (d: ChoekayDocument) => ChoekayDocument) => void;
export type Mode = "write" | "pecha" | "lab";
type TabId = "file" | "home" | "insert" | "layout" | "review" | "view" | "pecha";

const TABS: Record<Mode, { id: TabId; label: string }[]> = {
  write: [{ id: "file", label: "File" }, { id: "home", label: "Home" }, { id: "insert", label: "Insert" }, { id: "layout", label: "Layout" }, { id: "review", label: "Review" }, { id: "view", label: "View" }],
  pecha: [{ id: "file", label: "File" }, { id: "pecha", label: "Pecha" }, { id: "view", label: "View" }],
  lab: [{ id: "file", label: "File" }, { id: "view", label: "View" }],
};
const DEFAULT_TAB: Record<Mode, TabId> = { write: "home", pecha: "pecha", lab: "view" };

export interface RibbonProps {
  mode: Mode;
  setMode: (m: Mode) => void;
  editor: Editor | null;
  doc: ChoekayDocument;
  fonts: BundledFont[];
  update: Update;
  busy: boolean;
  actions: { new: () => void; open: () => void; save: (as?: boolean) => Promise<boolean>; preview: () => void; exportPdf: () => void; importFile: () => void; compareCopy: () => void };
  zoomBy: (how: "in" | "out" | "reset" | "fit") => void;
  leftOpen: boolean;
  setLeftOpen: (v: boolean) => void;
  rightOpen: boolean;
  setRightOpen: (v: boolean) => void;
  openPane: (tab: "format" | "page" | "check" | "history") => void;
  guides: boolean;
  setGuides: (v: boolean) => void;
  ruler: boolean;
  setRuler: (v: boolean) => void;
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  onFind: (replace: boolean) => void;
  spellOn: boolean;
  setSpellOn: (v: boolean) => void;
  spellCount: number;
}

export function Ribbon(p: RibbonProps) {
  const [tab, setTab] = useState<TabId>(DEFAULT_TAB[p.mode]);
  const [peek, setPeek] = useState(false);
  useEffect(() => setTab(DEFAULT_TAB[p.mode]), [p.mode]);
  const tabs = TABS[p.mode];
  const active = tabs.some((t) => t.id === tab) ? tab : DEFAULT_TAB[p.mode];
  const showBody = !p.collapsed || peek;
  return (
    <div className={`ribbon${p.collapsed ? " collapsed" : ""}`} onMouseLeave={() => setPeek(false)}>
      <div className="ribbon-tabs" role="tablist" aria-label="Ribbon">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={active === t.id && showBody} className={t.id === "file" ? "file-tab" : undefined}
            onClick={() => { setTab(t.id); if (p.collapsed) setPeek(!(peek && active === t.id)); }}
            onDoubleClick={() => { p.setCollapsed(!p.collapsed); setPeek(false); }}>
            {t.label}
          </button>
        ))}
      </div>
      {showBody && (
        <div className="ribbon-body" role="tabpanel" aria-label={tabs.find((t) => t.id === active)?.label}>
          {active === "file" && <FileTab {...p} />}
          {active === "home" && p.editor && <HomeTab {...p} editor={p.editor} />}
          {active === "insert" && p.editor && <InsertTab {...p} editor={p.editor} />}
          {active === "layout" && p.editor && <LayoutTab {...p} editor={p.editor} />}
          {active === "review" && p.editor && <ReviewTab {...p} editor={p.editor} />}
          {active === "view" && <ViewTab {...p} />}
          {active === "pecha" && <PechaTab {...p} />}
          <button type="button" className="ribbon-collapse" title={p.collapsed ? "Pin the ribbon" : "Collapse the ribbon (double-click a tab to toggle)"}
            aria-label={p.collapsed ? "Pin the ribbon" : "Collapse the ribbon"} onClick={() => { p.setCollapsed(!p.collapsed); setPeek(false); }}>
            <ChevronUp size={14} strokeWidth={2} className={p.collapsed ? "flip" : undefined} />
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Building blocks ---------- */

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rg" role="group" aria-label={label}>
      <div className="rg-body">{children}</div>
      <div className="rg-label">{label}</div>
    </div>
  );
}

/** Keep the editor's selection when a ribbon control is pressed. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

function Big({ icon: Icon, label, keys, title, onClick, pressed, disabled, badge }: {
  icon: LucideIcon; label: ReactNode; keys?: string; title?: string; onClick: () => void; pressed?: boolean; disabled?: boolean; badge?: number;
}) {
  return (
    <button type="button" className="rb-big" aria-pressed={pressed} disabled={disabled} title={tip(title ?? String(label), keys)} onMouseDown={keepFocus} onClick={onClick}>
      <span className="rb-icon"><Icon size={26} strokeWidth={1.4} aria-hidden />{badge ? <span className="rb-badge">{badge}</span> : null}</span>
      <span className="rb-label">{label}</span>
    </button>
  );
}

function Small({ icon: Icon, label, keys, onClick, pressed, disabled, iconOnly }: {
  icon: LucideIcon; label: string; keys?: string; onClick: () => void; pressed?: boolean; disabled?: boolean; iconOnly?: boolean;
}) {
  return (
    <button type="button" className={iconOnly ? "rb-small icon" : "rb-small"} aria-pressed={pressed} disabled={disabled} aria-label={label}
      title={tip(label, keys)} onMouseDown={keepFocus} onClick={onClick}>
      <Icon size={16} strokeWidth={1.6} aria-hidden />
      {!iconOnly && <span>{label}</span>}
    </button>
  );
}

const Stack = ({ children }: { children: ReactNode }) => <div className="rb-stack">{children}</div>;
const Row = ({ children }: { children: ReactNode }) => <div className="rb-row">{children}</div>;

type MenuItem = { label: ReactNode; hint?: string; checked?: boolean; onClick: () => void } | "sep";

/** A button that opens a list of choices below it. */
function MenuButton({ icon: Icon, label, title, items, big }: { icon: LucideIcon; label: string; title?: string; items: MenuItem[]; big?: boolean }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    setPos({ left: Math.min(r.left, window.innerWidth - 260), top: r.bottom + 2 });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <>
      <button ref={btn} type="button" className={big ? "rb-big" : "rb-small"} aria-haspopup="menu" aria-expanded={open} title={title ?? label}
        onMouseDown={keepFocus} onClick={() => setOpen(!open)}>
        {big ? (
          <>
            <span className="rb-icon"><Icon size={26} strokeWidth={1.4} aria-hidden /></span>
            <span className="rb-label">{label} <ChevronDown size={10} strokeWidth={2.5} aria-hidden /></span>
          </>
        ) : (
          <>
            <Icon size={16} strokeWidth={1.6} aria-hidden /><span>{label}</span><ChevronDown size={10} strokeWidth={2.5} aria-hidden />
          </>
        )}
      </button>
      {open && (
        <div ref={menu} className="rb-menu" role="menu" style={pos}>
          {items.map((it, i) => it === "sep" ? <div key={i} className="rb-menu-sep" role="separator" /> : (
            <button key={i} type="button" role="menuitemradio" aria-checked={!!it.checked} onMouseDown={keepFocus}
              onClick={() => { setOpen(false); it.onClick(); }}>
              <span className="rb-check">{it.checked && <Check size={14} strokeWidth={2} />}</span>
              <span className="rb-menu-label">{it.label}{it.hint && <small>{it.hint}</small>}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Check2({ label, checked, onChange, keys }: { label: string; checked: boolean; onChange: (v: boolean) => void; keys?: string }) {
  return (
    <label className="rb-check-row" title={tip(label, keys)}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

/* ---------- Tabs ---------- */

function FileTab({ actions, busy, mode, doc, openPane }: RibbonProps) {
  const pecha = mode === "pecha" && !!doc.pecha;
  return (
    <>
      <Group label="Document">
        <Big icon={FilePlus} label="New" keys="Mod+N" title="New document" onClick={actions.new} />
        <Big icon={FolderOpen} label="Open" keys="Mod+O" onClick={actions.open} />
        <Big icon={Save} label="Save" keys="Mod+S" onClick={() => actions.save()} />
        <Big icon={SaveAll} label="Save As" keys="Mod+Shift+S" title="Save a copy under a new name" onClick={() => actions.save(true)} />
        <Big icon={FileInput} label="Import" title="Open a Word (.docx) or text file (Unicode or Wylie) as a new document" onClick={actions.importFile} />
      </Group>
      {mode === "write" && (
        <Group label="Versions">
          <Big icon={History} label="Version History" title="Versions kept in this file: compare and restore" onClick={() => openPane("history")} />
          <Big icon={GitCompare} label="Compare Copy" title="Compare with another copy of this document and take over changes" onClick={actions.compareCopy} />
        </Group>
      )}
      <Group label="Print">
        <Big icon={Printer} label="Print Preview" keys="Mod+P" title={pecha ? "Preview the pecha PDF" : "Preview the PDF"} disabled={busy} onClick={actions.preview} />
        <Big icon={FileDown} label={pecha ? "Export Pecha PDF" : "Export PDF"} keys="Mod+E" disabled={busy} onClick={actions.exportPdf} />
      </Group>
      <Group label="Application">
        <Big icon={RefreshCw} label="Check for Updates" title="Look for a newer version of Choekay" onClick={() => api.checkForUpdates()} />
      </Group>
    </>
  );
}

const BLOCK_STYLES: { value: string; label: string; keys?: string; cls: string }[] = [
  { value: "paragraph", label: "Normal", keys: "Mod+Alt+0", cls: "st-normal" },
  { value: "h1", label: "Title", keys: "Mod+Alt+1", cls: "st-title" },
  { value: "h2", label: "Heading 1", keys: "Mod+Alt+2", cls: "st-h1" },
  { value: "h3", label: "Heading 2", keys: "Mod+Alt+3", cls: "st-h2" },
  { value: "verse", label: "Verse", cls: "st-verse" },
  { value: "mantra", label: "Mantra", cls: "st-mantra" },
  { value: "colophon", label: "Colophon", cls: "st-colophon" },
];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 72];
const LINE_SPACINGS = [1.5, 1.7, 1.9, 2.1, 2.3, 2.5];

function useWriteState(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 1 }) ? "h1" : e.isActive("heading", { level: 2 }) ? "h2" : e.isActive("heading", { level: 3 }) ? "h3"
        : e.isActive("verse") ? "verse" : e.isActive("mantra") ? "mantra" : e.isActive("colophon") ? "colophon" : "paragraph",
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"),
      align: (["left", "center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      lang: (e.state.selection.$from.node(1)?.attrs.lang as string | null) ?? "",
    }),
  });
}

/**
 * Change the style of the top-level block at the cursor. Verse needs its own
 * handling because its text lives in verse lines: lines become separate
 * blocks when leaving verse, and blocks become lines when entering it.
 */
export function setBlock(editor: Editor, v: string) {
  editor.chain().focus().command(({ tr, state }) => {
    const { $from } = state.selection;
    const node = $from.node(1);
    const pos = $from.before(1);
    if (!node) return false;
    const S = state.schema.nodes;
    const contents = node.type.name === "verse" ? Array.from({ length: node.childCount }, (_, i) => node.child(i).content) : [node.content];
    const attrs = { lang: node.attrs.lang ?? null };
    let replacement;
    if (v === "verse") replacement = [S.verse!.create(attrs, contents.map((c) => S.verseLine!.create(null, c)))];
    else if (v.startsWith("h")) replacement = contents.map((c) => S.heading!.create({ ...attrs, level: Number(v[1]) }, c));
    else replacement = contents.map((c) => S[v]!.create(attrs, c));
    tr.replaceWith(pos, pos + node.nodeSize, replacement);
    return true;
  }).run();
}

function setLang(editor: Editor, tag: string) {
  const { $from } = editor.state.selection;
  const pos = $from.before(1);
  editor.chain().focus().command(({ tr }) => { tr.setNodeAttribute(pos, "lang", tag || null); return true; }).run();
}

const clip = (editor: Editor, command: "cut" | "copy" | "paste") => {
  editor.commands.focus();
  void api.edit(command);
};

function HomeTab({ editor, doc, fonts, update, onFind }: RibbonProps & { editor: Editor }) {
  const s = useWriteState(editor);
  const tib = fonts.filter((f) => f.scripts.includes("Tibt"));
  const lat = fonts.filter((f) => f.scripts.includes("Latn"));
  const size = doc.styles.sizePt;
  const setSize = (n: number) => update((d) => { d.styles.sizePt = Math.max(6, Math.min(72, n)); return d; });
  const sizes = SIZES.includes(size) ? SIZES : [...SIZES, size].sort((a, b) => a - b);
  const setFont = (script: string, id: string) => update((d) => { const f = fonts.find((x) => x.id === id)!; d.styles.fonts[script] = { family: f.family, id: f.id }; return d; });
  const ALIGN = [
    ["left", TextAlignStart, "Align Left", "Mod+Shift+L"], ["center", TextAlignCenter, "Center", "Mod+Shift+E"],
    ["right", TextAlignEnd, "Align Right", "Mod+Shift+R"], ["justify", TextAlignJustify, "Justify", "Mod+Shift+J"],
  ] as const;
  return (
    <>
      <Group label="Clipboard">
        <Big icon={ClipboardPaste} label="Paste" keys="Mod+V" onClick={() => clip(editor, "paste")} />
        <Stack>
          <Small icon={Scissors} label="Cut" keys="Mod+X" onClick={() => clip(editor, "cut")} />
          <Small icon={Copy} label="Copy" keys="Mod+C" onClick={() => clip(editor, "copy")} />
        </Stack>
      </Group>
      <Group label="Font">
        <Stack>
          <Row>
            <select className="rb-select font" value={doc.styles.fonts.Tibt?.id ?? ""} aria-label="Dzongkha and Tibetan font"
              title="Font for all Dzongkha and Tibetan text in this document" onChange={(e) => setFont("Tibt", e.target.value)}>
              {tib.map((f) => <option key={f.id} value={f.id}>{f.family}</option>)}
            </select>
            <select className="rb-select size" value={String(size)} aria-label="Text size (pt)" title="Text size of the document (pt)"
              onChange={(e) => setSize(Number(e.target.value))}>
              {sizes.map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
            <Small icon={AArrowUp} label="Increase Font Size" iconOnly onClick={() => setSize(sizes.find((n) => n > size) ?? size)} />
            <Small icon={AArrowDown} label="Decrease Font Size" iconOnly onClick={() => setSize([...sizes].reverse().find((n) => n < size) ?? size)} />
          </Row>
          <Row>
            <Small icon={Bold} label="Bold" keys="Mod+B" iconOnly pressed={s.bold} onClick={() => editor.chain().focus().toggleBold().run()} />
            <Small icon={Italic} label="Italic" keys="Mod+I" iconOnly pressed={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()} />
            <Small icon={Underline} label="Underline" keys="Mod+U" iconOnly pressed={s.underline} onClick={() => editor.chain().focus().toggleUnderline().run()} />
            <Small icon={Strikethrough} label="Strikethrough" iconOnly pressed={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()} />
            <span className="rb-vsep" />
            <select className="rb-select latin" value={doc.styles.fonts.Latn?.id ?? ""} aria-label="Latin font" title="Font for Latin and IAST text"
              onChange={(e) => setFont("Latn", e.target.value)}>
              {lat.map((f) => <option key={f.id} value={f.id}>{f.family}</option>)}
            </select>
          </Row>
        </Stack>
      </Group>
      <Group label="Paragraph">
        <Stack>
          <Row>
            {ALIGN.map(([a, icon, label, keys]) => (
              <Small key={a} icon={icon} label={label} keys={keys} iconOnly pressed={s.align === a} onClick={() => editor.chain().focus().setTextAlign(a).run()} />
            ))}
            <span className="rb-vsep" />
            <LineSpacing doc={doc} update={update} />
          </Row>
          <Row>
            <Languages size={16} strokeWidth={1.6} className="rb-row-icon" aria-hidden />
            <select className="rb-select lang" value={s.lang} onChange={(e) => setLang(editor, e.target.value)} aria-label="Language of this paragraph"
              title="Language of this paragraph (decides fonts, line breaking and justification)">
              <option value="">Document language</option>
              {LANGUAGES.map((l) => <option key={l.tag} value={l.tag}>{l.label}</option>)}
            </select>
          </Row>
        </Stack>
      </Group>
      <Group label="Editing">
        <Stack>
          <Small icon={Search} label="Find" keys="Mod+F" onClick={() => onFind(false)} />
          <Small icon={Replace} label="Replace" keys={mac ? "Mod+Alt+F" : "Mod+H"} onClick={() => onFind(true)} />
        </Stack>
      </Group>
      <Group label="Styles">
        <div className="rb-gallery" role="listbox" aria-label="Paragraph styles">
          {BLOCK_STYLES.map((b) => (
            <button key={b.value} type="button" role="option" aria-selected={s.block === b.value} className={`rb-style ${b.cls}`}
              title={tip(b.label, b.keys)} onMouseDown={keepFocus} onClick={() => setBlock(editor, b.value)}>
              <span className="rb-style-sample" lang="bo">ཀཁག</span>
              <span className="rb-style-name">{b.label}</span>
            </button>
          ))}
        </div>
      </Group>
    </>
  );
}

function LineSpacing({ doc, update }: { doc: ChoekayDocument; update: Update }) {
  const lh = doc.styles.lineHeight;
  const list = LINE_SPACINGS.includes(lh) ? LINE_SPACINGS : [...LINE_SPACINGS, lh].sort((a, b) => a - b);
  return (
    <MenuButton icon={BetweenHorizontalStart} label={lh.toFixed(2).replace(/0$/, "")} title="Line spacing (multiple of the text size)"
      items={list.map((v) => ({ label: v.toFixed(2).replace(/0$/, ""), checked: v === lh, onClick: () => update((d) => { d.styles.lineHeight = v; return d; }) }))} />
  );
}

function InsertTab({ editor }: RibbonProps & { editor: Editor }) {
  const s = useWriteState(editor);
  return (
    <>
      <Group label="Pages">
        <Big icon={SeparatorHorizontal} label="Page Break" keys="Mod+Enter" title="Start a new page" onClick={() => editor.chain().focus().insertPageBreak().run()} />
      </Group>
      <Group label="Blocks">
        <Big icon={Heading} label="Heading" title="Make this paragraph a chapter heading" pressed={s.block === "h2"} onClick={() => setBlock(editor, "h2")} />
        <Big icon={Rows3} label="Verse" title="Make this paragraph a verse (each line kept as written)" pressed={s.block === "verse"} onClick={() => setBlock(editor, "verse")} />
        <Big icon={Sparkles} label="Mantra" title="Make this paragraph a mantra" pressed={s.block === "mantra"} onClick={() => setBlock(editor, "mantra")} />
        <Big icon={BookMarked} label="Colophon" title="Make this paragraph the colophon" pressed={s.block === "colophon"} onClick={() => setBlock(editor, "colophon")} />
      </Group>
    </>
  );
}

const MARGIN_PRESETS = [
  { label: "Normal", hint: "25.4 mm on every side", m: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 } },
  { label: "Narrow", hint: "12.7 mm on every side", m: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 } },
  { label: "Moderate", hint: "25.4 mm top and bottom, 19.1 mm sides", m: { top: 25.4, right: 19.1, bottom: 25.4, left: 19.1 } },
  { label: "Wide", hint: "25.4 mm top and bottom, 50.8 mm sides", m: { top: 25.4, right: 50.8, bottom: 25.4, left: 50.8 } },
];

function LayoutTab({ editor, doc, update, openPane }: RibbonProps & { editor: Editor }) {
  const pg = doc.page;
  const same = (m: typeof pg.marginsMm) => m.top === pg.marginsMm.top && m.right === pg.marginsMm.right && m.bottom === pg.marginsMm.bottom && m.left === pg.marginsMm.left;
  const n = pg.numbering;
  return (
    <>
      <Group label="Page Setup">
        <MenuButton big icon={SquareDashed} label="Margins" title="Page margins" items={[
          ...MARGIN_PRESETS.map((x) => ({ label: x.label, hint: x.hint, checked: same(x.m), onClick: () => update((d) => { d.page.marginsMm = { ...x.m }; return d; }) })),
          "sep",
          { label: "Custom Margins…", checked: !MARGIN_PRESETS.some((x) => same(x.m)), onClick: () => openPane("page") },
        ]} />
        <MenuButton big icon={pg.orientation === "landscape" ? RectangleHorizontal : RectangleVertical} label="Orientation" items={(["portrait", "landscape"] as const).map((o) => ({
          label: o === "portrait" ? "Portrait" : "Landscape", checked: pg.orientation === o, onClick: () => update((d) => { d.page.orientation = o; return d; }),
        }))} />
        <MenuButton big icon={Proportions} label="Size" title="Paper size" items={Object.values(PAGE_SIZES).map((z) => ({
          label: z.name, hint: `${z.widthMm} × ${z.heightMm} mm`, checked: pg.size.name === z.name, onClick: () => update((d) => { d.page.size = z; return d; }),
        }))} />
        <Big icon={SeparatorHorizontal} label="Breaks" keys="Mod+Enter" title="Insert a page break" onClick={() => editor.chain().focus().insertPageBreak().run()} />
      </Group>
      <Group label="Page Numbers">
        <MenuButton big icon={Hash} label="Numbers" title="Page numbers" items={[
          ...([["none", "None"], ["arabic", "1 2 3"], ["tibetan", "༡ ༢ ༣"]] as const).map(([v, label]) => ({
            label, checked: n.style === v, onClick: () => update((d) => { d.page.numbering.style = v; return d; }),
          })),
          "sep",
          ...([["footer-center", "Bottom, centered"], ["footer-outside", "Bottom, outside"], ["header-outside", "Top, outside"]] as const).map(([v, label]) => ({
            label, checked: n.position === v, onClick: () => update((d) => { d.page.numbering.position = v; return d; }),
          })),
        ]} />
      </Group>
      <Group label="Spacing">
        <Stack>
          <Row><span className="rb-text">Line spacing</span><LineSpacing doc={doc} update={update} /></Row>
          <Row><Small icon={Settings2} label="Page Setup…" onClick={() => openPane("page")} /></Row>
        </Stack>
      </Group>
    </>
  );
}

function ReviewTab({ editor, doc, update, openPane, setMode, spellOn, setSpellOn, spellCount, actions }: RibbonProps & { editor: Editor }) {
  const findings = useFindings(editor).length;
  return (
    <>
      <Group label="Proofing">
        <Big icon={SpellCheck} label="Spelling" title="Underline unusual Dzongkha and Tibetan syllables" pressed={spellOn} badge={spellOn ? spellCount : 0} onClick={() => setSpellOn(!spellOn)} />
        <Big icon={ScanText} label="Check Text" title="Spelling list and unusual characters" badge={findings} onClick={() => openPane("check")} />
      </Group>
      <Group label="Compare">
        <Big icon={GitCompare} label="Compare Copy" title="Compare with another copy of this document and take over changes" onClick={actions.compareCopy} />
        <Big icon={History} label="Version History" onClick={() => openPane("history")} />
      </Group>
      <Group label="Language">
        <MenuButton big icon={Languages} label="Language" title="Language of the document" items={LANGUAGES.map((l) => ({
          label: l.label, checked: doc.metadata.language === l.tag, onClick: () => update((d) => ({ ...d, metadata: { ...d.metadata, language: l.tag } })),
        }))} />
      </Group>
      <Group label="Typography">
        <Big icon={FlaskConical} label="Typography Lab" keys="Mod+3" title="Compare fonts on reference texts" onClick={() => setMode("lab")} />
      </Group>
    </>
  );
}

function ViewTab({ mode, setMode, zoomBy, leftOpen, setLeftOpen, rightOpen, setRightOpen, guides, setGuides, ruler, setRuler, doc }: RibbonProps) {
  return (
    <>
      <Group label="Views">
        <Big icon={PenLine} label="Write" keys="Mod+1" title="Edit the text on pages" pressed={mode === "write"} onClick={() => setMode("write")} />
        <Big icon={ScrollText} label="Pecha" keys="Mod+2" title="Traditional loose-leaf layout" pressed={mode === "pecha"} onClick={() => setMode("pecha")} />
        <Big icon={FlaskConical} label="Typography Lab" keys="Mod+3" pressed={mode === "lab"} onClick={() => setMode("lab")} />
      </Group>
      {mode === "write" && (
        <Group label="Show">
          <Stack>
            <Check2 label="Ruler" checked={ruler} onChange={setRuler} />
            <Check2 label="Margin guides" checked={guides} onChange={setGuides} keys="Mod+;" />
            <Check2 label="Navigation pane" checked={leftOpen} onChange={setLeftOpen} />
          </Stack>
          <Stack>
            <Check2 label="Properties pane" checked={rightOpen} onChange={setRightOpen} />
          </Stack>
        </Group>
      )}
      {mode === "pecha" && doc.pecha && (
        <Group label="Show">
          <Stack><Check2 label="Layout settings pane" checked={leftOpen} onChange={setLeftOpen} keys="Mod+\" /></Stack>
        </Group>
      )}
      {mode !== "lab" && (
        <Group label="Zoom">
          <Big icon={ZoomIn} label="Zoom In" keys="Mod+=" onClick={() => zoomBy("in")} />
          <Big icon={ZoomOut} label="Zoom Out" keys="Mod+-" onClick={() => zoomBy("out")} />
          <Big icon={Columns3} label="100%" keys="Mod+0" title="Actual size" onClick={() => zoomBy("reset")} />
          <Big icon={MoveHorizontal} label={mode === "pecha" ? "Leaf Width" : "Page Width"} keys="Mod+9" onClick={() => zoomBy("fit")} />
        </Group>
      )}
    </>
  );
}

function PechaTab({ doc, update, leftOpen, setLeftOpen, setMode, editor }: RibbonProps) {
  const p = doc.pecha;
  if (!p) {
    return (
      <Group label="Pecha">
        <Big icon={ScrollText} label="Create Pecha Layout" title="Lay this text out as traditional loose leaves"
          onClick={() => update((d) => { d.pecha = defaultPechaLayout(d.metadata.title); return d; })} />
      </Group>
    );
  }
  const set = (f: (l: PechaLayout) => void) => update((d) => { if (d.pecha) f(d.pecha); return d; });
  const preset = LEAF_PRESETS.find((x) => x.w === p.leaf.widthMm && x.h === p.leaf.heightMm);
  const lines = (label: string, key: "body" | "opening" | "title") => (
    <label className="rb-num">
      <span>{label}</span>
      <input type="number" min={1} max={20} value={p[key].lines} aria-label={`${label} lines`}
        onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= 20) set((l) => { l[key].lines = n; }); }} />
    </label>
  );
  return (
    <>
      <Group label="Design">
        <MenuButton big icon={Columns3} label="Designs" title="Start from a design: sets the columns and frames, keeps the text" items={DESIGNS.map((d) => ({ label: d.label, onClick: () => set(d.apply) }))} />
      </Group>
      <Group label="Leaf">
        <MenuButton big icon={RectangleHorizontal} label="Size" title="Leaf size" items={[
          ...LEAF_PRESETS.map((x) => ({ label: x.label, checked: preset === x, onClick: () => set((l) => { l.leaf = { widthMm: x.w, heightMm: x.h }; }) })),
          "sep",
          { label: "Custom…", hint: `${p.leaf.widthMm} × ${p.leaf.heightMm} mm`, checked: !preset, onClick: () => setLeftOpen(true) },
        ]} />
      </Group>
      <Group label="Lines per Side">
        <Stack>{lines("Body", "body")}{lines("Opening", "opening")}{lines("Title", "title")}</Stack>
      </Group>
      <Group label="Frame">
        <MenuButton big icon={Frame} label="Frame" title="Frame lines" items={(["double", "single", "none"] as const).map((v) => ({
          label: v === "double" ? "Double" : v === "single" ? "Single" : "None", checked: p.frame.style === v, onClick: () => set((l) => { l.frame.style = v; }),
        }))} />
        <MenuButton big icon={SquareDashed} label="Outer Frame" title="A second frame around the frame" items={([["none", "None"], ["single", "Single"], ["double", "Double"]] as const).map(([v, label]) => ({
          label, checked: (p.outerFrame?.style ?? "none") === v,
          onClick: () => set((l) => { if (v === "none") delete l.outerFrame; else l.outerFrame = { style: v, gapMm: l.outerFrame?.gapMm ?? 6 }; }),
        }))} />
      </Group>
      <Group label="Settings">
        <Big icon={PanelLeft} label="Layout Pane" keys="Mod+\" title="Columns, images, margins, labels and printing" pressed={leftOpen} onClick={() => setLeftOpen(!leftOpen)} />
        <Big icon={PenLine} label="Edit Styles in Write" title="Titles, headings, verses and bold or italic text are set in Write"
          onClick={() => { setMode("write"); setTimeout(() => editor?.commands.focus("end"), 0); }} />
      </Group>
    </>
  );
}

