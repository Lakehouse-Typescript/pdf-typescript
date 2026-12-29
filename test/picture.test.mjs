import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { inflateSync } from "node:zlib"
import { PDFDocument as Reader, PDFName } from "pdf-lib"
import { PDFDocument } from "pdf-typescript"

const require = createRequire(import.meta.url)
let skia
try {
  require.resolve("skia-typescript")
  skia = require("skia-typescript")
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error
}
const peer = { skip: skia ? false : "Install the optional skia-typescript peer to exercise picture playback" }
test("solid Skia paths and clips preserve vector geometry and matrix state", peer, async () => {
  const { Picture, Path, rect } = skia
  const scene = Picture.record(rect(20, 30, 160, 85), (canvas) => {
    canvas.clear("white")
    canvas.translate(20, 30)
    canvas.clipRect(rect(0, 0, 100, 76))
    const path = new Path().moveTo(0, 0).lineTo(100, 0).lineTo(0, 70).close()
    canvas.drawPath(path, { color: "#28785d", style: "strokeAndFill", strokeWidth: 3 })
    canvas.withSave(() => {
      canvas.translate(2, 4)
      canvas.drawCircle(15, 30, 8, { color: "coral" })
    })
    canvas.drawLine(0, 22, 52, 22, { color: "black", strokeWidth: 1, dash: { intervals: [2, 4], phase: 0 } })
  })
  const pdf = new PDFDocument()
  pdf.addPage().drawPicture(scene, 10, 12, { fallback: "error" })
  const p = (await Reader.load(await pdf.save())).getPage(0)
  const stream = inflateSync(p.node.lookup(PDFName.of("Contents")).contents).toString("latin1")
  assert.match(stream, /1 0 0 1 20 30 cm/)
  assert.match(stream, /W n/)
  assert.match(stream, /100 0 l/)
  assert.match(stream, /\[2 4\] 0 d/)
  assert.doesNotMatch(stream, /\/I\d+ Do/)
})
test("unsupported Skia effects use a single bounded image or the strict policy", peer, async () => {
  const { Picture, Shader, rect } = skia
  const scene = Picture.record(rect(0, 0, 60, 36), (canvas) => {
    canvas.drawColor("white")
    canvas.drawRect(rect(10, 5, 40, 15), {
      shader: Shader.radialGradient([30, 12], 10, ["green", "red"]),
    })
  })
  const pdf = new PDFDocument()
  const p = pdf.addPage()
  assert.throws(() => p.drawPicture(scene, 0, 0, { fallback: "error" }), /raster/)
  assert.throws(() => p.drawPicture(scene, 0, 0, { scale: 100 }), /16 megapixels/)
  p.drawPicture(scene, 0, 0, { scale: 2 })
  const page = (await Reader.load(await pdf.save())).getPage(0)
  const images = page.node.Resources().lookup(PDFName.of("XObject"))
  assert.equal(images.keys().length, 1)
  const dict = images.lookup(images.keys()[0]).dict
  assert.equal(dict.lookup(PDFName.of("Width")).asNumber(), 120)
  assert.equal(dict.lookup(PDFName.of("Height")).asNumber(), 72)
})

test("transformed clamped linear fills stay vector", peer, async () => {
  const { Picture, Shader, Matrix, rect } = skia
  const scene = Picture.record(rect(0, 0, 100, 50), (canvas) => {
    const ramp = Shader.linearGradient([0, 0], [1, 1], ["red", "blue"], {
      localMatrix: Matrix.scale(100, 50),
    })
    const axis = ramp.linearGradientInfo
    assert.deepEqual([axis.x1, axis.y1, axis.x2, axis.y2], [0, 0, 40, 80])
    canvas.drawRect(rect(0, 0, 100, 50), { shader: ramp, alpha: 128 })
  })
  const pdf = new PDFDocument()
  pdf.addPage().drawPicture(scene, 10, 20, { fallback: "error" })
  const page = (await Reader.load(await pdf.save())).getPage(0)
  const resources = page.node.Resources()
  assert.equal(resources.lookup(PDFName.of("Pattern")).keys().length, 1)
  assert.equal(resources.lookup(PDFName.of("XObject"))?.keys().length ?? 0, 0)
})

test("gradient chart lines retain stroke alpha, clipping, dashes and placement in strict vector mode", peer, async () => {
  const { Picture, Shader, rect } = skia
  const scene = Picture.record(rect(10, 20, 100, 40), (canvas) => {
    canvas.translate(10, 20)
    canvas.clipRect(rect(2, 0, 96, 40))
    canvas.drawLine(0, 20, 100, 20, {
      shader: Shader.linearGradient([0, 0], [100, 0], ["red", "blue"]),
      alpha: 128,
      strokeWidth: 6,
      strokeCap: "round",
      dash: { intervals: [10, 5], phase: 2 },
    })
  })
  const pdf = new PDFDocument()
  pdf.addPage({ width: 180, height: 90 }).opacity(0.5).scale(1.5).drawPicture(scene, 4, 6, { fallback: "error" })
  const page = (await Reader.load(await pdf.save())).getPage(0)
  const stream = inflateSync(page.node.lookup(PDFName.of("Contents")).contents).toString("latin1")
  assert.match(stream, /\/Pattern CS\n\/\w+ SCN/)
  assert.match(stream, /\[10 5\] 2 d/)
  assert.match(stream, /100 20 l\nS\n/)
  const resources = page.node.Resources()
  const patterns = resources.lookup(PDFName.of("Pattern"))
  const matrix = patterns.lookup(patterns.keys()[0]).lookup(PDFName.of("Matrix"))
  assert.deepEqual(matrix.asArray().map((v) => v.asNumber()), [1.5, 0, 0, -1.5, 6, 81])
  const states = resources.lookup(PDFName.of("ExtGState"))
  const alpha = states.lookup(states.keys()[0]).lookup(PDFName.of("CA")).asNumber()
  assert.ok(Math.abs(alpha - 64 / 255) < 1e-6)
  assert.equal(resources.lookup(PDFName.of("XObject"))?.keys().length ?? 0, 0)
})
