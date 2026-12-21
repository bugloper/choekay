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
