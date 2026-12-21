/**
 * Package the desktop app with electron-builder.
 *
 *   bun scripts/package.ts            installers for the current OS
 *   bun scripts/package.ts --dir      unpacked app only (for the smoke test)
 *
 * The app is staged in out/stage with only what runs: dist/ (bundled main,
 * preload, renderer, fonts, HarfBuzz WASM) and a minimal package.json. No
 * node_modules are packaged, so electron-builder never walks the Bun
 * workspace's dependency tree.
 */
import { $ } from "bun";
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const repo = join(root, "../..");
const stage = join(root, "out", "stage");
const output = join(root, "release");
const pkg = await Bun.file(join(root, "package.json")).json();
const electronVersion: string = (await Bun.file(join(root, "node_modules/electron/package.json")).json()).version;

await $`bun scripts/build.ts`.cwd(root);
await rm(stage, { recursive: true, force: true });
await mkdir(stage, { recursive: true });
await cp(join(root, "dist"), join(stage, "dist"), { recursive: true });
await cp(join(repo, "LICENSE"), join(stage, "LICENSE"));

await Bun.write(join(stage, "package.json"), JSON.stringify({
  name: "choekay",
  productName: "Choekay",
  version: pkg.version,
  description: "Dzongkha and Tibetan document and pecha publishing",
  author: "Choekay contributors",
  license: "MIT",
  homepage: "https://github.com/bugloper/choekay",
  repository: "github:bugloper/choekay",
  desktopName: "choekay.desktop",
  main: "dist/main/main.cjs",
}, null, 2));

const config = {
  appId: "io.github.bugloper.choekay",
  productName: "Choekay",
  electronVersion,
  npmRebuild: false,
  // Unpacked: fonts and the HarfBuzz WASM are read by path and file:// URL.
  asar: false,
  files: ["dist/**/*", "package.json", "LICENSE"],
  directories: { output, buildResources: join(root, "build") },
  artifactName: "Choekay-${version}-${os}-${arch}.${ext}",
  fileAssociations: [{ ext: "choekay", name: "Choekay document", description: "Choekay document", role: "Editor", mimeType: "application/vnd.choekay+zip" }],
  // Writes app-update.yml into the app and latest*.yml beside the installers;
  // the release workflow uploads them, and the app's updater reads them.
  publish: { provider: "github", owner: "bugloper", repo: "choekay", releaseType: "prerelease" },
  mac: {
    category: "public.app-category.productivity",
    target: [{ target: "dmg", arch: ["arm64", "x64"] }, { target: "zip", arch: ["arm64", "x64"] }],
    // Ad-hoc signature: required to run on Apple silicon. Not notarized.
    identity: "-",
    hardenedRuntime: false,
  },
  win: {
    target: [{ target: "nsis", arch: ["x64", "arm64"] }, { target: "zip", arch: ["x64", "arm64"] }],
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    artifactName: "Choekay-${version}-windows-${arch}-setup.${ext}",
  },
  linux: {
    target: [{ target: "AppImage", arch: ["x64"] }, { target: "deb", arch: ["x64"] }],
    category: "Office",
    syncDesktopName: true,
    maintainer: "Choekay contributors",
  },
};
await Bun.write(join(stage, "electron-builder.json"), JSON.stringify(config, null, 2));

const dirOnly = Bun.argv.includes("--dir");
// The release workflow publishes; never let electron-builder publish on a tag.
await $`bun x electron-builder --projectDir ${stage} --publish never ${dirOnly ? ["--dir"] : []}`.cwd(root);
console.log(`packaged into ${output}`);
