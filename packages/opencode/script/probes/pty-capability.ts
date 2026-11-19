/**
 * Sonde : un PTY est-il utilisable dans cet environnement ? Verdict mesuré le 2026-11-19.
 *
 *  - `bun-pty` (dépendance du dépôt, `src/pty/pty.bun.ts`) : `bun_pty_spawn` rend -1, aucun PTY.
 *  - `@lydell/node-pty` : le PTY se crée (`AttachConsole failed` sur stderr vient de l'agent
 *    `conpty_console_list`, qui énumère les processus de la console — pas du PTY lui-même), mais la
 *    sortie de l'enfant n'atteint pas le parent : `bun -e`, `cmd /c echo` et `bun --version` rendent
 *    16 octets d'initialisation (`ESC[?9001h ESC[?1004h`) et rien d'autre. Un passage isolé a livré le
 *    marqueur complet, jamais reproduit ensuite.
 *
 * Conclusion retenue par `docs/architecture/headless-sessions/05-E2E.md` : l'écran du TUI n'est pas
 * assertable ici. Relancer cette sonde est le moyen de vérifier que la limite tient toujours — si le
 * marqueur revient de façon reproductible, un test d'écran redevient possible.
 *
 * Usage : bun script/probes/pty-capability.ts [fichier-de-sortie.json]
 */
import { writeFileSync } from "node:fs"

const MARKER = "PTY-CAPABILITY-OK"

type Attempt = { ok: boolean; ms: number; buffer?: string; error?: string }

const buffer = (t: { onData: (fn: (chunk: string) => void) => unknown }) => {
  let seen = ""
  t.onData((chunk: string) => {
    seen += chunk
  })
  return () => seen
}

async function attempt(provider: "bun-pty" | "@lydell/node-pty"): Promise<Attempt> {
  const started = Date.now()
  try {
    const pty =
      provider === "bun-pty"
        ? await import("bun-pty").then((mod) => ({ spawn: mod.spawn }))
        : // @ts-expect-error - `@lydell/node-pty` ne publie pas de déclaration de types (TS7016)
          await import("@lydell/node-pty").then((mod) => ({ spawn: mod.spawn }))
    const term = pty.spawn("bun", ["-e", `process.stdout.write(${JSON.stringify(MARKER)})`], {
      name: "xterm-256color",
      cols: 80,
      rows: 24,
      cwd: process.cwd(),
      env: { ...process.env, TERM: "xterm-256color" },
    } as never) as never as { onData: (fn: (chunk: string) => void) => unknown; kill: () => void }
    const read = buffer(term)
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline && !read().includes(MARKER)) await Bun.sleep(150)
    try {
      term.kill()
    } catch {}
    return { ok: read().includes(MARKER), ms: Date.now() - started, buffer: read().slice(0, 400) }
  } catch (error) {
    return { ok: false, ms: Date.now() - started, error: String(error).slice(0, 400) }
  }
}

const result = {
  console: { stdoutIsTTY: process.stdout.isTTY === true, pid: process.pid },
  providers: {
    "bun-pty": await attempt("bun-pty"),
    "@lydell/node-pty": await attempt("@lydell/node-pty"),
  },
}

const text = JSON.stringify(result, null, 2)
console.log(text)
const out = process.argv[2]
if (out) writeFileSync(out, text)
