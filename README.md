# PDF TypeScript - Draw searchable text and vector graphics in PDFs

Draw searchable text, vector shapes, images and links on PDF pages in Node.js. Drawing calls record each change immediately. When you’re ready, `await pdf.save()` returns the PDF as a `Uint8Array`.

Node.js 22.22.2+ · [Quick start](#quick-start) · [Install from source](#install-from-source) · [CLI](#json-cli) · [Features](https://github.com/Lakehouse-Typescript/pdf-typescript/blob/main/FEATURES.md) · [Ecosystem](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs) · [Apache 2.0](LICENSE)

[![First page of the Lake Silvaplana field guide](examples/guide.png)](examples/guide.mjs)

<a id="try-the-examples"></a>

## Quick start

From the repository root, make a [two-page field guide](examples/guide.mjs) and a second PDF from a [JSON drawing](examples/drawing.json).

```sh
npm ci
npm run demo
node dist/cli.js examples/drawing.json build/evening.pdf
```

- In `build/guide.pdf`, use the footer links to move between the lake and its elevation profile. The cover combines SVG paths and linear gradients. The captions use an embedded TrueType font.
- Open `build/evening.pdf` to see the drawing from the JSON file.

## Draw from TypeScript

Copy [Liberation Sans](examples/LiberationSans-Regular.ttf) to `body.ttf` in the repository root. Save the code below as `notes.mjs` alongside it. Run `node notes.mjs`, open `notes.pdf` and click **Read the second page**.

To use the library in another project, run `npm pack` here and install the generated archive in your app.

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

## Fonts and text

Register a TrueType or OpenType font by name. Choose one that covers the characters in your text. When you save, the library embeds just the glyphs you use. For Western text, you can also use built-in PDF fonts such as Helvetica and Times-Roman.

Two text runs with the same `y` share an alphabetic baseline. Draw one line at a time and adjust `characterSpacing` or `wordSpacing` as needed.

## Page coordinates and drawing

The origin is the top-left corner. `x` increases to the right and `y` increases downward. Each point is 1/72 inch.

`addPage()` defaults to A4. Pass `LETTER`, `A4` or a custom `{ width, height }` with sides up to 14,400 points. For landscape, make the page wider than it is tall.

You can return to an earlier page and save another copy after editing. Try the snippets below just before the `writeFile` call in the example above.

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

Install the optional `skia-typescript` peer to replay recorded pictures directly. Both `npm ci` and `npm install` link a built Skia checkout in `../skia-typescript` automatically. If you build Skia later or use `--ignore-scripts`, run `npm run link:local` here.

```ts
import { Picture, rect } from "skia-typescript"

const picture = Picture.record(rect(0, 0, 120, 80), (canvas) => {
  canvas.drawCircle(60, 40, 30, { color: "tomato" })
})
page.drawPicture(picture, 40, 340, { fallback: "error" })
```

The picture’s cull rectangle starts at the supplied position. Solid paths, clamped linear gradient fills, recorded glyph outlines, transforms and intersecting clips stay vector. Use `drawText` for searchable labels.

By default, the library renders the entire picture as a PNG for other shaders, filters, composited layers, special blend modes and inverse or difference clips. The default resolution is one pixel per point, with a 16-megapixel limit. Set `scale` to adjust the resolution or `fallback: "error"` for strict vector playback.

## JSON CLI

Use `node dist/cli.js --help` to check the font and image options and `node dist/cli.js --version` to identify the build. For SVG artwork, the [vector export example](https://github.com/Lakehouse-Typescript/svg-typescript#command-line) keeps the drawing scalable on the page.

`pdf-ts` and `pdf-typescript` both read JSON and write PDF. Use `-` for stdin or stdout. Each command is an array with the page method first, followed by its arguments. Use the drawing methods above and supply local fonts and images by name.

```sh
node dist/cli.js - build/label.pdf --font Body=examples/LiberationSans-Regular.ttf <<'JSON'
{"pages":[{"width":200,"height":70,"commands":[["drawText","Zürich",20,44,{"font":"Body","size":24}]]}]}
JSON
```

Use `--image photo=lake.jpg` with `["drawImage", "photo", 24, 32, 160, 90]`. Both flags can be repeated. The optional top-level `metadata` object accepts `title`, `author`, `subject`, `creator` and `keywords`.

## Install from source

### Run the local CLI

After `npm install` and `npm run build` in the repository root, use these commands to see the options and version for `pdf-ts`.

```sh
npm run --silent cli -- --help
npm run --silent cli -- --version
```

### Test the npm archive

Pack the checkout and install the archive in a temporary project. The final command prints the version of `pdf-ts` from that project.

```sh
npm install
app=$(mktemp -d)
npm pack --silent --pack-destination "$app"
npm --prefix "$app" install "$app"/*.tgz
"$app/node_modules/.bin/pdf-ts" --version
```

## Verification

- `npm test` builds the package, type-checks a strict consumer and checks PDFs with the independent pdf-lib reader. Skia tests run when the peer is installed.
- `npm run test:poppler` uses the Poppler utilities to verify rendered pixels, text extraction, font embedding and annotations.
- `npm run test:package` installs a fresh archive and runs a TypeScript consumer, both CLI names and the guide.

The drawing library uses [PDFKit](https://pdfkit.org/) for PDF encoding and is distributed under [Apache 2.0](LICENSE). The example font carries the [SIL Open Font License](examples/OFL.txt).
