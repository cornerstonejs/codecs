import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import webpack from "webpack"

// Emscripten glue requires "fs" and "path" in the branch that runs in Node. A
// bundler follows both when it builds for the browser and fails there, unless
// the package says in its "browser" field that a browser has neither
// (cornerstonejs/cornerstone3D#2036).
const require = createRequire(import.meta.url)
const context = dirname(fileURLToPath(new URL("../package.json", import.meta.url)))

const PACKAGES = [
  "codec-charls",
  "codec-libjpeg-turbo-12bit",
  "codec-libjpeg-turbo-8bit",
  "codec-libjxl",
  "codec-openjpeg",
  "codec-openjph",
]

/** The JavaScript entry points of a package, as an application imports them. */
function entryPoints(name) {
  const root = join(context, "node_modules", "@cornerstonejs", name)
  const { exports } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))

  return Object.entries(exports)
    .filter(([, file]) => file.endsWith(".js"))
    .map(([subpath]) => join("@cornerstonejs", name, subpath))
}

/** The errors of a webpack build for the browser with default settings. */
function bundleErrors(request, path) {
  const config = {
    mode: "none",
    target: "web",
    context,
    entry: request,
    output: { path },
  }

  return new Promise((resolve, reject) => {
    webpack(config, (error, stats) => {
      if (error) {
        reject(error)
        return
      }

      const { errors } = stats.toJson({ all: false, errors: true })
      resolve(errors.map(({ message }) => message.split("\n")[0]))
    })
  })
}

describe("a browser bundle without settings for Node modules", () => {
  let output

  beforeAll(() => {
    output = mkdtempSync(join(tmpdir(), "codec-bundle-"))
  })

  afterAll(() => {
    rmSync(output, { recursive: true, force: true })
  })

  it.each(PACKAGES.flatMap(entryPoints))("builds %s", async (request) => {
    expect(await bundleErrors(request, output)).toEqual([])
  })

  it.each(PACKAGES.filter((name) => name !== "codec-libjxl"))(
    "still loads %s in Node",
    async (name) => {
      const codec = await require(`@cornerstonejs/${name}`)()

      expect(Object.keys(codec).length).toBeGreaterThan(0)
    }
  )
})
