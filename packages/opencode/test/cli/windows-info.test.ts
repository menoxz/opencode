import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import {
  WINDOWS_DESCRIPTION,
  WINDOWS_ICON,
  WINDOWS_PUBLISHER,
  WINDOWS_TITLE,
  windowsIcon,
  windowsInfo,
  windowsVersion,
} from "../../script/windows-info"

describe("script.windows-info — version de ressource", () => {
  test("trois nombres + 0", () => {
    expect(windowsVersion("2.4.75")).toBe("2.4.75.0")
  })

  test("une pré-version ne pollue pas les nombres", () => {
    expect(windowsVersion("2.4.75-beta.1")).toBe("2.4.75.0")
    expect(windowsVersion("2.4.75+sha.abc")).toBe("2.4.75.0")
  })

  test("une version courte est complétée, pas inventée", () => {
    expect(windowsVersion("2.4")).toBe("2.4.0.0")
  })

  test("les bornes du champ sont respectées", () => {
    expect(windowsVersion("70000.1.2")).toBe("65535.1.2.0")
  })

  test("une entrée vide rend le repli", () => {
    expect(windowsVersion("")).toBe("0.0.0.0")
    expect(windowsVersion("nope")).toBe("0.0.0.0")
  })
})

describe("script.windows-info — identité", () => {
  test("le titre n'est plus Bun", () => {
    expect(WINDOWS_TITLE).toBe("opencodev2")
    expect(WINDOWS_DESCRIPTION.startsWith("opencodev2")).toBe(true)
    expect(WINDOWS_PUBLISHER.length).toBeGreaterThan(0)
  })

  test("l'icône versionnée existe réellement", () => {
    // Le build la référence : son absence doit être un échec de test, pas une surprise de release.
    expect(fs.existsSync(WINDOWS_ICON)).toBe(true)
    expect(windowsIcon()).toBe(WINDOWS_ICON)
  })

  test("une icône absente est omise, pas référencée", () => {
    expect(windowsIcon("C:/absent.ico", () => false)).toBeUndefined()
    expect("icon" in windowsInfo("2.4.75", undefined)).toBe(false)
  })

  test("l'identité porte les cinq champs attendus", () => {
    expect(windowsInfo("2.4.75", "C:/icon.ico")).toEqual({
      title: "opencodev2",
      description: WINDOWS_DESCRIPTION,
      publisher: WINDOWS_PUBLISHER,
      version: "2.4.75.0",
      icon: "C:/icon.ico",
    })
  })
})
