import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import assert from "node:assert/strict"
import { decode, encode } from "fast-png"
import { PDFDocument } from "pdf-typescript"

const dir = mkdtempSync(join(tmpdir(), "pdf-render-"))
const file = join(dir, "print.pdf")
const read = (program, ...args) => execFileSync(program, [...args, file], { encoding: "utf8" })
try {
  const pdf = new PDFDocument({ title: "Paint and text" })
  pdf.registerFont("Atlas", readFileSync("examples/LiberationSans-Regular.ttf"))
  const size = { width: 250, height: 170 }
  const p = pdf.addPage(size)
  p.drawText("Zürich Αθήνα Киев", 10, 22, { font: "Atlas", size: 15 })
  p.link(10, 5, 120, 22, "https://example.org/map")
  p.link(140, 5, 50, 22, { page: 1, x: 11, y: 36 })
  p.save()
    .translate(10, 35)
    .clipPath("M0 0h60v60H0Z M20 20h20v20H20Z", "evenodd")
    .drawRect(0, 0, 80, 80, { fill: "red" })
    .restore()
  p.drawRect(90, 35, 100, 60, {
    fill: {
      x1: 90,
      y1: 35,
      x2: 190,
      y2: 35,
      stops: [
        { offset: 0, color: "red" },
        { offset: 1, color: "blue" },
      ],
    },
  })
  p.save().opacity(0.5).drawRect(200, 35, 35, 60, { fill: "blue", opacity: 0.5 }).restore()
  p.drawImage(
    encode({ width: 1, height: 1, channels: 4, data: new Uint8Array([0, 0, 255, 255]) }),
    10,
    112,
    24,
    24,
  )
  p.drawImage(readFileSync("test/green.jpg"), 50, 112, 24, 24)
  p.drawPath(
    [
      ["M", 100, 140],
      ["Q", 130, 80, 160, 140],
    ],
    { stroke: "black", lineWidth: 4 },
  )
  pdf.addPage(size).drawText("Second page", 10, 30, { font: "Atlas", size: 16 })
    .save().translate(20, 65).scale(2).opacity(0.5)
    .drawPath("M0 0H100", {
      stroke: { x1: 0, y1: 0, x2: 100, y2: 0, stops: [
        { offset: 0, color: "red" }, { offset: 1, color: "blue" },
      ] },
      lineWidth: 6,
    }).restore()
  writeFileSync(file, await pdf.save())
  assert.match(read("pdfinfo"), /Pages:\s+2/)
  assert.match(read("pdfinfo", "-url"), /https:\/\/example.org\/map/)
  assert.match(read("pdfinfo", "-dests"), /2\s+\[ XYZ\s+11\s+134\s+null/)
  assert.match(read("pdffonts"), /LiberationSans.*yes\s+yes\s+yes/)
  const text = execFileSync("pdftotext", [file, "-"], { encoding: "utf8" })
  assert.match(text, /Zürich Αθήνα Киев/)
  assert.match(text, /Second page/)
  execFileSync("pdftoppm", ["-r", "72", "-png", file, join(dir, "page")])
  const { width, height, channels, data } = decode(readFileSync(join(dir, "page-1.png")))
  assert.deepEqual([width, height], [250, 170])
  const pixel = (x, y) => Array.from(data.slice((y * width + x) * channels, (y * width + x) * channels + 3))
  function near(x, y, expected, tolerance = 3) {
    const actual = pixel(x, y)
    assert.ok(
      actual.every((v, i) => Math.abs(v - expected[i]) <= tolerance),
      `at (${x}, ${y}) expected ${expected} but saw ${actual}`,
    )
  }
  near(15, 40, [255, 0, 0])
  near(40, 65, [255, 255, 255])
  near(75, 55, [255, 255, 255])
  near(140, 70, [128, 0, 128], 5)
  near(220, 70, [191, 191, 255])
  near(20, 122, [0, 0, 255])
  near(60, 122, [0, 255, 0])
  near(130, 110, [0, 0, 0])
  const other = decode(readFileSync(join(dir, "page-2.png")))
  assert.equal(other.height, 170)
  for (const [x, expected] of [[40, [242, 127, 140]], [120, [191, 127, 191]], [200, [140, 127, 242]]]) {
    const offset = (65 * other.width + x) * other.channels
    const actual = other.data.subarray(offset, offset + 3)
    assert.ok(actual.every((v, i) => Math.abs(v - expected[i]) <= 3), `gradient at ${x} was ${actual}`)
  }
  console.log(
    "Verified both pages with Poppler, including text, font subsetting, links, clipping, color, curves and images.",
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
