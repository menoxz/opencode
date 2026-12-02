import { EOL } from "node:os"
import { cmd } from "./cmd"
import * as Manager from "@/service/manager"
import * as ServiceAutostart from "@/service/autostart"

function print(value: unknown, json: boolean | undefined) {
  if (json) process.stdout.write(JSON.stringify(value, null, 2) + EOL)
}

function portArg(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) ? value : undefined
}

function line(text: string) {
  process.stdout.write(text + EOL)
}

const portOption = (yargs: any) =>
  yargs.option("port", {
    type: "number",
    describe: "Service port (defaults to the channel port, or the configured one)",
  })

const StartCommand = cmd({
  command: "start",
  describe: "Start the background service (idempotent)",
  builder: (yargs) =>
    portOption(yargs)
      .option("json", { type: "boolean", default: false, describe: "Print the resulting status as JSON" })
      .option("detach", { type: "boolean", default: true, describe: "Return once the server answers" }),
  async handler(args) {
    try {
      const status = await Manager.ensure({ port: portArg(args.port) })
      if (args.json) return print(status, true)
      if (status.state === "served") {
        line(`opencodev2 service is running at ${status.url}${status.version ? ` (version ${status.version})` : ""}`)
        if (status.pid !== undefined) line(`   PID: ${status.pid}`)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      process.stderr.write(`Could not start the service: ${message}${EOL}`)
      process.exitCode = 1
    }
  },
})

const StopCommand = cmd({
  command: "stop",
  describe: "Stop the service started by \"service start\"",
  builder: (yargs) =>
    portOption(yargs).option("json", { type: "boolean", default: false, describe: "Print the result as JSON" }),
  async handler(args) {
    const result = await Manager.stop({ port: portArg(args.port) })
    if (args.json) return print(result, true)
    if (result.kind === "stopped") line(`Stopped the service (pid ${result.pid})`)
    else if (result.kind === "not-running") line("The service is not running.")
    else {
      process.stderr.write(`${result.reason}${EOL}`)
      process.exitCode = 1
    }
  },
})

const RestartCommand = cmd({
  command: "restart",
  describe: "Stop, then start the service",
  builder: (yargs) =>
    portOption(yargs).option("json", { type: "boolean", default: false, describe: "Print the status as JSON" }),
  async handler(args) {
    const stopped = await Manager.stop({ port: portArg(args.port) })
    if (stopped.kind === "refuse") {
      process.stderr.write(`${stopped.reason}${EOL}`)
      process.exitCode = 1
      return
    }
    const status = await Manager.ensure({ port: portArg(args.port) })
    if (args.json) return print(status, true)
    line(`opencodev2 service is running at ${status.url}${status.version ? ` (version ${status.version})` : ""}`)
  },
})

const StatusCommand = cmd({
  command: "status",
  describe: "Show whether the service is running",
  builder: (yargs) =>
    portOption(yargs).option("json", { type: "boolean", default: false, describe: "Print the status as JSON" }),
  async handler(args) {
    const port = portArg(args.port) ?? Manager.configuredPort() ?? Manager.channelPort()
    const status = await Manager.status({ port })
    const autostart = await ServiceAutostart.status({ port })
    if (args.json) return print({ ...status, autostart }, true)
    const version = status.version ? ` version ${status.version}` : ""
    line(`Service: ${status.state}${version}`)
    line(`   URL: ${status.url}`)
    if (status.pid !== undefined) line(`   PID: ${status.pid}`)
    line(`   Autostart at login: ${autostart}`)
    if (status.state === "stopped") line('   Start it with: opencodev2 service start')
  },
})

const InstallCommand = cmd({
  command: "install",
  describe: "Start the service at login (Windows scheduled task)",
  builder: (yargs) =>
    portOption(yargs).option("json", { type: "boolean", default: false, describe: "Print the result as JSON" }),
  async handler(args) {
    const port = portArg(args.port) ?? Manager.configuredPort() ?? Manager.channelPort()
    const result = ServiceAutostart.install({ exe: process.execPath, port })
    if (args.json) return print(result, true)
    if (!result.ok) {
      process.stderr.write(`${result.detail}${EOL}`)
      process.exitCode = 1
      return
    }
    line(`Autostart installed: ${result.entry} runs the service at login (port ${port}).`)
  },
})

const UninstallCommand = cmd({
  command: "uninstall",
  describe: "Remove the login autostart task",
  builder: (yargs) =>
    portOption(yargs).option("json", { type: "boolean", default: false, describe: "Print the result as JSON" }),
  async handler(args) {
    const port = portArg(args.port) ?? Manager.configuredPort() ?? Manager.channelPort()
    const result = ServiceAutostart.uninstall({ port })
    if (args.json) return print(result, true)
    if (!result.ok) {
      process.stderr.write(`${result.detail}${EOL}`)
      process.exitCode = 1
      return
    }
    line(`Autostart removed.`)
  },
})

const LogsCommand = cmd({
  command: "logs",
  describe: "Print the service log (tail)",
  builder: (yargs) =>
    yargs.option("lines", { type: "number", default: 40, describe: "Number of trailing lines" }),
  async handler(args) {
    const text = Manager.tailLog(args.lines)
    if (!text) {
      line("No service log yet — start the service first.")
      return
    }
    process.stdout.write(text + EOL)
  },
})

const GetCommand = cmd({
  command: "get",
  describe: "Print the recorded service state",
  async handler() {
    const record = Manager.defaultDeps().readRecord()
    if (!record) {
      line("No service state recorded.")
      return
    }
    process.stdout.write(JSON.stringify(record, null, 2) + EOL)
  },
})

const SetCommand = cmd({
  command: "set <key> <value>",
  describe: "Set service configuration (port)",
  async handler(args) {
    if (String(args.key) !== "port") {
      process.stderr.write(`Unknown setting ${String(args.key)} — known: port${EOL}`)
      process.exitCode = 1
      return
    }
    const port = Number(args.value)
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      process.stderr.write(`Invalid port: ${String(args.value)}${EOL}`)
      process.exitCode = 1
      return
    }
    Manager.setConfiguredPort(port)
    line(`Service port set to ${port}. Restart the service to apply it.`)
  },
})

export const ServiceCommand = cmd({
  command: "service",
  describe: "Manage the background opencodev2 service (the server that owns sessions)",
  builder: (yargs) =>
    yargs
      .command(StartCommand)
      .command(StopCommand)
      .command(RestartCommand)
      .command(StatusCommand)
      .command(InstallCommand)
      .command(UninstallCommand)
      .command(LogsCommand)
      .command(GetCommand)
      .command(SetCommand)
      .demandCommand(1, "Specify a subcommand: start, stop, restart, status, install, uninstall, logs, get, set"),
  async handler() {},
})