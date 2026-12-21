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
