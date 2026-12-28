/**
 * The .choekay file: a ZIP container, like EPUB and ODF.
 *
 *   mimetype            "application/vnd.choekay+zip", first entry, stored uncompressed
 *   manifest.json       format version, writer, file list with SHA-256 digests
 *   document.json       the ChoekayDocument (UTF-8 JSON)
 *   assets/…            images and other binary parts
 *   history/<id>.json   earlier saved versions: { id, savedAt, label?, document }
 *
 * Any ZIP tool can open it and any JSON reader can read the text, so a
 * document stays readable without this application.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { FORMAT_VERSION, MIME_TYPE, type ChoekayDocument } from "./model";
import { assertDocument } from "./validate";

export interface Manifest {
  mimeType: typeof MIME_TYPE;
  formatVersion: number;
  writer: string;
  files: { path: string; sha256: string; bytes: number }[];
}

/** An earlier version of the document, kept in the file. */
export interface Version {
  id: string;
  /** ISO 8601. */
  savedAt: string;
  label?: string;
  document: ChoekayDocument;
}

export interface Package {
  document: ChoekayDocument;
  assets: Map<string, Uint8Array>;
  /** Oldest first. */
  history?: Version[];
}

async function sha256(data: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function writePackage(pkg: Package, writer: string): Promise<Uint8Array> {
  assertDocument(pkg.document);
  const parts = new Map<string, Uint8Array>();
  parts.set("document.json", strToU8(JSON.stringify(pkg.document, null, 2)));
  for (const [path, data] of pkg.assets) {
    if (!path.startsWith("assets/") || path.includes("..")) throw new Error(`invalid asset path ${path}`);
    parts.set(path, data);
  }
  for (const v of pkg.history ?? []) {
    if (!/^[0-9a-f-]{36}$/.test(v.id)) throw new Error(`invalid version id ${v.id}`);
    assertDocument(v.document);
    parts.set(`history/${v.id}.json`, strToU8(JSON.stringify(v)));
  }
  const manifest: Manifest = { mimeType: MIME_TYPE, formatVersion: FORMAT_VERSION, writer, files: [] };
  for (const [path, data] of parts) manifest.files.push({ path, sha256: await sha256(data), bytes: data.length });

  const zip: Zippable = {
    mimetype: [strToU8(MIME_TYPE), { level: 0 }],
    "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
  };
  for (const [path, data] of parts) zip[path] = [data, { level: path.endsWith(".json") ? 6 : 0 }];
  return zipSync(zip);
}

export class PackageIntegrityError extends Error {}

export async function readPackage(bytes: Uint8Array): Promise<Package & { manifest: Manifest }> {
  const files = unzipSync(bytes);
  const mt = files["mimetype"];
  if (!mt || strFromU8(mt) !== MIME_TYPE) throw new PackageIntegrityError("not a Choekay document (mimetype entry missing or wrong)");
  const mf = files["manifest.json"];
  if (!mf) throw new PackageIntegrityError("manifest.json missing");
  const manifest = JSON.parse(strFromU8(mf)) as Manifest;
  for (const f of manifest.files) {
    const data = files[f.path];
    if (!data) throw new PackageIntegrityError(`${f.path} listed in manifest but missing`);
    if ((await sha256(data)) !== f.sha256) throw new PackageIntegrityError(`${f.path} is damaged (checksum mismatch)`);
  }
  const docBytes = files["document.json"];
  if (!docBytes) throw new PackageIntegrityError("document.json missing");
  const document: unknown = JSON.parse(strFromU8(docBytes));
  assertDocument(document);
  const assets = new Map<string, Uint8Array>();
  for (const [path, data] of Object.entries(files)) if (path.startsWith("assets/")) assets.set(path, data);
  const history: Version[] = [];
  for (const f of manifest.files) {
    if (!f.path.startsWith("history/")) continue;
    const v = JSON.parse(strFromU8(files[f.path]!)) as Version;
    assertDocument(v.document);
    history.push(v);
  }
  history.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  return { document, assets, history, manifest };
}
