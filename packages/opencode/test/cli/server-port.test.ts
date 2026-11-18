import { describe, expect, test } from "bun:test"
import { isOwnServerImage, parsePortOccupants, parseProcessImage } from "../../src/cli/server-port"

// Echantillons de sortie reelle : le parsage doit tenir aux deux plateformes sans jamais etre devine.
const NETSTAT = [
  "  Proto  Adresse locale         Adresse distante       Etat           PID",
  "  TCP    0.0.0.0:4096           0.0.0.0:0              LISTENING       17424",
  "  TCP    127.0.0.1:4096         0.0.0.0:0              LISTENING       17424",
  "  TCP    127.0.0.1:4097         0.0.0.0:0              LISTENING       9001",
  "  TCP    0.0.0.0:52341          0.0.0.0:0              ESTABLISHED     5208",
  "  TCP    [::]:4096              [::]:0                 LISTENING       17424",
].join("\r\n")

const LSOF = ["17424", "17424"].join("\n")

describe("cli.server-port", () => {
  test("lit le titulaire du port dans les deux formats systeme", () => {
    expect(parsePortOccupants(NETSTAT, 4096)).toEqual([17424])
    expect(parsePortOccupants(NETSTAT, 4097)).toEqual([9001])
    expect(parsePortOccupants(LSOF, 4096)).toEqual([17424])
    // Un port dont personne n'ecoute ne doit jamais designer le PID d'une autre ligne.
    expect(parsePortOccupants(NETSTAT, 4999)).toEqual([])
    expect(parsePortOccupants("", 4096)).toEqual([])
  })

  test("reconnait nos propres binaires, jamais les autres", () => {
    expect(isOwnServerImage("opencodev2.exe")).toBe(true)
    expect(isOwnServerImage("opencode.exe")).toBe(true)
    // En mode source le serveur est un processus bun.
    expect(isOwnServerImage("bun.exe")).toBe(true)
    expect(isOwnServerImage("chrome.exe")).toBe(false)
    expect(isOwnServerImage(undefined)).toBe(false)
    expect(parseProcessImage('"opencodev2.exe","17424","Console","1","500 000 Ko"')).toBe("opencodev2.exe")
    expect(parseProcessImage("bun\n")).toBe("bun")
    expect(parseProcessImage("")).toBeUndefined()
  })
})
