#!/usr/bin/env node
import { createRequire } from "node:module"
import { readFile, writeFile } from "node:fs/promises"
import { parseArgs } from "node:util"
import { PDFDocument, type PDFPage } from "./document.js"

const invokedName = process.argv[1]?.split(/[\\/]/).pop()
const cliName = invokedName === "pdf-typescript" ? invokedName : "pdf-ts"

const help = `Usage: ${cliName} <drawing.json | -> <output.pdf | -> [options]

  --font <name=path>    Register a local TrueType or OpenType font (repeatable)
  --image <name=path>   Register a PNG or JPEG for drawImage (repeatable)
  -h, --help            Show this help
  --version             Print the installed version

The input is a JSON object with optional metadata and a pages array.
Each page specifies width, height and commands in top-left PDF points.

Example:
  ${cliName} drawing.json output.pdf

drawing.json:
  {"pages":[{"width":200,"height":100,"commands":[["drawText","Hello",20,50]]}]}`

const allowed = new Set([
  "save",
  "restore",
  "translate",
  "scale",
  "rotate",
  "transform",
  "clipRect",
  "clipPath",
  "opacity",
  "drawText",
  "drawImage",
  "drawRect",
  "drawPath",
  "link",
])

function draw(page: PDFPage, commands: unknown, images: Map<string, Uint8Array>) {
  if (!Array.isArray(commands)) throw new Error("Expected a commands array")
  for (const [i, entry] of commands.entries()) {
    try {
      if (!Array.isArray(entry) || !allowed.has(entry[0])) throw new TypeError("Unknown drawing command")
      const [name, ...args] = entry
      if (name === "drawImage") {
        const bytes = images.get(args[0])
        if (!bytes) throw new Error("Expected an image supplied with --image")
        args[0] = bytes
      }
      Reflect.apply(Reflect.get(page, name), page, args)
    } catch (error) {
      throw new Error("Command " + (i + 1) + " — " + (error instanceof Error ? error.message : String(error)))
    }
  }
}
async function asset(value: string) {
  const i = value.indexOf("=")
  if (i < 1 || i === value.length - 1) throw new Error("Expected name=path")
  return [value.slice(0, i), await readFile(value.slice(i + 1))] as const
}
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      font: { type: "string", multiple: true },
      image: { type: "string", multiple: true },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean" },
    },
  })
  if (values.version) return console.log(createRequire(import.meta.url)("../package.json").version)
  if (values.help) return console.log(help)
  if (positionals.length !== 2) throw new Error(help)
  const [input, output] = positionals
  let source = ""
  if (input === "-") {
    process.stdin.setEncoding("utf8")
    for await (const chunk of process.stdin) source += chunk
  } else source = await readFile(input, "utf8")
  const drawing = JSON.parse(source)
  if (!Array.isArray(drawing?.pages)) throw new TypeError("Expected a pages array")
  const doc = new PDFDocument(drawing.metadata)
  for (const file of values.font ?? []) doc.registerFont(...(await asset(file)))
  const images = new Map<string, Uint8Array>()
  for (const file of values.image ?? []) images.set(...(await asset(file)))
  for (const [index, spec] of drawing.pages.entries()) {
    try {
      draw(doc.addPage(spec), spec.commands, images)
    } catch (error) {
      throw new Error(
        "Page " + (index + 1) + " — " + (error instanceof Error ? error.message : String(error)),
      )
    }
  }
  const bytes = await doc.save()
  if (output === "-") process.stdout.write(bytes)
  else await writeFile(output, bytes)
}
main().catch((error) => {
  if (error instanceof Error && "code" in error && error.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") {
    const message = error.message.split(". To specify a positional argument")[0]
    console.error(`${cliName}: ${message}\nRun ${cliName} --help for usage.`)
  } else {
    console.error(`${cliName}: ` + error.message)
  }
  process.exitCode = 1
})
