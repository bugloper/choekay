/** Build main, preload and renderer with Bun's bundler; copy fonts. */
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
await rm(dist, { recursive: true, force: true });

async function bundle(cfg: Parameters<typeof Bun.build>[0]) {
  const r = await Bun.build(cfg);
  if (!r.success) {
    for (const l of r.logs) console.error(l);
    process.exit(1);
  }
}

await bundle({
  entrypoints: [join(root, "src/main/main.ts")],
  outdir: join(dist, "main"),
  target: "node",
  format: "cjs",
  naming: "[name].cjs",
  // @choekay/fonts (harfbuzzjs: ESM + WASM) is loaded with import() at runtime.
  external: ["electron"],
});
// Font checker (HarfBuzz WASM) as a separate ESM chunk, imported on demand by main.
await bundle({
  entrypoints: [join(root, "../../packages/fonts/src/index.ts")],
  outdir: join(dist, "main"),
  target: "node",
  format: "esm",
  naming: "fonts.mjs",
  external: ["harfbuzzjs"],
});
// Ship harfbuzzjs (ESM + WASM) beside fonts.mjs so packaged apps need no node_modules.
{
  const { realpathSync } = await import("node:fs");
  const src = realpathSync(join(root, "../../node_modules/harfbuzzjs"));
  const dst = join(dist, "main", "node_modules", "harfbuzzjs");
  await mkdir(dst, { recursive: true });
  await cp(join(src, "package.json"), join(dst, "package.json"));
  await cp(join(src, "dist"), join(dst, "dist"), { recursive: true });
  await cp(join(src, "LICENSE"), join(dst, "LICENSE"));
}
await bundle({
  entrypoints: [join(root, "src/main/preload.ts")],
  outdir: join(dist, "main"),
  target: "node",
  format: "cjs",
  naming: "[name].cjs",
  external: ["electron"],
});
await bundle({
  entrypoints: [join(root, "src/renderer/index.html")],
  outdir: join(dist, "renderer"),
  target: "browser",
  minify: false,
  publicPath: "./",
});
// file:// pages cannot load ES module scripts (no MIME type, CORS origin "null"),
// so the renderer bundle is loaded as a classic deferred script.
{
  const htmlPath = join(dist, "renderer", "index.html");
  let html = await Bun.file(htmlPath).text();
  html = html.replace(/<script type="module" crossorigin/g, "<script defer").replace(/ crossorigin/g, "");
  await Bun.write(htmlPath, html);
  for (const f of new Bun.Glob("*.js").scanSync(join(dist, "renderer"))) {
    const js = await Bun.file(join(dist, "renderer", f)).text();
    if (/^\s*(export|import)\s/m.test(js)) throw new Error(`${f} contains ES module syntax; cannot load as classic script`);
  }
}
await mkdir(join(dist, "fonts"), { recursive: true });
await cp(join(root, "../../fonts"), join(dist, "fonts"), { recursive: true });
console.log("built", dist);
