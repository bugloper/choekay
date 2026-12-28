# Choekay document format, version 1

Status: draft, implemented by `packages/format`. Media type `application/vnd.choekay+zip`, extension `.choekay`.

The format exists so a text stays readable in fifty years without this software. It is a ZIP file containing UTF-8 JSON, like EPUB and ODF. It is independent of the editor, so the editor's internal JSON never reaches disk.

## Container

| Entry | Rules |
|---|---|
| `mimetype` | First entry, stored uncompressed, content exactly `application/vnd.choekay+zip`. Tools can identify the file from byte offset 38. |
| `manifest.json` | `{ mimeType, formatVersion, writer, files: [{ path, sha256, bytes }] }`. Readers verify every digest and refuse damaged files. |
| `document.json` | The document (below). |
| `assets/…` | Binary parts (images). Paths must start with `assets/` and contain no `..`. |
| `history/<id>.json` | Optional. An earlier saved version: `{ "id": "<uuid>", "savedAt": "<ISO 8601>", "label"?: string, "document": <document as in document.json> }`. Listed in the manifest like every other part. Readers that do not use history ignore these entries. |

## Document

```jsonc
{
  "format": "choekay",
  "formatVersion": 1,
  "id": "uuid",
  "metadata": { "title", "language" /* BCP 47 */, "authors"?, "translators"?, "source"?, "lineage"?, "created", "modified" /* ISO 8601 */ },
  "styles": { "fonts": { "Tibt": { "family", "id"? }, "Latn": {…} }, "sizePt": 16, "lineHeight": 1.9 },
  "page": {
    "size": { "name": "A4", "widthMm": 210, "heightMm": 297 },
    "orientation": "portrait" | "landscape",
    "marginsMm": { "top", "right", "bottom", "left" },
    "numbering": { "style": "none" | "arabic" | "tibetan", "start": 1, "position": "footer-center" | "footer-outside" | "header-outside" }
  },
  "body": [ Block … ]
}
```

### Blocks
Every block has a unique, stable `id` and an optional `lang`.

| type | fields | meaning |
|---|---|---|
| `paragraph` | `align?`, `content: Inline[]` | prose |
| `heading` | `level: 1–3`, `align?`, `content` | title, chapter, section |
| `verse` | `lines: Inline[][]` | verse (tshigs bcad): lines are never reflowed into prose |
| `mantra` | `content` | kept together, never hyphenated or spell-checked |
| `colophon` | `content` | closing statement of authorship and circumstances |
| `pageBreak` | none | forced page break |

`align` is `start | center | end | justify`. Justified Tibetan is stretched at tshegs (see the typography research).

### Inlines
- `{ "type": "text", "text": "…", "marks"?: Mark[], "lang"? }`. `text` is non-empty and **must be Unicode NFC**; readers reject non-NFC text rather than normalizing it silently.
- `{ "type": "hardBreak" }`

Marks: `bold`, `italic`, `underline`, `strike`, `{font: FontRef}`, `{size: pt}`, `{color: "#rrggbb"}`.

### Language tags
`dz` Dzongkha, `bo` Tibetan, `sa-Tibt` Sanskrit in Tibetan script, `sa-Latn` IAST, `bo-Latn-x-wylie` Wylie, `en` English.

## Versioning
- `formatVersion` is an integer. Readers must refuse a newer major version with a clear message and must not modify the file.
- Unknown *fields* are tolerated within a version. Unknown *node types* are errors, because silently dropping content is worse than refusing to open.
- Each version bump ships a migration from the previous version, plus fixtures in the test suite.

## Planned for v2
Lists, tables, footnotes/endnotes, images with captions, bookmarks and cross-references, sections with their own page setup, structured front/back matter, and translator's notes.

## Pecha layout (optional `pecha` member)

A document may carry a traditional loose-leaf (pecha, དཔེ་ཆ) layout of the
same text. It is a second presentation, not a copy: the text is always
`body`. Readers that do not support pecha layouts must preserve the member
unchanged when saving.

| Field | Meaning |
|---|---|
| `leaf.widthMm`, `leaf.heightMm` | Leaf (side) size. |
| `frame.style` | `none`, `single` or `double` frame lines. |
| `frame.offsetsMm.{top,bottom,left,right}` | Leaf edge to frame. |
| `frame.sideBoxMm` | Width of the left and right boxes on body sides. |
| `frame.insetMm` | Frame lines to text. |
| `lineSpacing` | Line height as a multiple of text size. The text size is derived: text-box height ÷ lines ÷ lineSpacing. |
| `body.lines`, `opening.lines`, `title.lines` | Lines per side type, integers 1–20. |
| `opening.sideBoxMm` | Side-box width on the opening side (back of folio 1). |
| `title.enabled`, `title.text` | Title on the front of folio 1; empty text means `metadata.title`. NFC. |
| `marginLabel.text` | Short title in the left box of front sides. NFC. |
| `marginLabel.numbering` | `digits` (Tibetan digits), `words` (Tibetan number words — forms not yet verified) or `none`. |
| `marginLabel.direction` | `bottom-to-top` or `top-to-bottom`. |
| `print.rotateBackSides` | Rotate back sides 180° for duplex printing. |

Side order: the front of folio 1 (title, if enabled), then the back of
folio 1 (opening side), then body sides alternating front/back. Text flows
continuously; block boundaries become a single space. Every side is fully
justified at tshegs except the final line of the text.
