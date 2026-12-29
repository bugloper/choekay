import { describe, expect, test } from "bun:test";
import { strToU8, unzipSync, zipSync, strFromU8 } from "fflate";
import corpus from "../../../corpus/corpus.json";
import {
  emptyDocument,
  MIME_TYPE,
  newId,
  PackageIntegrityError,
  plainText,
  readPackage,
  validateDocument,
  writePackage,
  type ChoekayDocument,
} from "./index";

function sampleDoc(): ChoekayDocument {
  const d = emptyDocument("ཞལ་འདོན།", "dz");
  const prayer = corpus.entries.find((e) => e.id === "bo-prayer-seven-line")!;
  const mani = corpus.entries.find((e) => e.id === "bo-mantra-mani")!;
  d.body = [
    { type: "heading", id: newId(), level: 1, content: [{ type: "text", text: "ཚིག་བདུན་གསོལ་འདེབས།" }] },
    { type: "verse", id: newId(), lines: prayer.text.split(" །").filter(Boolean).map((l) => [{ type: "text" as const, text: l }]) },
    { type: "mantra", id: newId(), lang: "sa-Tibt", content: [{ type: "text", text: mani.text, marks: [{ type: "bold" }] }] },
    { type: "paragraph", id: newId(), lang: "en", content: [{ type: "text", text: "oṃ maṇi padme hūṃ", lang: "sa-Latn" }] },
    { type: "pageBreak", id: newId() },
    { type: "colophon", id: newId(), content: [{ type: "text", text: "ཀུ་ཟུ་ཟང་པོ་ལ།" }] },
  ];
  return d;
}

describe("validation", () => {
  test("a well-formed document has no errors", () => {
    expect(validateDocument(sampleDoc())).toEqual([]);
  });

  test("rejects non-NFC text instead of silently normalizing it", () => {
    const d = sampleDoc();
    d.body[0] = { type: "paragraph", id: newId(), content: [{ type: "text", text: "\u0F40\u0F73" }] };
    expect(validateDocument(d).map((e) => e.path)).toEqual(["$.body[0].content[0].text"]);
  });

  test("rejects a newer format version with an actionable message", () => {
    const d = { ...sampleDoc(), formatVersion: 2 };
    expect(validateDocument(d)[0]!.message).toContain("Update the application");
  });

  test("rejects unknown block types and duplicate ids", () => {
    const d = sampleDoc() as unknown as { body: unknown[] };
    const first = d.body[0] as { id: string };
    d.body.push({ type: "mystery", id: "x" }, { type: "pageBreak", id: first.id });
    const paths = validateDocument(d).map((e) => e.path);
    expect(paths).toContain(`$.body[${d.body.length - 2}].type`);
    expect(paths).toContain(`$.body[${d.body.length - 1}].id`);
  });
});

describe("container", () => {
  test("round-trips every code point exactly", async () => {
    const doc = sampleDoc();
    const bytes = await writePackage({ document: doc, assets: new Map([["assets/a.bin", new Uint8Array([1, 2, 3])]]) }, "test");
    const back = await readPackage(bytes);
    expect(back.document).toEqual(doc);
    expect(plainText(back.document)).toBe(plainText(doc));
    expect([...back.assets.keys()]).toEqual(["assets/a.bin"]);
  });

  test("mimetype is the first entry and stored uncompressed (sniffable like EPUB)", async () => {
    const bytes = await writePackage({ document: sampleDoc(), assets: new Map() }, "test");
    expect(strFromU8(bytes.subarray(30, 38))).toBe("mimetype");
    expect(strFromU8(bytes.subarray(38, 38 + MIME_TYPE.length))).toBe(MIME_TYPE);
  });

  test("detects a damaged document.json", async () => {
    const bytes = await writePackage({ document: sampleDoc(), assets: new Map() }, "test");
    const files = unzipSync(bytes);
    const tampered = JSON.parse(strFromU8(files["document.json"]!));
    tampered.metadata.title = "changed";
    files["document.json"] = strToU8(JSON.stringify(tampered));
    expect(readPackage(zipSync(files))).rejects.toBeInstanceOf(PackageIntegrityError);
  });

  test("refuses to write an invalid document", async () => {
    const d = sampleDoc();
    (d.body[0] as { type: string }).type = "bogus";
    expect(writePackage({ document: d, assets: new Map() }, "test")).rejects.toThrow("unknown block type");
  });
});

test("pecha layout: validated, round-trips through the container", async () => {
  const { defaultPechaLayout, emptyDocument, validateDocument, writePackage, readPackage } = await import("./index");
  const d = emptyDocument("t", "bo");
  d.pecha = defaultPechaLayout("ཚིག་བདུན།");
  expect(validateDocument(d)).toEqual([]);
  const back = await readPackage(await writePackage({ document: d, assets: new Map() }, "test"));
  expect(back.document.pecha).toEqual(d.pecha);
  const bad = structuredClone(d);
  bad.pecha!.body.lines = 0;
  bad.pecha!.marginLabel.text = "\u0F40\u0F7A\u0F71"; // not NFC
  const paths = validateDocument(bad).map((e) => e.path);
  expect(paths).toContain("$.pecha.body.lines");
  expect(paths).toContain("$.pecha.marginLabel.text");
});

test("pecha columns and images: validated, assets listed, round-trip", async () => {
  const { defaultPechaLayout, emptyDocument, pechaColumns, referencedAssets, validateDocument, writePackage, readPackage } = await import("./index");
  const d = emptyDocument("t", "bo");
  d.pecha = defaultPechaLayout("t");
  // Default columns follow the legacy box widths.
  expect(pechaColumns(d.pecha, "opening")).toEqual([{ type: "box", widthMm: 70 }, { type: "text" }, { type: "box", widthMm: 70 }]);
  d.pecha.columns = { body: [{ type: "box", widthMm: 40 }, { type: "box", widthMm: 12 }, { type: "text" }, { type: "box", widthMm: 12 }, { type: "box", widthMm: 40 }] };
  d.pecha.sideColumns = { "3": [{ type: "image", widthMm: 40, asset: "assets/a.png", caption: "རྡོ་རྗེ་སེམས་དཔའ།" }, { type: "text" }, { type: "image", widthMm: 40, asset: "assets/b.jpg" }] };
  d.pecha.outerFrame = { style: "single", gapMm: 6 };
  d.pecha.marginLabel.position = "margin";
  d.pecha.title.framed = false;
  expect(validateDocument(d)).toEqual([]);
  expect([...referencedAssets(d)].sort()).toEqual(["assets/a.png", "assets/b.jpg"]);
  const img = new Uint8Array([137, 80, 78, 71]);
  const back = await readPackage(await writePackage({ document: d, assets: new Map([["assets/a.png", img], ["assets/b.jpg", img]]) }, "test"));
  expect(back.document.pecha).toEqual(d.pecha);
  expect(back.assets.get("assets/a.png")).toEqual(img);

  const bad = structuredClone(d);
  bad.pecha!.columns!.body = [{ type: "box", widthMm: 10 }];
  bad.pecha!.sideColumns = { "0": [{ type: "image", widthMm: 10, asset: "../x.png" }] };
  const paths = validateDocument(bad).map((e) => e.path);
  expect(paths).toContain("$.pecha.columns.body");
  expect(paths).toContain("$.pecha.sideColumns.0");
  expect(paths).toContain("$.pecha.sideColumns.0[0].asset");
});

test("docx import: headings, marks, alignment, breaks; legacy fonts refused", async () => {
  const { zipSync, strToU8 } = await import("fflate");
  const { importDocx } = await import("./index");
  const docx = (body: string) => zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "word/styles.xml": strToU8('<w:styles><w:style w:type="paragraph" w:styleId="Berschrift1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Titel"><w:name w:val="Title"/></w:style></w:styles>'),
    "docProps/core.xml": strToU8("<cp:coreProperties><dc:title>བཀྲ་ཤིས།</dc:title></cp:coreProperties>"),
    "word/document.xml": strToU8(`<w:document><w:body>${body}</w:body></w:document>`),
  });
  const r = importDocx(docx(
    '<w:p><w:pPr><w:pStyle w:val="Titel"/><w:jc w:val="center"/></w:pPr><w:r><w:t>ཚིག་བདུན།</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:pStyle w:val="Berschrift1"/></w:pPr><w:r><w:t>ལེའུ་དང་པོ།</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:b/><w:i w:val="0"/></w:rPr><w:t xml:space="preserve">bold </w:t></w:r><w:r><w:t>plain &amp; more</w:t><w:br/><w:t>line two</w:t><w:br w:type="page"/><w:t>after break</w:t></w:r></w:p>' +
    '<w:p><w:r><w:drawing/></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:t>\u0F40\u0F7A\u0F71</w:t></w:r></w:p>',
  ), "file", "bo");
  const d = r.document!;
  expect(d.metadata.title).toBe("བཀྲ་ཤིས།");
  expect(d.body.map((b) => b.type)).toEqual(["heading", "heading", "paragraph", "pageBreak", "paragraph", "paragraph"]);
  expect(d.body[0]).toMatchObject({ level: 1, align: "center", content: [{ text: "ཚིག་བདུན།" }] });
  expect(d.body[1]).toMatchObject({ level: 2 });
  expect(d.body[2]).toMatchObject({ content: [{ text: "bold ", marks: [{ type: "bold" }] }, { text: "plain & more" }, { type: "hardBreak" }, { text: "line two" }] });
  expect(d.body[4]).toMatchObject({ content: [{ text: "after break" }] });
  expect(d.body[5]).toMatchObject({ content: [{ text: "\u0F40\u0F71\u0F7A" }] }); // stored as NFC
  expect(r.normalized).toBe(1);
  expect(r.notImported).toEqual(["1 image"]);

  const legacy = importDocx(docx('<w:p><w:r><w:rPr><w:rFonts w:ascii="Sambhota Dhoeb" w:hAnsi="Sambhota Dhoeb"/></w:rPr><w:t>aAEsTak</w:t></w:r></w:p><w:p><w:r><w:rPr><w:rFonts w:ascii="Microsoft Himalaya"/></w:rPr><w:t>abc</w:t></w:r></w:p>'), "f", "bo");
  expect(legacy.document).toBeNull();
  expect(legacy.legacyFonts).toEqual([{ font: "Sambhota Dhoeb", chars: 7 }]);
});

test("history round-trips; diff matches blocks by id and merges chosen changes", async () => {
  const { emptyDocument, writePackage, readPackage, diffDocuments, applyChanges, newId } = await import("./index");
  const a = emptyDocument("t", "bo");
  const p = (text: string, id = newId()) => ({ type: "paragraph" as const, id, content: [{ type: "text" as const, text }] });
  const ids = [newId(), newId(), newId()];
  a.body = [p("བཀྲ་ཤིས་བདེ་ལེགས།", ids[0]), p("སྐྱབས་སུ་མཆི།", ids[1]), p("delete me", ids[2])];
  const b = structuredClone(a);
  b.body = [p("བཀྲ་ཤིས་བདེ་ལེགས་ཕུན་སུམ་ཚོགས།", ids[0]), p("སྐྱབས་སུ་མཆི།", ids[1]), p("new block")];
  const back = await readPackage(await writePackage({ document: b, assets: new Map(), history: [{ id: newId(), savedAt: "2026-01-01T00:00:00Z", label: "first", document: a }] }, "t"));
  expect(back.history!.map((v) => v.label)).toEqual(["first"]);
  expect(back.history![0]!.document.body).toEqual(a.body);

  const d = diffDocuments(a, b);
  expect(d.map((c) => c.kind)).toEqual(["changed", "same", "removed", "added"]);
  const changed = d[0] as { parts: { kind: string; text: string }[] };
  expect(changed.parts.filter((x) => x.kind !== "same").map((x) => [x.kind, x.text])).toEqual([["removed", "ལེགས།"], ["added", "ལེགས་ཕུན་སུམ་ཚོགས།"]]);
  // A replaced phrase reads as one removal and one addition, not interleaved syllables.
  const { textDiff } = await import("./index");
  expect(textDiff("སྦྱིན་སོགས་བསོད་ནམས་ཀྱིས། །", "སྦྱིན་སོགས་དགེ་བ་ཡིས། །").filter((x) => x.kind !== "same").map((x) => [x.kind, x.text]))
    .toEqual([["removed", "བསོད་ནམས་ཀྱིས།"], ["added", "དགེ་བ་ཡིས།"]]);
  // Take the edit to block 1 and the new block, keep the deleted block.
  const merged = applyChanges(d, [true, false, true]);
  expect(merged.map((x) => (x as { content: { text: string }[] }).content[0]!.text)).toEqual(["བཀྲ་ཤིས་བདེ་ལེགས་ཕུན་སུམ་ཚོགས།", "སྐྱབས་སུ་མཆི།", "delete me", "new block"]);
});
