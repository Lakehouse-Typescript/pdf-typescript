import Color from "color"
import { finite, opacity, positive, type Matrix } from "./geometry.js"
import type { FillRule, Paint, LinearGradient } from "./types.js"

export function ink(input: string) {
  if (typeof input !== "string") throw new TypeError("Expected a CSS color")
  const color = Color(input.trim().toLowerCase())
  return { hex: color.hex(), alpha: color.alpha() }
}
export function rule(input: FillRule) {
  if (input !== "evenodd" && input !== "nonzero") throw new RangeError("Expected evenodd or nonzero")
  return input
}

export type GradientCache = Map<string, PDFKit.PDFLinearGradient>

function gradient({ x1, y1, x2, y2, stops }: LinearGradient, matrix: Matrix) {
  finite(x1, y1, x2, y2)
  if (x1 === x2 && y1 === y2) throw new RangeError("Expected a nonzero gradient axis")
  if (!Array.isArray(stops) || stops.length < 2) throw new RangeError("Expected at least two gradient stops")
  let previous = 0
  const colors = stops.map(({ offset, color }) => {
    if (!Number.isFinite(offset) || offset < previous || offset > 1)
      throw new RangeError("Expected ordered gradient offsets between 0 and 1")
    previous = offset
    return { offset, ...ink(color) }
  })
  if (colors[0].offset > 0) colors.unshift({ ...colors[0], offset: 0 })
  if (colors.at(-1)!.offset < 1) colors.push({ ...colors.at(-1)!, offset: 1 })
  return (doc: PDFKit.PDFDocument, gradients: GradientCache) => {
    // PDFKit embeds the active transform in the pattern. Paint opacity is applied separately.
    const key = JSON.stringify([matrix, x1, y1, x2, y2, colors])
    const cached = gradients.get(key)
    if (cached) {
      return cached
    }
    const g = doc.linearGradient(x1, y1, x2, y2)
    for (const c of colors) g.stop(c.offset, c.hex, c.alpha)
    gradients.set(key, g)
    return g
  }
}

function pigment(value: string | LinearGradient | undefined, matrix: Matrix) {
  if (value === undefined) return
  if (typeof value === "string") {
    const { hex, alpha } = ink(value)
    const solid = { color: hex, alpha }
    return () => solid
  }
  if (!value || typeof value !== "object") throw new TypeError("Expected a CSS color or linear gradient")
  const ramp = gradient(value, matrix)
  return (doc: PDFKit.PDFDocument, gradients: GradientCache) => ({ color: ramp(doc, gradients), alpha: 1 })
}

export function brush(p: Paint, alpha: number, matrix: Matrix) {
  const { stroke, lineWidth = 1, lineCap = "butt", lineJoin = "miter", miterLimit = 10, dashOffset = 0 } = p
  const fill = p.fill ?? (stroke === undefined ? "black" : undefined)
  const interior = pigment(fill, matrix)
  const border = stroke === fill ? interior : pigment(stroke, matrix)
  const overall = alpha * opacity(p.opacity ?? 1)
  const fillRule = rule(p.fillRule ?? "nonzero")
  const dash = p.dash ? [...p.dash] : []
  finite(lineWidth, dashOffset, ...dash)
  positive(miterLimit)
  if (lineWidth < 0 || dash.some((n) => n < 0) || (dash.length && !dash.some((n) => n > 0)))
    throw new RangeError("Invalid stroke width or dash intervals")
  if (!["butt", "round", "square"].includes(lineCap) || !["round", "miter", "bevel"].includes(lineJoin))
    throw new RangeError("Invalid stroke cap or join")
  if (dash.length % 2) dash.push(...dash)
  return (doc: PDFKit.PDFDocument, gradients: GradientCache, shape: () => void) => {
    doc.save()
    const color = interior?.(doc, gradients)
    const outline = border === interior ? color : border?.(doc, gradients)
    if (color) doc.fillColor(color.color, color.alpha * overall)
    if (outline) {
      doc
        .strokeColor(outline.color, outline.alpha * overall)
        .lineWidth(lineWidth)
        .lineCap(lineCap)
        .lineJoin(lineJoin)
        .miterLimit(miterLimit)
      if (dash.length) {
        // A zero-length round dash is a dot. Use the smallest positive length
        // preserved by PDFKit's six decimal places.
        const lengths = dash.map((n) => Math.max(n, 0.000001))
        const period = lengths.reduce((total, n) => total + n, 0)
        doc.dash(lengths, { phase: ((dashOffset % period) + period) % period })
      }
    }
    shape()
    if (outline && color) doc.fillAndStroke(fillRule)
    else if (outline) doc.stroke()
    else doc.fill(fillRule)
    doc.restore()
  }
}
