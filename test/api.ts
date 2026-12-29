import {
  PDFDocument,
  A4,
  LETTER,
  type PDFPage,
  type PageSize,
  type DocumentOptions,
  type Destination,
  type ImageOptions,
  type LinearGradient,
  type Paint,
  type Path,
  type PathCommand,
  type TextOptions,
  type SkiaPicture,
  type PictureOptions,
  type FillRule,
  type LinkTarget,
} from "pdf-typescript"

export async function sample(image?: Uint8Array, picture?: SkiaPicture): Promise<Uint8Array> {
  const options: DocumentOptions = { title: "Strict consumer" }
  const doc = new PDFDocument(options)
  const paper: PageSize = LETTER
  const page: PDFPage = doc.addPage(paper)
  const fill: LinearGradient = {
    x1: 0,
    y1: 0,
    x2: 100,
    y2: 0,
    stops: [
      { offset: 0, color: "white" },
      { offset: 1, color: "green" },
    ],
  }
  const rule: FillRule = "evenodd"
  const paint: Paint = { fill, stroke: "navy", lineWidth: 2, fillRule: rule }
  const end: PathCommand = ["Z"]
  const path: Path = [["M", 10, 10], ["L", 100, 10], ["Q", 110, 95, 20, 70], end]
  page.drawPath(path, { stroke: fill, lineWidth: 4 })
  page.save().translate(40, 20).scale(2).clipRect(0, 0, 100, 100).drawPath(path, paint).restore()
  const text: TextOptions = { font: "Helvetica", size: 18, color: "#30574a" }
  page.drawText("Open the next page", 32, 300, text)
  const dest: Destination = { page: 1, y: 20 }
  const link: LinkTarget = dest
  page.link(30, 275, 220, 30, link)
  const imageOptions: ImageOptions = { opacity: 0.8 }
  if (image) page.drawImage(image, 30, 400, 100, 100, imageOptions)
  const pictureOptions: PictureOptions = { fallback: "error" }
  if (picture) page.drawPicture(picture, 0, 0, pictureOptions)
  doc.addPage(A4).drawText("Second page", 36, 44)
  return doc.save()
}
