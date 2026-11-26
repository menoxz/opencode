import { describe, expect, test } from "bun:test"
import path from "node:path"
import { resolveWebUiDir } from "../../src/server/web-ui-dir"

const ROOT = path.resolve("C:/repo")
const DIST = path.join(ROOT, "packages", "webui", "dist")

describe("server.web-ui-dir", () => {
  test("OPENCODE_WEB_UI_DIR est prioritaire, espaces compris", () => {
    expect(
      resolveWebUiDir({
        configured: "  C:/custom/ui  ",
        sourceRoot: ROOT,
        exists: () => true,
      }),
    ).toBe("C:/custom/ui")
  })

  test("en mode source, le dist local est servi s'il a un index.html", () => {
    const seen: string[] = []
    const dir = resolveWebUiDir({
      sourceRoot: ROOT,
      exists: (file) => {
        seen.push(file)
        return file === path.join(DIST, "index.html")
      },
    })
    expect(dir).toBe(DIST)
    expect(seen).toEqual([path.join(DIST, "index.html")])
  })

  test("un dist sans index.html ne remplace pas le proxy", () => {
    expect(resolveWebUiDir({ sourceRoot: ROOT, exists: () => false })).toBeUndefined()
  })

  test("hors mode source, aucune valeur inventée", () => {
    expect(resolveWebUiDir({ exists: () => true })).toBeUndefined()
  })

  test("une variable vide n'est pas une configuration", () => {
    expect(resolveWebUiDir({ configured: "   ", sourceRoot: ROOT, exists: () => false })).toBeUndefined()
  })
})
