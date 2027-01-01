# PDF TypeScript features

[Project overview](README.md) · [Quick start](README.md#quick-start) · [CLI](README.md#json-cli)

[Build the field guide](README.md#quick-start) with `npm run demo`. Open `build/guide.pdf` and follow the footer links between the lake and its elevation profile. The [example](examples/guide.mjs) combines paths, gradients, embedded type and page destinations.

## Create a document

- [Draw from TypeScript](README.md#draw-from-typescript) on A4, Letter or custom pages. Register a font once, then reuse it for searchable labels on multiple pages.
- [Position artwork](README.md#page-coordinates-and-drawing) in points measured from the upper left. Save and restore drawing state around transforms, clips and opacity changes.
- Draw PNG and JPEG images, fill SVG paths and link regions to another page or a URL. Call `save()` to get PDF bytes after each round of edits.
- Color a chart line with a linear gradient. Both `fill` and `stroke` accept a gradient with endpoints and color stops. Skia pictures keep clamped linear gradient strokes, dashes and transforms as vectors.

## Connect other tools

[Replay a Skia picture](README.md#skia-pictures) for vector paths and glyph outlines. For a command-line workflow, render the [JSON drawing](examples/drawing.json) with the [PDF CLI](README.md#json-cli). A dash selects standard input or output so you can pipe a drawing through another process.
