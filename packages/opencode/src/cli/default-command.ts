/**
 * La commande par défaut du CLI.
 *
 * Sans commande — `opencodev2` seul, `opencodev2 -c`, `opencodev2 --model x/y`, `opencodev2 <dossier>` —
 * le CLI **démarre le serveur headless**, puis ouvre **le TUI attaché à lui**. Le serveur vit dans son
 * propre processus, détaché : il détient les sessions, il garde ses veilleurs armés (skills, agents,
 * plugins, instructions) pendant que la TUI tourne, il survit à sa fermeture, et une seconde invocation
 * s'y rattache au lieu d'en démarrer un autre.
 *
 * Ce module est la **seule** autorité de ce routage : aucune invocation de session ne doit plus tomber
 * sur un serveur embarqué dans le processus du TUI (`docs/architecture/headless-sessions/`).
 *
 * **Sans terminal** — pipe, script, CI : un TUI ne peut pas s'afficher — l'invocation nue **sert** en
 * tête-à-tête, comme avant. Un nom de commande (`serve`, `models`, `run`…) garde la main : c'est yargs
 * qui tranche.
 *
 * Le discriminant est « **aucun positional** » (ou « un positional qui est un dossier existant »),
 * jamais « aucun jeton sans tiret » : la **valeur** d'une option n'a pas de tiret, donc
 * `opencodev2 --port 4099` — un appel parfaitement normal du serveur — était pris pour une commande et
 * retombait sur le TUI (mesuré le 2026-10-17 sur le binaire déployé : `--port 4099` rendait le TUI,
 * `serve --port 4097` servait).
 */
import * as fs from "node:fs"
import * as path from "node:path"
import { DevSource } from "@/dev/source"

/**
 * Les options qui ne désignent pas une commande, avec leur **arité** : une option à valeur consomme le
 * jeton suivant, une option booléenne non.
 *
 * Deux familles :
 * - **serveur / racine** (`withNetworkOptions`) : elles décident où le serveur écoute et comment il
 *   journalise ;
 * - **attache** : elles disent *quelle session* le TUI doit ouvrir — elles ne changent donc pas la
 *   cible du lancement, seulement la session visée. Les ignorer ferait retomber `-c`, `-s`, `--model`
 *   sur la commande `$0`, c'est-à-dire sur le serveur embarqué : c'est exactement le défaut corrigé.
 *
 * Volontairement restreint : reconnaître une option inconnue rendrait « non » à tort, et une option
 * inconnue doit rester une erreur de yargs (le CLI est en `strict()`).
 */
const OPTIONS: Record<string, "boolean" | "value"> = {
  // serveur / racine
  "--port": "value",
  "--hostname": "value",
  "--mdns": "boolean",
  "--mdns-domain": "value",
  "--cors": "value",
  "--print-logs": "boolean",
  "--log-level": "value",
  "--pure": "boolean",
  // attache
  "--dir": "value",
  "--continue": "boolean",
  "-c": "boolean",
  "--session": "value",
  "-s": "value",
  "--fork": "boolean",
  "--model": "value",
  "-m": "value",
  "--agent": "value",
  "--prompt": "value",
  "--new": "boolean",
  "-n": "boolean",
}

/** Les options d'écoute du serveur : elles décident où il écoute, pas ce qu'il sert. */
const NETWORK = new Set(["--port", "--hostname", "--mdns", "--mdns-domain", "--cors"])

type Option = { name: string; value?: string }

function parse(argv: readonly string[]): Option[] {
  const parsed: Option[] = []
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    const eq = token.indexOf("=")
    const name = eq === -1 ? token : token.slice(0, eq)
    const arity = OPTIONS[name]
    if (!arity) {
      parsed.push({ name: token })
      continue
    }
    // `--port=4099` porte sa valeur dans le jeton ; `--port 4099` la porte dans le suivant.
    if (arity === "value" && eq === -1) {
      parsed.push({ name, value: argv[i + 1] })
      i++
      continue
    }
    parsed.push({ name, value: eq === -1 ? undefined : token.slice(eq + 1) })
  }
  return parsed
}

function tokens(option: Option): string[] {
  return option.value === undefined ? [option.name] : [option.name, option.value]
}

/**
 * Vrai si la ligne ne désigne **ni commande ni dossier** : chaque jeton est une option connue (ou la
 * valeur de l'une d'elles).
 *
 * `-h`, `--help`, `-v` et `--version` ne figurent pas dans le tableau, et c'est délibéré : ils rendent
 * donc « non », l'aide et la version restent intactes.
 */
export function hasOnlyKnownOptions(argv: readonly string[]): boolean {
  for (const option of parse(argv)) {
    if (!OPTIONS[option.name]) return false
  }
  return true
}

/** Ancien nom, conservé pour les appelants existants : la règle couvre désormais aussi l'attache. */
export const hasOnlyServerOptions = hasOnlyKnownOptions

/**
 * Le positional **unique** de la ligne, s'il y en a un : un dossier de projet est un positional, une
 * commande nommée aussi — c'est `isDirectory` qui les sépare.
 */
export function projectPositional(argv: readonly string[]): string | undefined {
  const positionals = parse(argv).filter((option) => option.value === undefined && !option.name.startsWith("-"))
  return positionals.length === 1 ? positionals[0].name : undefined
}

/**
 * Le **premier** positional de la ligne : c'est la commande que yargs exécutera (`serve`, `models`,
 * `attach`…). Contrairement à `projectPositional`, plusieurs positionals ne la rendent pas ambiguë —
 * `daemon start` reste la commande `daemon`. La valeur d'une option n'est jamais un positional (elle
 * est consommée par `parse`).
 */
export function commandToken(argv: readonly string[]): string | undefined {
  return parse(argv).find((option) => option.value === undefined && !option.name.startsWith("-"))?.name
}

/** Résolution par défaut d'un dossier : le chemin réel, s'il désigne un dossier existant. */
export function isDirectory(value: string, base = process.env.PWD ?? process.cwd()): boolean {
  try {
    return fs.statSync(path.resolve(base, value)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Le dossier de projet désigné par un positional, en **absolu**, résolu depuis le dossier de
 * lancement (`PWD` puis `cwd`, comme `resolveThreadDirectory` le faisait) : le TUI doit adresser le
 * projet que l'utilisateur a nommé, pas celui d'où il finira par tourner. Un chemin qui n'est pas un
 * dossier existant rend `undefined` — l'appelant le laisse alors en positional, où yargs en fait une
 * erreur explicite.
 */
export function projectPath(value: string, base = process.env.PWD ?? process.cwd()): string | undefined {
  const absolute = path.resolve(base, value)
  return isDirectory(absolute, process.cwd()) ? absolute : undefined
}

/**
 * Ce que fait une invocation **sans commande** : `local` (le serveur headless, puis la TUI attachée à
 * lui), `serve` (le serveur seul), ou `command` (yargs tranche).
 *
 * Le TTY est une **entrée**, et `isDirectory` aussi : la règle reste testable sans terminal.
 */
export type DefaultMode = "local" | "serve" | "command"

export function resolveDefaultMode(
  argv: readonly string[],
  tty: boolean,
  directory: (value: string) => boolean = (value) => isDirectory(value),
): DefaultMode {
  const positional = projectPositional(argv)
  if (positional !== undefined) return directory(positional) ? "local" : "command"
  if (!hasOnlyKnownOptions(argv)) return "command"
  return tty ? "local" : "serve"
}

/**
 * Le port par défaut du canal courant. Le binaire installé et le mode source ne partagent **jamais**
 * un port : mesuré le 2026-11-18, chacun traitait le serveur de l'autre comme périmé et l'arrêtait, ce
 * qui fermait la TUI qui y était attachée. Deux ports = deux serveurs qui cohabitent.
 */
export function defaultServerPort(local: boolean): number {
  return local ? DevSource.DEV_PORT : DevSource.DEFAULT_PORT
}

/**
 * Le port du serveur local : celui demandé (`--port`), sinon le port par défaut du canal fourni par
 * l'appelant, sinon celui du binaire installé.
 */
export function localServerPort(argv: readonly string[], fallback: number = DevSource.DEFAULT_PORT): number {
  const port = parse(argv).find((option) => option.name === "--port")?.value
  const parsed = Number(port)
  return port && Number.isFinite(parsed) ? parsed : fallback
}

/** L'adresse du serveur local : toujours la boucle locale, c'est un serveur engendré sur place. */
export function localServerUrl(argv: readonly string[], fallback: number = DevSource.DEFAULT_PORT): string {
  return `http://127.0.0.1:${localServerPort(argv, fallback)}`
}

/**
 * Les options d'écoute à transmettre au serveur engendré (`--hostname`, `--mdns`, `--mdns-domain`,
 * `--cors`) : elles décident où il écoute et qui peut l'appeler, donc les perdre ferait un serveur
 * injoignable par le client qui vient de le lancer. `--port` n'y figure pas : la commande d'attache le
 * tient déjà de l'URL.
 */
export function listenerArgs(argv: readonly string[]): string[] {
  return parse(argv)
    .filter((option) => NETWORK.has(option.name) && option.name !== "--port")
    .flatMap(tokens)
}

/**
 * L'invocation de la TUI attachée : la ligne d'origine **moins** les options d'écoute, que le serveur
 * engendré a déjà reçues, et avec le positional dossier traduit en `--dir <absolu>` — la commande
 * `attach` n'a pas de positional dossier, et un dossier relatif doit être résolu depuis le dossier de
 * lancement, pas depuis celui où le TUI finira.
 *
 * La résolution du dossier est **injectable** : la fonction reste pure et testable sans disque.
 */
export function attachArgs(
  argv: readonly string[],
  resolveProjectDirectory?: (value: string) => string | undefined,
): string[] {
  const out: string[] = []
  for (const option of parse(argv)) {
    if (NETWORK.has(option.name)) continue
    if (option.value === undefined && !option.name.startsWith("-") && resolveProjectDirectory) {
      const resolved = resolveProjectDirectory(option.name)
      if (resolved) {
        out.push("--dir", resolved)
        continue
      }
    }
    out.push(...tokens(option))
  }
  return out
}

export * as CliDefaultCommand from "./default-command"
