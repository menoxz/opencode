import { describe, expect, test } from "bun:test"
import { CliDefaultCommand } from "../../src/cli/default-command"
import { DevSource } from "../../src/dev/source"

describe("cli.default-command", () => {
  test("dans un terminal, l'invocation nue démarre le serveur et le TUI", () => {
    expect(CliDefaultCommand.resolveDefaultMode([], true)).toBe("local")
    expect(CliDefaultCommand.resolveDefaultMode(["--print-logs"], true)).toBe("local")
  })

  test("sans terminal, l'invocation nue sert en tête-à-tête", () => {
    expect(CliDefaultCommand.resolveDefaultMode([], false)).toBe("serve")
    expect(CliDefaultCommand.resolveDefaultMode(["--print-logs"], false)).toBe("serve")
  })

  test("les options du serveur gardent le défaut", () => {
    for (const argv of [
      ["--port", "4099"],
      ["--port=4099"],
      ["--hostname", "0.0.0.0"],
      ["--mdns"],
      ["--mdns-domain", "x.local"],
      ["--cors", "http://a", "--cors=http://b"],
      ["--print-logs", "--log-level", "INFO", "--pure"],
    ] as const) {
      expect(CliDefaultCommand.resolveDefaultMode(argv, true)).toBe("local")
      expect(CliDefaultCommand.resolveDefaultMode(argv, false)).toBe("serve")
    }
  })

  test("la valeur d'une option n'est pas prise pour une commande", () => {
    // Défaut mesuré le 2026-10-17 : `--port 4099` rendait le TUI.
    expect(CliDefaultCommand.hasOnlyKnownOptions(["--port", "4099"])).toBe(true)
    expect(CliDefaultCommand.hasOnlyKnownOptions(["--log-level", "ERROR", "--port", "4098"])).toBe(true)
  })

  test("une commande nommée garde la main", () => {
    expect(CliDefaultCommand.resolveDefaultMode(["serve", "--port", "4097"], true)).toBe("command")
    expect(CliDefaultCommand.resolveDefaultMode(["models"], true)).toBe("command")
    expect(CliDefaultCommand.resolveDefaultMode(["--print-logs", "serve"], true)).toBe("command")
  })

  test("un dossier de projet démarre le serveur et le TUI attaché à lui", () => {
    // Le dossier désigné est le projet que la session doit adresser : plus de serveur embarqué.
    expect(CliDefaultCommand.resolveDefaultMode(["monprojet"], true, () => true)).toBe("local")
    expect(CliDefaultCommand.resolveDefaultMode(["--print-logs", "monprojet"], true, () => true)).toBe("local")
  })

  test("un dossier inexistant n'est pas un dossier de projet", () => {
    expect(CliDefaultCommand.resolveDefaultMode(["monprojet"], true, () => false)).toBe("command")
  })

  test("deux positionals ne sont pas un dossier de projet", () => {
    expect(CliDefaultCommand.projectPositional(["a", "b"])).toBeUndefined()
    expect(CliDefaultCommand.projectPositional(["a"])).toBe("a")
    expect(CliDefaultCommand.projectPositional(["--dir", "a"])).toBeUndefined()
  })

  test("les options d'attache visent une session, pas une commande", () => {
    // Défaut corrigé : `-c`, `-s`, `--model` tombaient sur `$0` (serveur embarqué dans le TUI).
    for (const argv of [
      ["-s", "ses_abc"],
      ["--session", "ses_abc"],
      ["--model", "opencode/deepseek"],
      ["-m", "opencode/deepseek"],
      ["--continue"],
      ["-c"],
      ["--fork", "--continue"],
      ["--agent", "build"],
      ["--prompt", "salut"],
      ["--new"],
      ["-n"],
      ["--dir", "src"],
      ["--log-level", "INFO", "--model", "x"],
    ] as const) {
      expect(CliDefaultCommand.resolveDefaultMode(argv, true)).toBe("local")
    }
  })

  test("l'aide et la version restent intactes", () => {
    for (const argv of [["-h"], ["--help"], ["-v"], ["--version"], ["--port", "4099", "--help"]] as const) {
      expect(CliDefaultCommand.resolveDefaultMode(argv, true)).toBe("command")
    }
  })

  test("l'URL d'attache porte le port demandé", () => {
    expect(CliDefaultCommand.localServerUrl([])).toBe("http://127.0.0.1:4096")
    expect(CliDefaultCommand.localServerUrl(["--port", "4099"])).toBe("http://127.0.0.1:4099")
    expect(CliDefaultCommand.localServerUrl(["--port=4099"])).toBe("http://127.0.0.1:4099")
    // Un port illisible ne doit pas fabriquer une URL injoignable.
    expect(CliDefaultCommand.localServerUrl(["--port", "abc"])).toBe("http://127.0.0.1:4096")
  })

  test("le serveur engendré reçoit les options d'écoute, jamais --port", () => {
    expect(CliDefaultCommand.listenerArgs([])).toEqual([])
    expect(CliDefaultCommand.listenerArgs(["--port", "4099", "--mdns"])).toEqual(["--mdns"])
    expect(CliDefaultCommand.listenerArgs(["--hostname", "0.0.0.0", "--mdns-domain", "x.local"])).toEqual([
      "--hostname",
      "0.0.0.0",
      "--mdns-domain",
      "x.local",
    ])
    expect(CliDefaultCommand.listenerArgs(["--cors=http://a", "--cors", "http://b"])).toEqual([
      "--cors",
      "http://a",
      "--cors",
      "http://b",
    ])
  })

  test("l'attache ne reçoit pas les options d'écoute (le CLI est strict)", () => {
    expect(CliDefaultCommand.attachArgs(["--port", "4099", "--print-logs"])).toEqual(["--print-logs"])
    expect(CliDefaultCommand.attachArgs(["--mdns"])).toEqual([])
    expect(CliDefaultCommand.attachArgs(["--hostname=0.0.0.0", "--pure"])).toEqual(["--pure"])
  })

  test("l'attache reçoit les options de session telles quelles", () => {
    expect(CliDefaultCommand.attachArgs(["-s", "ses_abc", "--model", "a/b"])).toEqual(["-s", "ses_abc", "--model", "a/b"])
    expect(CliDefaultCommand.attachArgs(["--continue", "--fork"])).toEqual(["--continue", "--fork"])
  })

  test("un dossier de projet devient --dir absolu pour l'attache", () => {
    // `attach <url>` n'a pas de positional dossier : le laisser passer serait une erreur de yargs.
    expect(CliDefaultCommand.attachArgs(["monprojet"], () => "C:\\abs\\monprojet")).toEqual([
      "--dir",
      "C:\\abs\\monprojet",
    ])
    // Un dossier non résolvable reste un positional : yargs rend alors une erreur explicite.
    expect(CliDefaultCommand.attachArgs(["monprojet"], () => undefined)).toEqual(["monprojet"])
    expect(CliDefaultCommand.attachArgs(["--port", "4099", "monprojet"], (v) => `/abs/${v}`)).toEqual([
      "--dir",
      "/abs/monprojet",
    ])
  })

  test("le dossier de projet est résolu depuis le dossier de lancement", () => {
    // PWD prime sur cwd : c'est ce que faisait resolveThreadDirectory, supprimé avec le mode embarqué.
    expect(CliDefaultCommand.projectPath(".")).toBe(process.cwd())
    expect(CliDefaultCommand.projectPath("definitely-not-a-directory-xyz")).toBeUndefined()
  })

  test("le port par défaut dépend du canal : binaire et sources ne se le disputent pas", () => {
    expect(DevSource.DEV_PORT).not.toBe(DevSource.DEFAULT_PORT)
    expect(CliDefaultCommand.defaultServerPort(false)).toBe(DevSource.DEFAULT_PORT)
    expect(CliDefaultCommand.defaultServerPort(true)).toBe(DevSource.DEV_PORT)
    expect(CliDefaultCommand.localServerUrl([], CliDefaultCommand.defaultServerPort(false))).toBe(
      `http://127.0.0.1:${DevSource.DEFAULT_PORT}`,
    )
    expect(CliDefaultCommand.localServerUrl([], CliDefaultCommand.defaultServerPort(true))).toBe(
      `http://127.0.0.1:${DevSource.DEV_PORT}`,
    )
  })

  test("--port explicite prime sur le port du canal, un port illisible retombe sur le canal", () => {
    expect(CliDefaultCommand.localServerUrl(["--port", "5000"], 4097)).toBe("http://127.0.0.1:5000")
    expect(CliDefaultCommand.localServerUrl(["--port", "abc"], 4097)).toBe("http://127.0.0.1:4097")
  })

  test("la première positionnelle est la commande, jamais une valeur d'option", () => {
    expect(CliDefaultCommand.commandToken(["serve", "--port", "4096"])).toBe("serve")
    expect(CliDefaultCommand.commandToken(["daemon", "start"])).toBe("daemon")
    expect(CliDefaultCommand.commandToken(["--print-logs", "models"])).toBe("models")
    expect(CliDefaultCommand.commandToken(["--port", "4096"])).toBeUndefined()
    expect(CliDefaultCommand.commandToken([])).toBeUndefined()
  })
})
