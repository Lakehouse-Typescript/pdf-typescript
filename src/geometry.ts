import svgpath from "svgpath"
import type { Path, PathCommand } from "./types.js"

export function finite(...values: number[]) {
  if (!values.every((v) => Number.isFinite(v) && Math.abs(v) < 1e12))
    throw new RangeError("Expected finite coordinates below 1e12 in magnitude")
}
export function positive(...values: number[]) {
  finite(...values)
  if (values.some((n) => n <= 0)) throw new RangeError("Expected positive dimensions")
}
export function opacity(value: number) {
  if (!(Number.isFinite(value) && value >= 0 && value <= 1))
    throw new RangeError("Expected opacity between 0 and 1")
  return value
}

export type Matrix = [number, number, number, number, number, number]
export type Bounds = [number, number, number, number]
export function concat([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix {
  const m: Matrix = [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ]
  finite(...m)
  return m
}
export function bounds([a, b, c, d, e, f]: Matrix, x: number, y: number, w: number, h: number): Bounds {
  const left = a * x + c * y + e,
    top = b * x + d * y + f
  return [
    left + Math.min(0, a * w) + Math.min(0, c * h),
    top + Math.min(0, b * w) + Math.min(0, d * h),
    left + Math.max(0, a * w) + Math.max(0, c * h),
    top + Math.max(0, b * w) + Math.max(0, d * h),
  ]
}
export function intersect(a: Bounds, b: Bounds): Bounds {
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]
}

export function commands(path: Path): readonly PathCommand[] {
  if (typeof path === "string") {
    const shape = svgpath(path)
    if (shape.err) throw new TypeError("Invalid SVG path: " + shape.err)
    const result: PathCommand[] = []
    shape
      .abs()
      .unshort()
      .unarc()
      .iterate((s, _index, x, y) => {
        switch (s[0]) {
          case "H":
            result.push(["L", s[1], y])
            break
          case "V":
            result.push(["L", x, s[1]])
            break
          case "M":
          case "L":
          case "Q":
          case "C":
            result.push(s)
            break
          case "z":
          case "Z":
            result.push(["Z"])
            break
          default:
            throw new TypeError("Invalid SVG segment")
        }
      })
    path = result
  }
  if (!Array.isArray(path) || path[0]?.[0] !== "M") throw new TypeError("Expected a path starting with M")
  const sizes: Record<string, number> = { M: 3, L: 3, Q: 5, C: 7, Z: 1 }
  return path.map((v) => {
    if (!Array.isArray(v) || typeof v[0] !== "string" || v.length !== sizes[v[0]])
      throw new TypeError("Invalid path command")
    finite(...v.slice(1))
    return v.slice() as unknown as PathCommand
  })
}
export function trace(doc: PDFKit.PDFDocument, path: readonly PathCommand[]) {
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0
  for (const segment of path) {
    switch (segment[0]) {
      case "M":
        x = startX = segment[1]
        y = startY = segment[2]
        doc.moveTo(x, y)
        break
      case "L":
        x = segment[1]
        y = segment[2]
        doc.lineTo(x, y)
        break
      case "Q": {
        // PDF's abbreviated cubic operator uses a different first control point.
        // Elevate the quadratic to an equivalent cubic before writing the path.
        const [, cx, cy, ex, ey] = segment
        doc.bezierCurveTo((x + 2 * cx) / 3, (y + 2 * cy) / 3, (ex + 2 * cx) / 3, (ey + 2 * cy) / 3, ex, ey)
        x = ex
        y = ey
        break
      }
      case "C":
        x = segment[5]
        y = segment[6]
        doc.bezierCurveTo(segment[1], segment[2], segment[3], segment[4], x, y)
        break
      case "Z":
        doc.closePath()
        x = startX
        y = startY
        break
    }
  }
}
