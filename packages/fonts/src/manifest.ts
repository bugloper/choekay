import { join } from "node:path";
import manifest from "../../../fonts/fonts.json";
import { loadFont, type LoadedFont } from "./coverage";

export const FONTS_DIR = join(import.meta.dir, "../../../fonts");
export type FontEntry = (typeof manifest.fonts)[number];
export const fontEntries: FontEntry[] = manifest.fonts;

export async function loadBundled(entry: FontEntry): Promise<LoadedFont> {
  return loadFont(entry.id, await Bun.file(join(FONTS_DIR, entry.file)).arrayBuffer());
}
