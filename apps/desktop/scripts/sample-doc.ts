/** A small structured document built from the corpus, used by the proof and as a demo file. */
import corpus from "../../../corpus/corpus.json";
import { emptyDocument, newId, type ChoekayDocument } from "@choekay/format";

export function sampleDocument(): ChoekayDocument {
  const get = (id: string) => corpus.entries.find((e) => e.id === id)!.text;
  const verse = (text: string) => text.split(" །").filter(Boolean).map((l) => [{ type: "text" as const, text: l + " །" }]);
  const doc = emptyDocument("Sample prayer book (unverified corpus text)", "dz");
  doc.body = [
    { type: "heading", id: newId(), level: 1, content: [{ type: "text", text: "ཚིག་བདུན་གསོལ་འདེབས།" }] },
    { type: "verse", id: newId(), lines: verse(get("bo-prayer-seven-line")) },
    { type: "mantra", id: newId(), lang: "sa-Tibt", content: [{ type: "text", text: get("bo-mantra-vajra-guru"), marks: [{ type: "bold" }] }] },
    { type: "paragraph", id: newId(), lang: "en", content: [{ type: "text", text: get("mixed-bo-en-wylie") }] },
    { type: "paragraph", id: newId(), lang: "sa-Latn", content: [{ type: "text", text: get("sa-iast"), marks: [{ type: "italic" }] }] },
    { type: "pageBreak", id: newId() },
    { type: "heading", id: newId(), level: 2, content: [{ type: "text", text: "སྐྱབས་འགྲོ་སེམས་བསྐྱེད།" }] },
    { type: "verse", id: newId(), lines: verse(get("bo-prayer-refuge-bodhicitta")) },
    { type: "paragraph", id: newId(), align: "justify", content: [{ type: "text", text: get("stress-long-syllable-line") }] },
    { type: "paragraph", id: newId(), content: [{ type: "text", text: "Typing slips for the Text check panel: \u0F40\u0F72\u0FB1 \u0F40\u0F0B\u0F72", lang: "en" }] },
    { type: "colophon", id: newId(), content: [{ type: "text", text: get("dz-greeting") }] },
  ];
  return doc;
}

if (import.meta.main) {
  const { writePackage } = await import("@choekay/format");
  const out = Bun.argv[2] ?? "out/sample.choekay";
  await Bun.write(out, await writePackage({ document: sampleDocument(), assets: new Map() }, "sample-doc script"));
  console.log("wrote", out);
}
