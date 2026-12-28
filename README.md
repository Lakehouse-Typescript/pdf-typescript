# PDF TypeScript — Create PDFs with searchable text and vector graphics

Draw vector shapes, searchable text, images and links on PDF pages in Node.js. Each drawing call records its inputs synchronously. `await document.save()` returns a complete PDF as a `Uint8Array`.

Node.js 22.22.2+ · [Quick start](#quick-start) · [Features](https://github.com/Lakehouse-Typescript/pdf-typescript/blob/main/FEATURES.md) · [Ecosystem](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs) · [Apache 2.0](LICENSE)

[![First page of the Lake Silvaplana field guide](examples/guide.png)](examples/guide.mjs)

<a id="try-the-examples"></a>

## Quick start

From the checkout, build the [two-page field guide](examples/guide.mjs) and render a smaller [JSON drawing](examples/drawing.json).

```sh
npm ci
npm run demo
node dist/cli.js examples/drawing.json build/evening.pdf
```

Open `build/guide.pdf` and follow the footer links between the landscape and its elevation profile. The cover uses SVG paths and linear gradients. The captions use an embedded TrueType font.

## Draw from TypeScript

Run `npm pack` here and install the generated archive in your application.

```ts
import { readFile, writeFile } from "node:fs/promises"
import { PDFDocument, LETTER } from "pdf-typescript"

const pdf = new PDFDocument({ title: "Field notes", author: "River Studio" })
pdf.registerFont("Body", await readFile("body.ttf"))

const page = pdf.addPage(LETTER)
page.drawRect(36, 36, 540, 84, { fill: "#103e3a" })
page.drawText("Zürich · Αθήνα · Киев", 54, 87, {
  font: "Body",
  size: 22,
  color: "white",
})
page.drawPath("M36 145 Q130 100 250 145 T560 145", {
  lineWidth: 2,
  stroke: "coral",
})
page.drawText("Read the second page", 36, 190)
page.link(36, 170, 150, 26, { page: 1, y: 48 })
pdf.addPage().drawText("Second page", 36, 60)
await writeFile("notes.pdf", await pdf.save())
```

Choose a local TrueType or OpenType font containing the glyphs in your text. The included [Liberation Sans](examples/LiberationSans-Regular.ttf) covers the example. Fonts are registered by name and subset on save. Standard PDF fonts such as Helvetica and Times-Roman are available for Western text. Text uses an alphabetic baseline, so two runs with the same `y` share a line. Pass one line at a time with optional `characterSpacing` and `wordSpacing`.

## Page coordinates and drawing

The origin is the upper-left corner. Coordinates increase to the right and down. One point is 1/72 inch. `addPage()` defaults to A4. Use `LETTER`, `A4` or a `{ width, height }` object up to 14,400 points on each side. A landscape page has a larger width than height. You can revisit earlier pages and save a fresh snapshot after each edit.

| Operation                                                                           | Behavior                                                                                            |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `save()`, `restore()`                                                               | Scope transforms, clips and opacity on the page.                                                    |
| `translate(x, y)`, `scale(x, y?)`, `rotate(degrees)`, `transform(a, b, c, d, e, f)` | Concatenate a transform. Positive rotation is clockwise.                                            |
| `opacity(value)`                                                                    | Multiply the opacity of subsequent marks by a factor between 0 and 1.                               |
| `drawRect(x, y, width, height, paint?)`, `drawPath(path, paint?)`                   | Fill, stroke or combine both. A plain shape uses black fill.                                        |
| `clipRect(x, y, width, height)`, `clipPath(path, rule?)`                            | Intersect the active clip with geometry. Choose `nonzero` or `evenodd`.                             |
| `drawImage(bytes, x, y, width, height, options?)`                                   | Place a PNG or JPEG in the given rectangle with optional opacity. The image limit is 64 megapixels. |
| `link(x, y, width, height, target)`                                                 | Add an HTTP, HTTPS, mailto or tel link, or a destination `{ page, x?, y? }`.                        |

Link rectangles follow transforms and the bounds of rectangular clips. For a curved clip, pass an annotation rectangle inside its visible area. Destinations use a zero-based page index and absolute page coordinates. Forward links are resolved when saving.

Paths accept SVG path data, including relative coordinates and arcs, or arrays of absolute `M`, `L`, `Q`, `C` and `Z` tuples. Paint supports CSS color strings, opacity, line width, cap, join, miter limit, dash pattern, dash offset and fill rule.

```ts
page.save().translate(48, 220).clipRect(0, 0, 180, 96)
page.drawPath([["M", 0, 90], ["L", 65, 10], ["Q", 110, 90, 180, 40], ["L", 180, 96], ["Z"]], {
  fill: {
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 96,
    stops: [
      { offset: 0, color: "#92c4af" },
      { offset: 1, color: "#103e3a" },
    ],
  },
  stroke: "#103e3a",
  lineWidth: 2,
  lineJoin: "round",
})
page.restore()
```

## Skia pictures

Install the optional `skia-typescript` peer to replay recorded pictures directly. With sibling checkouts, run `npm run link:local` after building Skia.

```ts
import { Picture, rect } from "skia-typescript"

const picture = Picture.record(rect(0, 0, 120, 80), (canvas) => {
  canvas.drawCircle(60, 40, 30, { color: "tomato" })
})
page.drawPicture(picture, 40, 340, { fallback: "error" })
```

The picture's cull rectangle starts at the supplied position. Solid paths, clamped linear gradient fills, recorded glyph outlines, transforms and intersecting clips stay vector. Use `drawText` for searchable labels. Other shaders, filters, composited layers, special blend modes and inverse or difference clips use a PNG of the entire picture. The fallback defaults to one pixel per point with a 16-megapixel limit. Set `scale` to change resolution or `fallback: "error"` for strict vector playback.

## JSON CLI

Both `pdf-ts` and `pdf-typescript` take a JSON input and a PDF output. A dash selects stdin or stdout. Each command is an array containing the page method followed by its arguments. The CLI accepts the drawing operations above, with local fonts and images supplied by named flags.

```sh
node dist/cli.js - build/label.pdf --font Body=examples/LiberationSans-Regular.ttf <<'JSON'
{"pages":[{"width":200,"height":70,"commands":[["drawText","Zürich",20,44,{"font":"Body","size":24}]]}]}
JSON
```

Use `--image photo=lake.jpg` with `["drawImage", "photo", 24, 32, 160, 90]`. Both flags can be repeated. The optional top-level `metadata` object accepts `title`, `author`, `subject`, `creator` and `keywords`.

## Verification

- `npm test` builds the package, type-checks a strict consumer and checks PDFs with the independent pdf-lib reader. Skia tests run when the peer is installed.
- `npm run test:poppler` uses the Poppler utilities to verify rendered pixels, text extraction, font embedding and annotations.
- `npm run test:package` installs a fresh archive and runs a TypeScript consumer, both CLI names and the guide.

The drawing library uses [PDFKit](https://pdfkit.org/) for PDF encoding and is distributed under [Apache 2.0](LICENSE). The example font carries the [SIL Open Font License](examples/OFL.txt).
