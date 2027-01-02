import { imageSize } from "image-size"
import { finite, type Bounds } from "./geometry.js"
import type { Destination, LinkTarget } from "./types.js"

export interface Link {
  area: Bounds
  target: string | Required<Destination>
}

const images = new WeakMap<Uint8Array, { bytes: Buffer; source: string }>()

// PDFKit shares its image objects across pages when given a data URI.
export function imageSource(bytes: Uint8Array) {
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

export const standard = new Set([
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

export function target(value: LinkTarget): Link["target"] {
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
