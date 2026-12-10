# CODE STUDIO — barcode label generator

Single-page tool (`index.html`): load Excel/CSV or a Google Sheet, style labels, export PDFs.

## Built for large data (100,000+ rows tested)
- **Data View**: virtual-scrolling grid, instant search/filters, shift+click range select.
- **Bulk edit**: find & replace, prefix/suffix, set, serial numbers, zero-pad, trim, case — on selected or filtered rows, with undo. Double-click a cell to edit it.
- **Checks**: ⚠ duplicate codes, ✔ codes invalid for the chosen barcode type. Export edited data to CSV/XLSX.
- **Excel/CSV loading**: first sheet only, parsed in a background worker, with progress and cancel.
- **Google Sheets**: script v2 loads in parallel 2,000-row chunks with local cache (⚡ CACHED). Re-copy the script from the app and deploy a new version; the old script still works.
- **PDF**: FAST (JPEG ~305 dpi) or lossless PNG, auto-split into several files for big batches, progress/ETA/cancel.
