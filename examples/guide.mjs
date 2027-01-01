// Run `npm run demo` from the repository root.

import { readFile, mkdir, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { PDFDocument } from "pdf-typescript"

const output = process.argv[2] ?? "build/guide.pdf"
const pdf = new PDFDocument({
  title: "Lake Silvaplana",
  author: "Field Atlas",
  subject: "A two-page study of light and elevation",
})
pdf.registerFont("Atlas", await readFile(new URL("./LiberationSans-Regular.ttf", import.meta.url)))
const paper = "#f5f1e5",
  pine = "#103e3a",
  poppy = "#c64728",
  sage = "#acc7b8"
const size = { width: 540, height: 720 }
function label(page, text, x, y, color = pine) {
  page.drawText(text, x, y, { font: "Helvetica-Bold", size: 9, color, characterSpacing: 1.4 })
}
function line(page, x, y, w, color = pine) {
  page.drawRect(x, y, w, 0.65, { fill: color })
}
function dot(page, x, y, r, fill) {
  page.drawPath(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`, { fill })
}
function frame(page, n) {
  page.drawRect(0, 0, 540, 720, { fill: paper })
  page.drawPath("M36 44L47 25L58 44H51L47 37L43 44Z", { fill: poppy })
  label(page, "FIELD ATLAS", 70, 41)
  label(page, "ENGADIN    /    0" + n + "    OF    02", 346, 41)
  line(page, 36, 59, 468)
  line(page, 36, 656, 468)
  label(page, "LANDSCAPE STUDIES     /     SWITZERLAND", 36, 681)
  const next = n === 1
  label(page, next ? "SEE PROFILE   >" : "<   BACK TO LAKE", 404, 681, poppy)
  page.link(398, 662, 106, 28, { page: next ? 1 : 0 })
}

const front = pdf.addPage(size)
frame(front, 1)
front.drawText("Lake Silvaplana", 34, 135, { font: "Times-Roman", size: 68, color: pine })
front.drawText("A study in layers of light, water and stone.", 38, 164, {
  font: "Atlas",
  size: 15,
  color: pine,
})
front.save().translate(36, 192).clipRect(0, 0, 468, 314)
front.drawRect(0, 0, 468, 314, {
  fill: {
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 214,
    stops: [
      { offset: 0, color: "#a7d4cd" },
      { offset: 1, color: "#f1dec0" },
    ],
  },
})
dot(front, 346, 76, 42, "#f47f48")
front.drawPath(
  "M-6 148L43 119 63 126 107 80 150 128 195 107 211 113 250 81 265 95 281 86 341 144 400 89 472 128V210H-6Z",
  { fill: "#78afa8" },
)
front.drawPath(
  "M-8 178L51 143 76 147 127 96 148 104 195 52 228 95 241 92 275 128 293 124 339 161 404 128 476 157V214H-8Z",
  { fill: "#448981" },
)
front.drawPath("M147 104L195 52 228 95 211 86 204 90 190 75 176 96 174 86 162 101Z", { fill: "#f7f6df" })
front.drawPath("M-10 128L45 170 72 162 116 189 205 199 318 179 339 167 378 157 400 163 472 124V228H-10Z", {
  fill: "#1d6057",
})
front.drawRect(0, 202, 468, 118, {
  fill: {
    x1: 0,
    y1: 202,
    x2: 0,
    y2: 315,
    stops: [
      { offset: 0, color: "#97c3b6" },
      { offset: 1, color: "#3a847b" },
    ],
  },
})
for (let i = 0; i < 24; i++) {
  const length = 12 + ((i * 47) % 114)
  front.drawRect((i * 127) % 428, 209 + ((i * 19) % 92), length, i % 3 === 0 ? 1.4 : 0.6, {
    fill: i % 4 === 0 ? "#ffe4a1" : paper,
    opacity: 0.54,
  })
}
front.drawPath("M-5 160L56 189 86 205 151 217 70 220 -5 216Z M476 172L424 191 402 213 310 229 476 226Z", {
  fill: pine,
})
front.drawPath("M0 298L89 279 152 295 208 290 290 308 366 294 410 300 468 278V320H0Z", { fill: pine })
front.restore()
label(front, "01    /    MORNING LIGHT", 36, 537, poppy)
front.drawText("The peaks catch the first sun. Across the lake, each ridge", 36, 573, {
  font: "Atlas",
  color: pine,
  size: 16,
})
front.drawText("takes on a cooler shade of green. A narrow band of gold", 36, 597, {
  font: "Atlas",
  color: pine,
  size: 16,
})
front.drawText("marks where the water meets the far shore.", 36, 621, {
  font: "Atlas",
  color: pine,
  size: 16,
})

const back = pdf.addPage(size)
frame(back, 2)
back.drawText("Ridge profile", 34, 135, { font: "Times-Roman", size: 68, color: pine })
back.drawText("A sketch of the climb from the shore to the upper ridge.", 38, 164, {
  font: "Atlas",
  size: 15,
  color: pine,
})
back.drawRect(36, 192, 468, 275, { fill: pine })
label(back, "02    /    ELEVATION STUDY", 56, 223, paper)
for (let i = 0; i < 4; i++) {
  const y = 265 + i * 48
  back.drawPath(
    [
      ["M", 57, y],
      ["L", 483, y],
    ],
    { stroke: sage, lineWidth: 0.6, dash: [2, 4] },
  )
}
const ridge = "M57 400 C100 396 123 349 157 362 S209 325 247 340 S320 256 353 265 Q378 268 399 297 T483 322"
back.drawPath(ridge + "V421H57Z", { fill: "#448981" })
back.drawPath(ridge, { stroke: "#ffe4a0", lineWidth: 2.5, lineJoin: "round" })
for (const [x, y] of [
  [57, 400],
  [157, 362],
  [247, 340],
  [353, 265],
  [483, 322],
]) {
  dot(back, x, y, 5.6, paper)
  dot(back, x, y, 3, poppy)
}
label(back, "SHORE", 56, 445, paper)
label(back, "RIDGE", 438, 445, paper)
label(back, "FIELD KEY", 36, 510, poppy)
for (const [i, word, meaning] of [
  [0, "Lai", "Lake"],
  [1, "Piz", "Peak"],
  [2, "Val", "Valley"],
]) {
  const x = 36 + i * 160
  line(back, x, 530, 148, sage)
  back.drawText(word, x, 571, { font: "Times-Roman", size: 36, color: pine })
  back.drawText(meaning, x, 593, { font: "Atlas", size: 13, color: pine })
}
back.drawText("Romansh place names", 36, 632, { font: "Atlas", size: 12, color: poppy })
line(back, 36, 636, 125, poppy)
back.link(36, 615, 130, 26, "https://www.dicziunari.ch/")
await mkdir(dirname(output), { recursive: true })
await writeFile(output, await pdf.save())
console.log(output)
