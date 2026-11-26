/**
 * Identité Windows du binaire compilé — la seule source de ces valeurs.
 *
 * Constat mesuré le 2026-11-26 sur le binaire installé (`%APPDATA%\npm\opencodev2.exe`) :
 * `FileDescription = "Bun"`, `ProductName = "Bun"`, `CompanyName = "Oven"`, `FileVersion = 1.4.2`.
 * `bun build --compile` n'écrit pas d'identité d'application ; tout outil qui lit la description
 * (Gestionnaire des tâches, Process Explorer) affiche donc « Bun » pour le CLI opencodev2 — et
 * l'utilisateur croit voir un processus Bun de plus.
 *
 * Bun 1.4.2 expose les ressources Windows au build (`--windows-title`, `--windows-description`,
 * `--windows-publisher`, `--windows-version`, `--windows-icon`, `bun build --help` du 2026-11-26),
 * donc la correction ne demande **aucun outil externe** : `Bun.build` reçoit `compile.windows`.
 * L'icône est l'asset déjà versionné de l'application de bureau
 * (`packages/desktop/resources/icons/icon.ico`, ICO multi-tailles de 73 182 octets), et l'éditeur
 * reprend la portée npm du fork (`@lux-tech`, `script/publish-fork.ts`) : aucune marque inventée.
 */
import * as fs from "node:fs"
import * as path from "node:path"

export const WINDOWS_TITLE = "opencodev2"
export const WINDOWS_DESCRIPTION = "opencodev2 - AI-powered development tool"
export const WINDOWS_PUBLISHER = "Lux Tech"

/** Icône de l'application de bureau, relative à `packages/opencode`. */
export const WINDOWS_ICON = path.resolve(import.meta.dir, "../../desktop/resources/icons/icon.ico")

/**
 * Version de ressource Windows : quatre entiers, `a.b.c.d`. Une version semver n'en fournit que
 * trois (et parfois une pré-version) : on garde les trois nombres, on complète par 0, et on borne à
 * 65535 — la limite du champ. Aucune valeur n'est inventée au-delà de ce que la version dit.
 */
export function windowsVersion(version: string, fallback = "0.0.0.0"): string {
  const parts = version
    .split(/[.+-]/)
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isInteger(part) && part >= 0)
    .slice(0, 3)
    .map((part) => Math.min(part, 65535))
  if (parts.length === 0) return fallback
  while (parts.length < 3) parts.push(0)
  parts.push(0)
  return parts.join(".")
}

/**
 * L'icône n'est référencée que si elle existe : un build qui ne l'a pas (archive partielle) doit
 * produire un binaire sans icône plutôt qu'échouer sur un chemin absent.
 */
export function windowsIcon(file = WINDOWS_ICON, exists = (candidate: string) => fs.existsSync(candidate)): string | undefined {
  return exists(file) ? file : undefined
}

export interface WindowsInfo {
  title: string
  description: string
  publisher: string
  version: string
  icon?: string
}

export function windowsInfo(version: string, icon?: string): WindowsInfo {
  return {
    title: WINDOWS_TITLE,
    description: WINDOWS_DESCRIPTION,
    publisher: WINDOWS_PUBLISHER,
    version: windowsVersion(version),
    ...(icon ? { icon } : {}),
  }
}

export * as WindowsInfo from "./windows-info"
