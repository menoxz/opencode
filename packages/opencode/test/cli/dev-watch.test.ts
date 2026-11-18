import { describe, expect, test } from "bun:test"
import { watches } from "../../src/cli/dev-watch"

describe("cli.dev-watch", () => {
  test("le serveur et le demon sont supervises en mode source", () => {
    expect(watches(["serve"])).toBe(true)
    expect(watches(["serve", "--port", "4096"])).toBe(true)
    expect(watches(["--print-logs", "serve"])).toBe(true)
    expect(watches(["daemon", "start"])).toBe(true)
  })

  test("le client n'est jamais relance par le watcher", () => {
    // Mesure 2026-11-18 : la TUI etait re-executee sous bun --watch, chaque edition des sources tuait la session.
    expect(watches([])).toBe(false)
    expect(watches(["attach", "http://127.0.0.1:4097"])).toBe(false)
    expect(watches(["models"])).toBe(false)
    expect(watches(["C:\\jeanluc\\opencode-fork"])).toBe(false)
    // Une valeur d'option n'est pas une commande.
    expect(watches(["--port", "4097"])).toBe(false)
  })
})
