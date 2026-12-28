import { execFileSync } from "node:child_process"
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import assert from "node:assert/strict"
import { PDFDocument } from "pdf-lib"
const cwd = mkdtempSync(join(tmpdir(), "pdf-typescript-consumer-"))
const run = (file, args, input) => execFileSync(file, args, { cwd, input, maxBuffer: 16 * 1024 * 1024 })
const json = (file, value) => writeFileSync(join(cwd, file), JSON.stringify(value))
try {
  const [pack] = JSON.parse(
    execFileSync("npm", ["pack", "--silent", "--json", "--pack-destination", cwd], { encoding: "utf8" }),
  )
  const files = new Set(pack.files.map((f) => f.path))
  for (const file of [
    "dist/index.js",
    "dist/index.d.ts",
    "dist/cli.js",
    "examples/guide.mjs",
    "examples/drawing.json",
    "examples/LiberationSans-Regular.ttf",
    "examples/OFL.txt",
    "examples/guide.png",
    "README.md",
    "LICENSE",
  ])
    assert.ok(files.has(file), "Missing " + file)
  for (const file of files) assert.doesNotMatch(file, /^(test|src|build|node_modules|scripts)\//)
  json("package.json", { name: "pdf-consumer", private: true, type: "module" })
  run("npm", [
    "install",
    "--no-audit",
    "--no-fund",
    "--ignore-scripts",
    "--prefer-offline",
    join(cwd, pack.filename),
  ])
  copyFileSync("test/api.ts", join(cwd, "consumer.ts"))
  json("tsconfig.json", {
    compilerOptions: {
      strict: true,
      module: "NodeNext",
      target: "ES2023",
      verbatimModuleSyntax: true,
      lib: ["ES2023"],
      types: [],
      noEmitOnError: true,
    },
    files: ["consumer.ts"],
  })
  execFileSync(resolve("node_modules/.bin/tsc"), ["-p", "tsconfig.json"], { cwd, stdio: "inherit" })
  const consumer = run(process.execPath, [
    "--input-type=module",
    "-e",
    'import {sample} from "./consumer.js"; process.stdout.write(await sample())',
  ])
  assert.equal((await PDFDocument.load(consumer)).getPageCount(), 2)
  const examples = join(cwd, "node_modules/pdf-typescript/examples")
  for (const name of ["pdf-ts", "pdf-typescript"]) {
    const bytes = run(join(cwd, "node_modules/.bin", name), [join(examples, "drawing.json"), "-"])
    assert.equal((await PDFDocument.load(bytes)).getTitle(), "An evening on the lake")
  }
  run(process.execPath, [join(examples, "guide.mjs"), "guide.pdf"])
  const guide = await PDFDocument.load(readFileSync(join(cwd, "guide.pdf")))
  assert.equal(guide.getPageCount(), 2)
  assert.equal(guide.getTitle(), "Lake Silvaplana")
  console.log(
    `Verified ${pack.filename} (${pack.size} bytes), a strict consumer, both CLI names and the installed guide.`,
  )
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
