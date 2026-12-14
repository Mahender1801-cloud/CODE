# CODE STUDIO — barcode label generator

Single-page tool (`index.html`): load Excel/CSV or a Google Sheet, style labels, export PDFs.

## Built for large data (100,000+ rows tested)
- **Data View**: virtual-scrolling grid, instant search/filters, shift+click range select.
- **Bulk edit**: find & replace, prefix/suffix, set, serial numbers, zero-pad, trim, case — on selected or filtered rows, with undo. Double-click a cell to edit it.
- **Checks**: ⚠ duplicate codes, ✔ codes invalid for the chosen barcode type. Export edited data to CSV/XLSX.
- **Excel/CSV loading**: first sheet only, parsed in a background worker, with progress and cancel.
- **Google Sheets**: script v2 loads in parallel 2,000-row chunks with local cache (⚡ CACHED). Re-copy the script from the app and deploy a new version; the old script still works.
- **PDF**: FAST (JPEG ~305 dpi) or lossless PNG, auto-split into several files for big batches, progress/ETA/cancel.

## 3D / STL tab — 3D-printable QR codes & barcodes

Turn any code into a printable model — no server, everything runs in your browser.

- **Any code type**: QR (L/M/Q/H error correction) plus every 1D barcode the tool supports (Code 128, Code 39, EAN, UPC, ITF…).
- **Content**: a row from your loaded data, or any typed text / URL.
- **Base**: rounded or rectangular, width, thickness, corner radius; optional **border** (width + height); relief height, margin, **invert**.
- **Title text** (none / code value / custom) raised under the code.
- **Extras**: keychain hole, **magnet pockets** (1 / 2 / 4, Ø + depth), **NFC/RFID pocket**.
- **Live 3D preview** (drag = rotate, wheel = zoom) and 2D top view.
- **Print-readiness check** on every model: closed (watertight) solids, plus warnings when the code's module size is too small for your nozzle (with the recommended minimum) or a pocket doesn't fit.
- **Export**: binary or ASCII STL, one merged file or **separate parts** (base / border / code / title) in a ZIP so you can print the code in a second colour.
- **Batch**: one STL per data row (selected rows, else all) bundled into ZIPs of 500, with progress, ETA and cancel (~200 models/second).

Geometry lives in `stl3d.js` (pure, dependency-light, unit-tested: closed meshes, exact volumes, QR decoded back from the model). `earcut.min.js` (ISC licence) triangulates outlines.

## Ease of use
- **Quick-start card** with one-click *Try sample data* (hides itself once data is loaded).
- **Drop a file anywhere** on the page to load it.
- **3D presets**: Keychain, Plaque + title, Magnet badge, NFC tag; **📷 PNG** snapshot of the preview.
- **Phone layout**: Setup / Preview switch bar, preview shown first in 3D, no iOS zoom-on-focus.
- **Shortcuts**: `Alt+1…4` switch tabs, `Ctrl+Enter` exports the STL in the 3D tab.

## 3D tab — more features
- **3MF export** with a colour per part (base / border / code / title) for multi-colour printers, besides binary & ASCII STL.
- **Colour pickers + show/hide** per part in the preview, plus an **auto-rotate** turntable.
- **Print estimate**: weight, filament length and a rough time (PLA).
- **⇔ Fit width for reliable scan**: sizes the model so the smallest dot is 2× your nozzle.
- **🔗 Share link**: copies a URL that reopens the tab with your exact settings; **↺ Reset all**.
- **Batch from a pasted list or a serial series** (prefix, start, count, zero-pad) — no spreadsheet needed.
- Warning when a large corner radius would cut off the code's corners.
- Clean geometry: the code and title layers are merged outlines (no overlapping boxes); corner-touching modules are separated by 1.5 µm so every edge has exactly two faces — passes the official lib3mf manifold check.
