import { createRequire } from "node:module"
import type { PDFPage } from "./document.js"
import { finite, positive } from "./geometry.js"
import type { PictureOptions, SkiaPicture, Paint } from "./types.js"

interface Matrix {
  a: number
  b: number
  c: number
  d: number
  tx: number
  ty: number
}
interface Geometry {
  fillType: string
  copy(): Geometry
  transform(matrix: Matrix): Geometry
  toSVGString(): string
}
interface Brush {
  blendMode: string
  shader: {
    linearGradientInfo?: {
      x1: number
      y1: number
      x2: number
      y2: number
      stops: readonly { offset: number; color: number }[]
    }
  } | null
  colorFilter: unknown
  color: number
  style: string
  strokeWidth: number
  strokeCap: Paint["lineCap"]
  strokeJoin: Paint["lineJoin"]
  strokeMiter: number
  dash: { intervals: number[]; phase: number } | null
}
interface Skia {
  Matrix: { identity: Matrix }
  Surface: new (
    width: number,
    height: number,
  ) => {
    getCanvas(): { scale(sx: number, sy: number): void; translate(x: number, y: number): void }
    encodeToBytes(): Uint8Array
  }
}

class RasterRequired extends Error {}
function color(argb: number) {
  return "#" + (((argb << 8) | (argb >>> 24)) >>> 0).toString(16).padStart(8, "0")
}
function solid(paint: Brush) {
  if (paint.shader || paint.colorFilter || paint.blendMode !== "srcOver")
    throw new RasterRequired("Skia shaders, filters and blending require raster fallback")
  return color(paint.color)
}
function fillRule(path: Geometry) {
  if (path.fillType.startsWith("inverse")) throw new RasterRequired("Inverse fills require raster fallback")
  return path.fillType === "evenOdd" ? "evenodd" : "nonzero"
}

type Operation = (page: PDFPage) => void

// Stage the entire playback first. A shader near the end of a picture can
// require compositing the earlier paths into the same raster layer.
class VectorRecorder {
  readonly steps: Operation[] = []
  readonly stack: Matrix[] = []
  constructor(
    private matrix: Matrix,
    private readonly rect: [number, number, number, number],
  ) {}
  withSave(draw: () => void) {
    this.save()
    try {
      draw()
    } finally {
      this.restore()
    }
  }
  save() {
    this.stack.push(this.matrix)
    this.steps.push((page) => page.save())
    return this.stack.length
  }
  restore() {
    this.matrix = this.stack.pop()!
    this.steps.push((page) => page.restore())
    return this
  }
  saveLayer() {
    throw new RasterRequired("Composited layers require raster fallback")
  }
  getTotalMatrix() {
    return this.matrix
  }
  setMatrix(matrix: Matrix) {
    this.matrix = matrix
    return this
  }
  drawColor(value: number, mode: string) {
    if (mode !== "srcOver" && !(mode === "src" && value >>> 24 === 255))
      throw new RasterRequired("Color blending requires raster fallback")
    this.steps.push((page) => page.drawRect(...this.rect, { fill: color(value) }))
    return this
  }
  drawPaint(paint: Brush) {
    const fill = solid(paint)
    this.steps.push((page) => page.drawRect(...this.rect, { fill }))
    return this
  }
  clipPath(path: Geometry, op: string) {
    if (op !== "intersect") throw new RasterRequired("Difference clips require raster fallback")
    const rule = fillRule(path)
    const d = path.copy().transform(this.matrix).toSVGString()
    this.steps.push((page) => (d ? page.clipPath(d, rule) : page.clipRect(0, 0, 0, 0)))
    return this
  }
  drawPath(path: Geometry, brush: Brush) {
    const d = path.toSVGString()
    if (!d) return this
    const ramp =
      brush.style === "fill" && !brush.colorFilter && brush.blendMode === "srcOver"
        ? brush.shader?.linearGradientInfo
        : undefined
    const ink = ramp ? undefined : solid(brush)
    const paint: Paint = {
      fillRule: fillRule(path),
      fill: ramp
        ? { ...ramp, stops: ramp.stops.map((stop) => ({ offset: stop.offset, color: color(stop.color) })) }
        : brush.style === "stroke"
          ? undefined
          : ink,
      opacity: ramp ? (brush.color >>> 24) / 255 : 1,
      stroke: brush.style === "fill" ? undefined : ink,
      lineWidth: brush.strokeWidth,
      lineJoin: brush.strokeJoin,
      lineCap: brush.strokeCap,
      miterLimit: Math.max(1, brush.strokeMiter),
      dash: brush.dash?.intervals,
      dashOffset: brush.dash?.phase,
    }
    const { a, b, c, d: sy, tx, ty } = this.matrix
    this.steps.push((page) => page.save().transform(a, b, c, sy, tx, ty).drawPath(d, paint).restore())
    return this
  }
}

function skia(): Skia {
  const require = createRequire(import.meta.url)
  try {
    require.resolve("skia-typescript")
  } catch {
    throw new Error("Install the optional skia-typescript peer for picture playback")
  }
  return require("skia-typescript")
}

export function drawPicture(
  page: PDFPage,
  picture: SkiaPicture,
  x: number,
  y: number,
  options: PictureOptions,
) {
  const { left, top, right, bottom } = picture.cullRect
  const width = right - left,
    height = bottom - top
  const { scale = 1, fallback = "raster" } = options
  if (fallback !== "raster" && fallback !== "error")
    throw new RangeError("Expected a raster or error fallback")
  finite(left, top)
  positive(width, height, scale)
  const library = skia()
  const recorder = new VectorRecorder(library.Matrix.identity, [left, top, width, height])
  try {
    picture.playback(recorder)
  } catch (error) {
    if (!(error instanceof RasterRequired) || fallback === "error") throw error
    const w = Math.ceil(width * scale),
      h = Math.ceil(height * scale)
    if (w * h > 16 * 1024 * 1024) throw new RangeError("Picture fallback exceeds 16 megapixels")
    const surface = new library.Surface(w, h)
    const canvas = surface.getCanvas()
    canvas.scale(w / width, h / height)
    canvas.translate(-left, -top)
    picture.playback(canvas)
    page.drawImage(surface.encodeToBytes(), x, y, width, height)
    return
  }
  page
    .save()
    .clipRect(x, y, width, height)
    .translate(x - left, y - top)
  for (const step of recorder.steps) step(page)
  page.restore()
}
