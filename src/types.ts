export interface DocumentOptions {
  title?: string
  author?: string
  subject?: string
  creator?: string
  keywords?: string
}
export interface PageSize {
  width: number
  height: number
}
export type FillRule = "nonzero" | "evenodd"
export type PathCommand =
  | readonly ["M" | "L", number, number]
  | readonly ["Q", number, number, number, number]
  | readonly ["C", number, number, number, number, number, number]
  | readonly ["Z"]
export type Path = string | readonly PathCommand[]
export interface GradientStop {
  offset: number
  color: string
}

export interface LinearGradient {
  x1: number
  y1: number
  x2: number
  y2: number
  stops: readonly GradientStop[]
}
export interface Paint {
  fill?: string | LinearGradient
  stroke?: string | LinearGradient
  lineWidth?: number
  fillRule?: FillRule
  opacity?: number
  dash?: readonly number[]
  dashOffset?: number
  lineCap?: "butt" | "round" | "square"
  lineJoin?: "round" | "miter" | "bevel"
  miterLimit?: number
}
export interface TextOptions {
  font?: string
  size?: number
  color?: string
  opacity?: number
  characterSpacing?: number
  wordSpacing?: number
}
export interface ImageOptions {
  opacity?: number
}
export interface Destination {
  page: number
  x?: number
  y?: number
}
export type LinkTarget = string | Destination
export interface SkiaPicture {
  readonly cullRect: { left: number; top: number; right: number; bottom: number }
  playback(canvas: unknown): void
}
export interface PictureOptions {
  /** Rasterize the picture when playback requires shaders, filters or layers. */
  fallback?: "raster" | "error"
  /** Pixels per point for raster fallback. */
  scale?: number
}
export const A4 = Object.freeze({ width: (210 * 72) / 25.4, height: (297 * 72) / 25.4 })
export const LETTER = Object.freeze({ width: 612, height: 792 })
