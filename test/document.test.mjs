import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import { execFileSync, spawnSync } from "node:child_process"
import { inflateSync } from "node:zlib"
import { encode } from "fast-png"
import { PDFDocument as Reader, PDFName } from "pdf-lib"
import { PDFDocument, A4, LETTER } from "pdf-typescript"

const name = PDFName.of
const font = readFileSync("examples/LiberationSans-Regular.ttf")
const image = () => encode({ width: 1, height: 1, channels: 4, data: new Uint8Array([24, 65, 149, 160]) })
function operators(page) {
  return inflateSync(page.node.lookup(name("Contents")).contents).toString("latin1")
}

test("pages are independent and repeated saves snapshot each drawing", async () => {
  const doc = new PDFDocument({ title: "Lakes", author: "Field Atlas", subject: "A study in green" })
  const p = doc.addPage(LETTER)
  p.drawText("One", 30, 30)
  const first = doc.save()
  doc.addPage().drawRect(0, 0, 40, 40, { fill: "red" })
  p.drawRect(10, 20, 45, 90, { fill: "navy" })
  const [a, b] = await Promise.all([first, doc.save()].map(async (bytes) => Reader.load(await bytes)))
  assert.equal(a.getPageCount(), 1)
  assert.equal(b.getTitle(), "Lakes")
  assert.equal(b.getAuthor(), "Field Atlas")
  assert.equal(b.getSubject(), "A study in green")
  assert.deepEqual(b.getPage(0).getSize(), LETTER)
  assert.ok(Math.abs(b.getPage(1).getSize().width - A4.width) < 0.001)
  assert.doesNotMatch(operators(a.getPage(0)), /10 20 45 90 re/)
  assert.match(operators(b.getPage(0)), /10 20 45 90 re/)
  assert.deepEqual(doc.pages, [p, doc.pages[1]])
})

test("SVG curves, command arrays, alpha, even-odd clipping and gradient fills remain vector", async () => {
  const doc = new PDFDocument()
  const p = doc.addPage()
  const path = [["M", 0, 0], ["Q", 30, 60, 60, 0], ["L", 30, 30], ["Z"]]
  const fill = {
    x1: 0,
    y1: 0,
    x2: 60,
    y2: 0,
    stops: [
      { offset: 0, color: "#f00" },
      { offset: 1, color: "rgba(20,20,200,.7)" },
    ],
  }
  p.save()
    .translate(5, 8)
    .clipPath("M0 0h100v100H0z M4 4h12v12H4z", "evenodd")
    .drawPath(path, {
      fill,
      stroke: "red",
      lineJoin: "round",
      lineCap: "round",
      fillRule: "evenodd",
      dash: [0, 2],
      opacity: 0.6,
    })
    .drawPath("M1 2a10 10 0 0 0 20 5s10 5 15 5", { stroke: "blue" })
    .restore()
  path[1][1] = 0
  fill.stops.length = 0
  const result = await Reader.load(await doc.save())
  const page = result.getPage(0)
  const content = operators(page)
  assert.match(content, /W\* n/)
  assert.match(content, /20 40 40 40 60 0 c/)
  assert.match(content, /B\*/)
  assert.match(content, /1 0 0 1 5 8 cm/)
  assert.ok(page.node.Resources().lookup(name("Pattern")).keys().length)
  assert.doesNotMatch(content, /\/I\d+ Do/)
})

test("matching gradients share a pattern across fills and strokes and snapshot their stops", async () => {
  const doc = new PDFDocument()
  const page = doc.addPage()
  const ramp = {
    x1: 0, y1: 0, x2: 100, y2: 0,
    stops: [
      { offset: 0, color: "red" },
      { offset: 1, color: "blue" },
    ],
  }
  page.drawRect(10, 20, 90, 30, { fill: ramp, stroke: ramp, lineWidth: 6 })
  page.drawPath("M0 60H100", { stroke: structuredClone(ramp), lineWidth: 4, opacity: 0.5 })
  ramp.stops.length = 0
  assert.throws(() => page.drawPath("M0 80H100", { stroke: ramp }), /stops/)
  const rendered = (await Reader.load(await doc.save())).getPage(0)
  const content = operators(rendered)
  const patterns = rendered.node.Resources().lookup(name("Pattern"))
  assert.equal(patterns.keys().length, 1)
  const [pattern] = patterns.keys()
  assert.deepEqual(content.match(/^\/\w+ (?:scn|SCN)$/gm), [
    pattern + " scn",
    pattern + " SCN",
    pattern + " SCN",
  ])
  assert.match(content, /90 30 re\nB\n/)
  assert.match(content, /100 60 l\nS\n/)
})

test("gradient reuse respects transforms, stop edits, pages and repeated saves", async () => {
  const doc = new PDFDocument()
  const size = { width: 200, height: 100 }
  const ramp = {
    x1: 0,
    y1: 0,
    x2: 80,
    y2: 0,
    stops: [
      { offset: 0, color: "red" },
      { offset: 1, color: "blue" },
    ],
  }
  const page = doc.addPage(size)
  page.drawRect(0, 0, 80, 10, { fill: ramp })
  page.save().translate(90, 0).drawRect(0, 0, 80, 10, { fill: ramp }).restore()
  ramp.stops[0].color = "#ff0000"
  page.drawRect(0, 20, 80, 10, { fill: ramp })
  doc.addPage(size).drawRect(0, 0, 80, 10, { fill: ramp })
  const first = doc.save()
  ramp.stops[0].color = "rgba(255,0,0,0.5)"
  page.drawRect(0, 40, 80, 10, { fill: ramp })
  page.drawRect(0, 60, 80, 10, { fill: ramp })

  const original = await Reader.load(await first)
  assert.equal(original.getPage(0).node.Resources().lookup(name("Pattern")).keys().length, 2)
  const [front, back] = (await Reader.load(await doc.save())).getPages()
  assert.equal(back.node.Resources().lookup(name("Pattern")).keys().length, 1)
  const patterns = front.node.Resources().lookup(name("Pattern"))
  // Count patterns used by fills, excluding the extra pattern for the transparency mask.
  const fills = Array.from(operators(front).matchAll(/^\/(\w+) scn$/gm), ([, id]) => name(id))
  assert.equal(fills.length, 5)
  assert.equal(new Set(fills).size, 3)
  assert.equal(fills[0], fills[2])
  assert.equal(fills[3], fills[4])
  assert.ok(patterns.has(fills[3]))
  const matrix = (key) =>
    patterns.lookup(key).lookup(name("Matrix")).asArray().map((n) => n.asNumber())
  assert.deepEqual(matrix(fills[0]), [1, 0, 0, -1, 0, 100])
  assert.deepEqual(matrix(fills[1]), [1, 0, 0, -1, 90, 100])
})

test("links honor transformed rectangular clips, restoration and forward destinations", async () => {
  const doc = new PDFDocument()
  const p = doc.addPage({ width: 220, height: 160 })
  p.save()
    .translate(10, 20)
    .scale(2)
    .clipRect(5, 5, 15, 20)
    .link(0, 0, 40, 40, "https://example.org/a b")
    .link(100, 100, 10, 20, "mailto:hidden@example.org")
    .restore()
    .link(4, 8, 40, 12, { page: 1, x: 18, y: 40 })
  doc.addPage({ width: 200, height: 300 })
  const pdf = await Reader.load(await doc.save())
  const annots = pdf.getPage(0).node.Annots()
  assert.equal(annots.size(), 2)
  const external = annots.lookup(0)
  assert.deepEqual(
    external
      .lookup(name("Rect"))
      .asArray()
      .map((n) => n.asNumber()),
    [20, 90, 50, 130],
  )
  assert.equal(external.lookup(name("A")).lookup(name("URI")).decodeText(), "https://example.org/a%20b")
  const action = annots.lookup(1).lookup(name("A"))
  assert.equal(action.lookup(name("S")).toString(), "/GoTo")
  const dests = pdf.catalog.lookup(name("Names")).lookup(name("Dests")).lookup(name("Names"))
  assert.equal(action.lookup(name("D")).decodeText(), dests.lookup(0).decodeText())
  const point = dests.lookup(1)
  assert.equal(point.get(0).toString(), pdf.getPage(1).ref.toString())
  assert.equal(point.lookup(2).asNumber(), 18)
  assert.equal(point.lookup(3).asNumber(), 260)
})

test("link rectangles use the drawing transform at the time of each link across saves", async () => {
  const doc = new PDFDocument()
  const page = doc.addPage({ width: 300, height: 200 })
  page
    .link(1, 2, 10, 12, "https://example.org/")
    .translate(20, 10)
    .link(5, 10, 30, 20, { page: 0 })
    .scale(2)
    .link(5, 10, 30, 20, "https://example.org/map")
  const first = await doc.save()
  page.translate(80, 20).save().rotate(90).clipRect(0, 0, 12, 6).link(0, 0, 20, 20, { page: 0 })
  const rectangles = async (bytes) => {
    const links = (await Reader.load(bytes)).getPage(0).node.Annots()
    return Array.from({ length: links.size() }, (_, i) =>
      links
        .lookup(i)
        .lookup(name("Rect"))
        .asArray()
        .map((n) => n.asNumber()),
    )
  }
  const expected = [
    [1, 186, 11, 198],
    [25, 160, 55, 180],
    [30, 130, 90, 170],
  ]
  assert.deepEqual(await rectangles(first), expected)
  assert.deepEqual(await rectangles(await doc.save()), [...expected, [168, 126, 180, 150]])
})

test("registered fonts and repeated bitmap assets survive input mutation and share PDF resources", async () => {
  const doc = new PDFDocument()
  const bytes = Buffer.from(font)
  doc.registerFont("Atlas", bytes)
  bytes.fill(0)
  const png = image()
  const jpg = readFileSync("test/green.jpg")
  const p = doc
    .addPage()
    .drawText("Zürich Αθήνα Киев", 30, 50, { font: "Atlas", size: 22, color: "hsl(90 25% 25%)" })
  p.drawImage(png, 30, 90, 20, 20).drawImage(png.slice(), 60, 90, 20, 20).drawImage(jpg, 90, 90, 20, 20)
  png.fill(0)
  const page = (await Reader.load(await doc.save())).getPage(0)
  const res = page.node.Resources()
  const fonts = res.lookup(name("Font"))
  assert.ok(fonts.lookup(fonts.keys()[0]).has(name("ToUnicode")))
  assert.equal(res.lookup(name("XObject")).keys().length, 2)
  assert.equal(operators(page).match(/\/I\d+ Do/g).length, 3)
})

test("invalid geometry, paths, states, fonts and destinations fail explicitly", async () => {
  const doc = new PDFDocument()
  await assert.rejects(doc.save(), /page/)
  assert.throws(() => doc.addPage({ width: 0, height: 100 }), /positive/)
  assert.throws(() => doc.addPage({ width: 100, height: 14401 }), /14,400/)
  const p = doc.addPage()
  assert.throws(() => p.restore(), /saved/)
  assert.throws(() => p.opacity(1.1), /opacity/)
  assert.throws(() => p.drawPath("M0 0Lbad"), /path/)
  assert.throws(
    () =>
      p.drawPath([
        ["M", 0, 0],
        ["L", 1],
      ]),
    /command/,
  )
  assert.throws(() => p.drawRect(1, 2, 3, Infinity), /finite/)
  assert.throws(() => p.drawImage(new Uint8Array([1, 2]), 0, 0, 1, 1))
  assert.throws(() => p.link(1, 2, 3, 4, "javascript:void(0)"), /link/)
  p.drawText("Hi", 0, 0, { font: "unregistered" })
  await assert.rejects(doc.save(), /Unregistered font/)
  p.link(1, 2, 3, 4, { page: 1 })
  await assert.rejects(doc.save(), /destination/)
})

test("JSON CLI handles files, stdin, registered assets and errors with clean stdout", async () => {
  const run = (args, input) => execFileSync(process.execPath, ["dist/cli.js", ...args], { input })
  const source = JSON.stringify({
    pages: [
      {
        width: 300,
        height: 100,
        commands: [
          ["drawText", "Hello", 15, 38, { font: "Custom" }],
          ["drawImage", "dot", 14, 52, 10, 10],
        ],
      },
    ],
  })
  const pdf = await Reader.load(
    run(
      ["-", "-", "--font", "Custom=examples/LiberationSans-Regular.ttf", "--image", "dot=test/green.jpg"],
      source,
    ),
  )
  assert.equal(pdf.getPage(0).getWidth(), 300)
  assert.equal((await Reader.load(run(["examples/drawing.json", "-"]))).getPage(0).getHeight(), 260)
  const error = spawnSync(process.execPath, ["dist/cli.js", "-", "-"], {
    input: source.replace("drawText", "constructor"),
  })
  assert.equal(error.status, 1)
  assert.equal(error.stdout.length, 0)
  assert.match(error.stderr.toString(), /Page 1 .*Command 1 .*Unknown/)
})
