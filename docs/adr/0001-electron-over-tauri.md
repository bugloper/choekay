# 0001 Electron, not Tauri

Status: accepted (owner's stack decision, confirmed by the typography proof)

## Context
The editor and the PDF must shape Dzongkha identically on every platform. Tauri renders with the OS web view: WKWebView (CoreText) on macOS, WebView2 (Chromium) on Windows and WebKitGTK (HarfBuzz) on Linux. These differ in shaping, line breaking, font fallback and printing.

## Decision
Electron. It bundles one Chromium version: HarfBuzz shaping, ICU segmentation, `printToPDF` through Skia.

## Consequences
- Larger download (~100 MB). We accept this for identical output everywhere.
- The Chromium version is pinned per release, so typography can change only when we upgrade, and the proof suite must pass before each upgrade.
- Main/renderer isolation: `contextIsolation`, `sandbox` and a narrow preload API (`src/shared/api.ts`).
