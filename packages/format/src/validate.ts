import { isStorageForm } from "@choekay/text";
import { FORMAT_ID, FORMAT_VERSION, type ChoekayDocument } from "./model";

export interface FormatError {
  path: string;
  message: string;
}

export class FormatValidationError extends Error {
  constructor(public readonly errors: FormatError[]) {
    super(`Invalid Choekay document:\n${errors.map((e) => `  ${e.path}: ${e.message}`).join("\n")}`);
  }
}

type J = Record<string, unknown>;
const isObj = (v: unknown): v is J => typeof v === "object" && v !== null && !Array.isArray(v);

const BLOCK_TYPES = new Set(["paragraph", "heading", "verse", "mantra", "colophon", "pageBreak"]);
const MARK_TYPES = new Set(["bold", "italic", "underline", "strike", "font", "size", "color"]);

/**
 * Structural validation of a parsed document. Unknown fields are allowed
 * (forward compatibility within a major version); missing or mistyped
 * required fields, unknown node types and non-NFC text are errors.
 */
export function validateDocument(input: unknown): FormatError[] {
  const errors: FormatError[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });

  if (!isObj(input)) return [{ path: "$", message: "not an object" }];
  if (input.format !== FORMAT_ID) err("$.format", `expected "${FORMAT_ID}"`);
  if (typeof input.formatVersion !== "number") err("$.formatVersion", "missing");
  else if (input.formatVersion > FORMAT_VERSION)
    err("$.formatVersion", `document is format v${input.formatVersion}; this application reads up to v${FORMAT_VERSION}. Update the application; the file has not been changed.`);
  if (typeof input.id !== "string") err("$.id", "missing");

  const md = input.metadata;
  if (!isObj(md)) err("$.metadata", "missing");
  else {
    for (const k of ["title", "language", "created", "modified"]) if (typeof md[k] !== "string") err(`$.metadata.${k}`, "must be a string");
  }

  const st = input.styles;
  if (!isObj(st) || !isObj(st.fonts) || typeof st.sizePt !== "number" || typeof st.lineHeight !== "number")
    err("$.styles", "requires fonts, sizePt, lineHeight");

  const pg = input.page;
  if (!isObj(pg) || !isObj(pg.size) || !isObj(pg.marginsMm)) err("$.page", "requires size and marginsMm");
  else {
    const s = pg.size;
    if (!(typeof s.widthMm === "number" && s.widthMm > 0 && typeof s.heightMm === "number" && s.heightMm > 0))
      err("$.page.size", "widthMm and heightMm must be positive numbers");
  }

  if (input.pecha !== undefined) {
    const pe = input.pecha;
    if (!isObj(pe) || !isObj(pe.leaf) || !isObj(pe.frame) || !isObj(pe.body) || !isObj(pe.opening) || !isObj(pe.title) || !isObj(pe.marginLabel))
      err("$.pecha", "requires leaf, frame, body, opening, title, marginLabel");
    else {
      for (const k of ["body", "opening", "title"] as const) {
        const lines = (pe[k] as J).lines;
        if (!(typeof lines === "number" && Number.isInteger(lines) && lines >= 1 && lines <= 20)) err(`$.pecha.${k}.lines`, "must be an integer 1–20");
      }
      const leaf = pe.leaf as J;
      if (!(typeof leaf.widthMm === "number" && leaf.widthMm > 0 && typeof leaf.heightMm === "number" && leaf.heightMm > 0)) err("$.pecha.leaf", "widthMm and heightMm must be positive");
      for (const k of ["text"] as const) {
        const t = (pe.marginLabel as J)[k];
        if (typeof t !== "string" || !isStorageForm(t)) err(`$.pecha.marginLabel.${k}`, "must be an NFC string");
      }
      const tt = (pe.title as J).text;
      if (typeof tt !== "string" || !isStorageForm(tt)) err("$.pecha.title.text", "must be an NFC string");
    }
  }

  if (!Array.isArray(input.body)) err("$.body", "must be an array");
  else {
    const ids = new Set<string>();
    input.body.forEach((b, i) => {
      const p = `$.body[${i}]`;
      if (!isObj(b)) return err(p, "not an object");
      if (typeof b.type !== "string" || !BLOCK_TYPES.has(b.type)) return err(`${p}.type`, `unknown block type ${JSON.stringify(b.type)}`);
      if (typeof b.id !== "string") err(`${p}.id`, "missing");
      else if (ids.has(b.id)) err(`${p}.id`, `duplicate block id ${b.id}`);
      else ids.add(b.id);
      if (b.type === "heading" && ![1, 2, 3].includes(b.level as number)) err(`${p}.level`, "must be 1, 2 or 3");
      if (b.type === "verse") {
        if (!Array.isArray(b.lines)) err(`${p}.lines`, "must be an array");
        else b.lines.forEach((l, j) => checkInlines(l, `${p}.lines[${j}]`, err));
      } else if (b.type !== "pageBreak") checkInlines(b.content, `${p}.content`, err);
    });
  }
  return errors;
}

function checkInlines(list: unknown, path: string, err: (p: string, m: string) => void) {
  if (!Array.isArray(list)) return err(path, "must be an array");
  list.forEach((n, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(n)) return err(p, "not an object");
    if (n.type === "hardBreak") return;
    if (n.type !== "text") return err(`${p}.type`, `unknown inline type ${JSON.stringify(n.type)}`);
    if (typeof n.text !== "string" || n.text.length === 0) return err(`${p}.text`, "must be a non-empty string");
    if (!isStorageForm(n.text)) err(`${p}.text`, "text is not in Unicode NFC (storage form)");
    if (n.marks !== undefined) {
      if (!Array.isArray(n.marks)) return err(`${p}.marks`, "must be an array");
      n.marks.forEach((m, k) => {
        if (!isObj(m) || !MARK_TYPES.has(m.type as string)) err(`${p}.marks[${k}]`, `unknown mark ${JSON.stringify(isObj(m) ? m.type : m)}`);
      });
    }
  });
}

export function assertDocument(input: unknown): asserts input is ChoekayDocument {
  const errors = validateDocument(input);
  if (errors.length) throw new FormatValidationError(errors);
}
