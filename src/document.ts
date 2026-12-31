import PDFKit from "pdfkit"
import { imageSize } from "image-size"
import {
  bounds,
  commands,
  concat,
  finite,
  intersect,
  opacity,
  positive,
  trace,
  type Bounds,
  type Matrix,
} from "./geometry.js"
import { brush, ink, rule, type GradientCache } from "./paint.js"
import { drawPicture } from "./picture.js"
import {
  A4,
  type Destination,
  type DocumentOptions,
  type FillRule,
  type ImageOptions,
  type LinkTarget,
  type PageSize,
  type Paint,
  type Path,
  type PictureOptions,
  type SkiaPicture,
  type TextOptions,
} from "./types.js"

interface PageResources {
  fonts: Map<string, string>
  gradients: GradientCache
}
type Drawing = (doc: PDFKit.PDFDocument, resources: PageResources) => void
interface State {
  matrix: Matrix
  clip: Bounds
  alpha: number
}
interface Link {
  area: Bounds
  target: string | Required<Destination>
}
interface Plan {
  drawings: Drawing[]
  links: Link[]
  stack: State[]
}
const pages = new WeakMap<PDFPage, Plan>()
const images = new WeakMap<Uint8Array, { bytes: Buffer; source: string }>()
// PDFKit shares its image objects across pages when given a data URI.
function imageSource(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected PNG or JPEG bytes")
  const cached = images.get(bytes)
  if (cached?.bytes.equals(bytes)) return cached.source
  const info = imageSize(bytes)
  if (info.type !== "png" && info.type !== "jpg") throw new TypeError("Expected a PNG or JPEG image")
  if (!info.width || !info.height || info.width * info.height > 64 * 1024 * 1024)
    throw new RangeError("Expected image dimensions up to 64 megapixels")
  const copy = Buffer.from(bytes)
  const source = "data:image/" + (info.type === "jpg" ? "jpeg" : "png") + ";base64," + copy.toString("base64")
  images.set(bytes, { bytes: copy, source })
  return source
}
const standard = new Set([
  "Helvetica",
  "Helvetica-Bold",
  "Helvetica-Oblique",
  "Helvetica-BoldOblique",
  "Times-Roman",
  "Times-Bold",
  "Times-Italic",
  "Times-BoldItalic",
  "Courier",
  "Courier-Bold",
  "Courier-Oblique",
  "Courier-BoldOblique",
  "Symbol",
  "ZapfDingbats",
])

function target(value: LinkTarget): Link["target"] {
  if (typeof value === "string") {
    const url = new URL(value)
    if (!["http:", "https:", "mailto:", "tel:"].includes(url.protocol))
      throw new TypeError("Expected an HTTP, HTTPS, mailto or tel link")
    return url.href
  }
  const { page, x = 0, y = 0 } = value
  if (!Number.isSafeInteger(page) || page < 0) throw new RangeError("Expected a zero-based destination page")
  finite(x, y)
  return { page, x, y }
}
function destination({ page, x, y }: Required<Destination>) {
  return `page-${page}-x${x}-y${y}`
}

/** Positions and sizes use points, with the origin at the top left. */
export class PDFPage {
  readonly width: number
  readonly height: number
  #state: State
  readonly #plan: Plan = { drawings: [], links: [], stack: [] }
  constructor({ width, height }: PageSize = A4) {
    positive(width, height)
    if (width > 14400 || height > 14400)
      throw new RangeError("PDF page dimensions must be at most 14,400 points")
    this.width = width
    this.height = height
    this.#state = { matrix: [1, 0, 0, 1, 0, 0], clip: [0, 0, width, height], alpha: 1 }
    pages.set(this, this.#plan)
  }
  save() {
    this.#plan.stack.push({ ...this.#state })
    this.#plan.drawings.push((doc) => doc.save())
    return this
  }
  restore() {
    const state = this.#plan.stack.pop()
    if (!state) throw new RangeError("No saved graphics state")
    this.#state = state
    this.#plan.drawings.push((doc) => doc.restore())
    return this
  }
  opacity(value: number) {
    this.#state.alpha *= opacity(value)
    return this
  }
  translate(x: number, y: number) {
    return this.transform(1, 0, 0, 1, x, y)
  }
  scale(x: number, y = x) {
    return this.transform(x, 0, 0, y, 0, 0)
  }
  rotate(degrees: number) {
    finite(degrees)
    const rad = (degrees * Math.PI) / 180,
      s = Math.sin(rad),
      c = Math.cos(rad)
    return this.transform(c, s, -s, c, 0, 0)
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) {
    const matrix: Matrix = [a, b, c, d, e, f]
    finite(...matrix)
    this.#state.matrix = concat(this.#state.matrix, matrix)
    this.#plan.drawings.push((doc) => doc.transform(...matrix))
    return this
  }
  clipRect(x: number, y: number, width: number, height: number) {
    finite(x, y, width, height)
    this.#state.clip = intersect(this.#state.clip, bounds(this.#state.matrix, x, y, width, height))
    this.#plan.drawings.push((doc) => doc.rect(x, y, width, height).clip())
    return this
  }
  clipPath(path: Path, fillRule: FillRule = "nonzero") {
    const segments = commands(path)
    rule(fillRule)
    this.#plan.drawings.push((doc) => {
      trace(doc, segments)
      doc.clip(fillRule)
    })
    return this
  }
  drawRect(x: number, y: number, width: number, height: number, paint: Paint = {}) {
    finite(x, y, width, height)
    const apply = brush(paint, this.#state.alpha, this.#state.matrix)
    this.#plan.drawings.push((doc, { gradients }) => apply(doc, gradients, () => doc.rect(x, y, width, height)))
    return this
  }
  drawPath(path: Path, paint: Paint = {}) {
    const segments = commands(path)
    const apply = brush(paint, this.#state.alpha, this.#state.matrix)
    this.#plan.drawings.push((doc, { gradients }) => apply(doc, gradients, () => trace(doc, segments)))
    return this
  }
  /** Draw a single line with its alphabetic baseline at y. */
  drawText(text: string, x: number, y: number, options: TextOptions = {}) {
    if (typeof text !== "string") throw new TypeError("Expected a text string")
    const { font = "Helvetica", size = 12, color = "black", characterSpacing = 0, wordSpacing = 0 } = options
    finite(x, y, characterSpacing, wordSpacing)
    positive(size)
    const { hex, alpha } = ink(color)
    const coverage = this.#state.alpha * alpha * opacity(options.opacity ?? 1)
    this.#plan.drawings.push((doc, { fonts }) => {
      const alias = fonts.get(font) ?? (standard.has(font) ? font : undefined)
      if (!alias) throw new Error("Unregistered font: " + font)
      doc
        .save()
        .font(alias)
        .fontSize(size)
        .fillColor(hex, coverage)
        .text(text, x, y, { lineBreak: false, baseline: "alphabetic", characterSpacing, wordSpacing })
        .restore()
    })
    return this
  }
  drawImage(
    bytes: Uint8Array,
    x: number,
    y: number,
    width: number,
    height: number,
    options: ImageOptions = {},
  ) {
    finite(x, y)
    positive(width, height)
    const source = imageSource(bytes)
    const coverage = this.#state.alpha * opacity(options.opacity ?? 1)
    this.#plan.drawings.push((doc) =>
      doc.save().opacity(coverage).image(source, x, y, { width, height }).restore(),
    )
    return this
  }
  drawPicture(picture: SkiaPicture, x = 0, y = 0, options: PictureOptions = {}) {
    finite(x, y)
    drawPicture(this, picture, x, y, options)
    return this
  }
  link(x: number, y: number, width: number, height: number, to: LinkTarget) {
    finite(x, y)
    positive(width, height)
    const [l, t, r, b] = intersect(this.#state.clip, bounds(this.#state.matrix, x, y, width, height))
    const dest = target(to)
    if (r > l && b > t) this.#plan.links.push({ area: [l, t, r - l, b - t], target: dest })
    return this
  }
}

export class PDFDocument {
  readonly #options: DocumentOptions
  readonly #pages: PDFPage[] = []
  readonly #fonts = new Map<string, Buffer>()
  constructor(options: DocumentOptions = {}) {
    for (const [key, value] of Object.entries(options)) {
      if (value !== undefined && typeof value !== "string")
        throw new TypeError("Expected text for document metadata " + key)
    }
    this.#options = { ...options }
  }
  get pages(): readonly PDFPage[] {
    return this.#pages.slice()
  }
  addPage(size: PageSize = A4) {
    const page = new PDFPage(size)
    this.#pages.push(page)
    return page
  }
  registerFont(name: string, bytes: Uint8Array) {
    if (typeof name !== "string" || !name.trim() || this.#fonts.has(name))
      throw new Error("Expected a new font name")
    if (!(bytes instanceof Uint8Array) || bytes.length < 12) throw new TypeError("Expected font bytes")
    this.#fonts.set(name, Buffer.from(bytes))
    return this
  }
  /** Save a snapshot. Each call creates an independent PDF stream. */
  async save(): Promise<Uint8Array> {
    if (!this.#pages.length) throw new Error("Add a page before saving")
    const destinations = this.#pages.map(() => new Map<string, Required<Destination>>())
    for (const page of this.#pages)
      for (const { target } of pages.get(page)!.links) {
        if (typeof target !== "string") {
          const index = destinations[target.page]
          if (!index) throw new RangeError("Unknown destination page " + target.page)
          index.set(destination(target), target)
        }
      }
    const { title, author, subject, creator = "pdf-typescript", keywords } = this.#options
    const info: PDFKit.DocumentInfo = { Creator: creator }
    if (title !== undefined) info.Title = title
    if (author !== undefined) info.Author = author
    if (subject !== undefined) info.Subject = subject
    if (keywords !== undefined) info.Keywords = keywords
    const doc = new PDFKit({ autoFirstPage: false, margin: 0, info, pdfVersion: "1.7" })
    return new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Buffer[] = []
      doc.on("data", (chunk: Buffer) => chunks.push(chunk))
      doc.once("end", () => resolve(Buffer.concat(chunks)))
      doc.once("error", reject)
      try {
        const fonts = new Map<string, string>()
        for (const [name, bytes] of this.#fonts) {
          const alias = "CustomFont" + fonts.size
          fonts.set(name, alias)
          doc.registerFont(alias, bytes)
        }
        for (const [index, page] of this.#pages.entries()) {
          doc.addPage({ size: [page.width, page.height], margin: 0 })
          for (const [name, { x, y }] of destinations[index]) doc.addNamedDestination(name, "XYZ", x, y, null)
          const { drawings, links, stack } = pages.get(page)!
          // Link rectangles are already in page coordinates. Emit them before drawing transforms.
          for (const { area, target } of links) {
            if (typeof target === "string") doc.link(...area, target)
            else doc.goTo(...area, destination(target))
          }
          const resources: PageResources = { fonts, gradients: new Map() }
          for (const draw of drawings) draw(doc, resources)
          for (let n = 0; n < stack.length; n++) doc.restore()
        }
        doc.end()
      } catch (error) {
        doc.destroy()
        reject(error)
      }
    })
  }
}
