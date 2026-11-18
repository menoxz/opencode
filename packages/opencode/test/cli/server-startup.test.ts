import { describe, expect, test } from "bun:test"
import { attachNotice, planServerStartup, type Holder } from "../../src/cli/server-startup"

const holder = (pid: number, own: boolean, image = own ? "opencodev2.exe" : "chrome.exe"): Holder => ({ pid, own, image })

describe("cli.server-startup", () => {
  test("un serveur qui repond est toujours attache, jamais arrete", () => {
    // Le serveur peut detenir une session vivante : c'est le client qui s'adapte, pas le serveur qui meurt.
    expect(planServerStartup({ reachable: true, holders: [], port: 4096 })).toEqual({ kind: "attach" })
    expect(planServerStartup({ reachable: true, holders: [holder(17424, false)], port: 4096 })).toEqual({
      kind: "attach",
    })
  })

  test("un serveur opencodev2 qui tient le port sans repondre fait attendre, pas spawner", () => {
    // Incident 2026-11-18 : un second serve a echoue sur « Is port 4096 in use? » et le client est reste sans serveur.
    expect(planServerStartup({ reachable: false, holders: [holder(17424, true)], port: 4096 })).toEqual({
      kind: "wait",
    })
  })

  test("un programme etranger qui tient le port est refuse en le nommant", () => {
    const plan = planServerStartup({ reachable: false, holders: [holder(5208, false)], port: 4096 })
    expect(plan.kind).toBe("refuse")
    if (plan.kind !== "refuse") return
    expect(plan.reason).toContain("chrome.exe")
    expect(plan.reason).toContain("5208")
    expect(plan.reason).toContain("4096")
    expect(plan.reason).toContain("--port")
  })

  test("un port libre fait engendrer le serveur", () => {
    expect(planServerStartup({ reachable: false, holders: [], port: 4096 })).toEqual({ kind: "spawn" })
  })

  test("un ecart de version est rapporte avec le PID du serveur, sans ordre d'arret", () => {
    const notice = attachNotice({ client: "2.4.72", served: "local", holder: { pid: 17424 } })
    expect(notice).toContain("local")
    expect(notice).toContain("2.4.72")
    expect(notice).toContain("17424")
    // Meme version, ou serveur muet : rien a dire.
    expect(attachNotice({ client: "2.4.72", served: "2.4.72" })).toBeUndefined()
    expect(attachNotice({ client: "2.4.72", served: undefined })).toBeUndefined()
    expect(attachNotice({ client: "2.4.72", served: "local" })).toContain("local")
  })
})
