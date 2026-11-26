/**
 * D'où servir la WebUI quand on tourne depuis les sources.
 *
 * Le binaire de release embarque `packages/webui/dist` dans `opencode-web-ui.gen.ts`
 * (`script/build.ts`) ; ce fichier n'existe pas dans un arbre de travail, donc `serveUIEffect`
 * retombait sur le **proxy de `app.opencode.ai`** — mesuré le 2026-11-26 : le serveur source de
 * 4097 servait exactement le HTML et les assets de l'application hébergée (`index-BcdZTERJ.js`),
 * pas la WebUI du fork, alors que la décision de build dit que `packages/webui` est l'interface
 * (`script/build.ts:77-79`).
 *
 * La règle est volontairement étroite : seulement si le dossier existe **et** contient un
 * `index.html` construit. Un `dist` vide (clone frais, build interrompu) ne doit pas produire un
 * 404 à la place d'un proxy qui fonctionne ; `OPENCODE_WEB_UI_DIR` reste prioritaire.
 */
import * as fs from "node:fs"
import * as path from "node:path"
import { DevSource } from "@/dev/source"

export interface ResolveWebUiDirInput {
  /** `OPENCODE_WEB_UI_DIR`, déjà lu par l'appelant. */
  configured?: string
  /** Racine du dépôt quand le processus tourne depuis les sources. */
  sourceRoot?: string
  exists?: (file: string) => boolean
}

export function resolveWebUiDir(input: ResolveWebUiDirInput): string | undefined {
  const configured = input.configured?.trim()
  if (configured) return configured
  if (!input.sourceRoot) return undefined
  const dir = path.join(input.sourceRoot, "packages", "webui", "dist")
  const exists = input.exists ?? ((file: string) => fs.existsSync(file))
  return exists(path.join(dir, "index.html")) ? dir : undefined
}

/** Raccourci pour le flag runtime : le canal source est la seule entrée non configurée. */
export function defaultWebUiDir(): string | undefined {
  return resolveWebUiDir({ sourceRoot: DevSource.root() })
}

export * as WebUiDir from "./web-ui-dir"
