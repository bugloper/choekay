import { app } from "electron";
import { writeFile } from "node:fs/promises";
import { htmlFileToPdf, htmlFileToPng } from "./pdf";
import { startApp } from "./app";

/**
 * Headless render mode, used by scripts/proof.ts and CI:
 *   electron . --render <in.html> <out.pdf> [--png <out.png>]
 */
async function renderMode(args: string[]) {
  const [input, output] = args;
  if (!input || !output) throw new Error("usage: --render <in.html> <out.pdf> [--png <out.png>]");
  const r = await htmlFileToPdf(input);
  await writeFile(output, r.pdf);
  const pngAt = args.indexOf("--png");
  if (pngAt >= 0 && args[pngAt + 1]) await writeFile(args[pngAt + 1]!, await htmlFileToPng(input));
  process.stdout.write(JSON.stringify({ output, fontsLoaded: r.fontsLoaded, fontsFailed: r.fontsFailed, platformFonts: r.platformFonts, layout: r.layout, pdfPages: r.pdfPages }) + "\n");
}

const renderAt = process.argv.indexOf("--render");
app.whenReady().then(async () => {
  if (renderAt >= 0) {
    try {
      await renderMode(process.argv.slice(renderAt + 1));
      app.exit(0);
    } catch (e) {
      process.stderr.write(String(e instanceof Error ? e.stack : e) + "\n");
      app.exit(1);
    }
    return;
  }
  await startApp();
});

app.on("window-all-closed", () => {
  if (renderAt < 0 && process.platform !== "darwin") app.quit();
});
