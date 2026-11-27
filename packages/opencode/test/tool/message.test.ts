import { expect } from "bun:test"
import { Cause, Effect, Exit, Layer } from "effect"
import { Agent } from "@/agent/agent"
import { Session } from "@/session/session"
import { SessionStatus } from "@/session/status"
import { MessageID, type SessionID } from "@/session/schema"
import type { TaskPromptOps } from "@/tool/task"
import { Truncate } from "@/tool/truncate"
import { MessageReadTool, MessageTool } from "../../src/tool/message"
import * as Mailbox from "@/session/mailbox"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { ModelID, ProviderID } from "../../src/provider/schema"
import { testEffect } from "../lib/effect"

const ref = { providerID: ProviderID.make("test"), modelID: ModelID.make("test-model") }

const layer = Layer.mergeAll(
  Agent.defaultLayer,
  Session.defaultLayer,
  SessionStatus.defaultLayer,
  Truncate.defaultLayer,
  RuntimeFlags.layer({ experimentalAgentMessaging: true }),
)

const t = testEffect(layer)
const slow = { timeout: 60_000 }

type Sent = { sessionID: string; noReply?: boolean; steer: boolean; text: string }

function stub() {
  const sent: Sent[] = []
  const ops: TaskPromptOps = {
    cancel: () => Effect.void,
    resolvePromptParts: (template) => Effect.succeed([{ type: "text" as const, text: template }]),
    prompt: (input) =>
      Effect.sync(() => {
        const part = input.parts[0] as { text?: string; metadata?: { steer?: boolean } }
        sent.push({
          sessionID: input.sessionID,
          ...(input.noReply !== undefined ? { noReply: input.noReply } : {}),
          steer: part.metadata?.steer === true,
          text: part.text ?? "",
        })
        return {} as never
      }),
  }
  return { sent, ops }
}

const setup = Effect.gen(function* () {
  const sessions = yield* Session.Service
  const parent = yield* sessions.create({ title: "parent" })
  const user = yield* sessions.updateMessage({
    id: MessageID.ascending(),
    role: "user",
    sessionID: parent.id,
    agent: "build",
    model: ref,
    time: { created: Date.now() },
  })
  yield* sessions.updateMessage({
    id: MessageID.ascending(),
    role: "assistant",
    parentID: user.id,
    sessionID: parent.id,
    mode: "build",
    agent: "build",
    cost: 0,
    path: { cwd: "/tmp", root: "/tmp" },
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    modelID: ref.modelID,
    providerID: ref.providerID,
    time: { created: Date.now() },
  })
  const child = yield* sessions.create({ parentID: parent.id, agent: "general", title: "child" })
  return { sessions, parent, child }
})

function ctx(sessionID: SessionID, ops: TaskPromptOps) {
  return {
    sessionID,
    messageID: MessageID.ascending(),
    agent: "build",
    abort: new AbortController().signal,
    extra: { promptOps: ops },
    messages: [],
    metadata: () => Effect.void,
    ask: () => Effect.void,
  }
}

t.instance(
  "a request to an idle child wakes it without steering",
  () =>
    Effect.gen(function* () {
      const { parent, child } = yield* setup
      const tool = yield* MessageTool
      const def = yield* tool.init()
      const { sent, ops } = stub()

      const result = yield* def.execute(
        { to: child.id, performative: "request", text: "change the payment flow" },
        ctx(parent.id, ops),
      )

      expect(sent).toHaveLength(1)
      expect(sent[0].sessionID).toBe(child.id)
      expect(sent[0].noReply).toBeUndefined()
      expect(sent[0].steer).toBe(false)
      expect(sent[0].text).toContain('performative="request"')
      expect(result.output).toContain('state="delivered"')
      expect(Mailbox.inbox(child.id)).toHaveLength(1)
    }),
  slow,
)

t.instance(
  "a request to a busy child steers the running turn instead of opening one",
  () =>
    Effect.gen(function* () {
      const { parent, child } = yield* setup
      const status = yield* SessionStatus.Service
      yield* status.set(child.id, { type: "busy" })
      const tool = yield* MessageTool
      const def = yield* tool.init()
      const { sent, ops } = stub()

      yield* def.execute(
        { to: child.id, performative: "request", text: "stop using floats for money" },
        ctx(parent.id, ops),
      )

      expect(sent).toHaveLength(1)
      expect(sent[0].steer).toBe(true)
      expect(sent[0].noReply).toBe(true)
    }),
  slow,
)

t.instance(
  "an inform to an idle parent is deposited without waking it",
  () =>
    Effect.gen(function* () {
      const { parent, child } = yield* setup
      const tool = yield* MessageTool
      const def = yield* tool.init()
      const { sent, ops } = stub()

      yield* def.execute({ to: "parent", performative: "inform", text: "audit done" }, ctx(child.id, ops))

      expect(sent).toHaveLength(1)
      expect(sent[0].sessionID).toBe(parent.id)
      expect(sent[0].noReply).toBe(true)
      expect(sent[0].steer).toBe(false)
      expect(sent[0].text).toContain("sans interrompre ton travail")
    }),
  slow,
)

t.instance(
  "the same id is never delivered twice",
  () =>
    Effect.gen(function* () {
      const { parent, child } = yield* setup
      const tool = yield* MessageTool
      const def = yield* tool.init()
      const { sent, ops } = stub()
      const params = { to: child.id, performative: "request" as const, text: "hola", id: "msg_fixed" }

      yield* def.execute(params, ctx(parent.id, ops))
      const second = yield* def.execute(params, ctx(parent.id, ops))

      expect(sent).toHaveLength(1)
      expect(second.output).toContain('state="duplicate"')
      expect(Mailbox.inbox(child.id)).toHaveLength(1)
    }),
  slow,
)

t.instance(
  "refuses a receiver outside the tree",
  () =>
    Effect.gen(function* () {
      const { sessions, parent } = yield* setup
      const stranger = yield* sessions.create({ title: "stranger" })
      const tool = yield* MessageTool
      const def = yield* tool.init()
      const { ops } = stub()

      const exit = yield* Effect.exit(
        def.execute({ to: stranger.id, performative: "request", text: "hi" }, ctx(parent.id, ops)),
      )
      if (!Exit.isFailure(exit)) throw new Error("expected a refusal")
      expect(String(Cause.squash(exit.cause))).toContain("neither an agent of your tree")
    }),
  slow,
)

t.instance(
  "a group broadcasts to every member but the sender",
  () =>
    Effect.gen(function* () {
      const { parent } = yield* setup
      const sessions = yield* Session.Service
      const architect = yield* sessions.create({ parentID: parent.id, agent: "general", title: "architect" })
      const designer = yield* sessions.create({ parentID: parent.id, agent: "general", title: "designer" })
      const tool = yield* MessageTool
      const def = yield* tool.init()
      const { sent, ops } = stub()

      const created = yield* def.execute(
        { action: "group_create", name: "projet", members: [architect.id, designer.id] },
        ctx(parent.id, ops),
      )
      const groupID = /id="(grp_[^"]+)"/.exec(created.output)![1]

      yield* def.execute({ to: groupID, performative: "propose", text: "flux idempotent" }, ctx(parent.id, ops))

      expect(sent.map((item) => item.sessionID).sort()).toEqual([architect.id, designer.id].sort())
      expect(sent.every((item) => item.text.includes(`group="${groupID}"`))).toBe(true)
    }),
  slow,
)

t.instance(
  "message_read drains the mailbox and honours since",
  () =>
    Effect.gen(function* () {
      const { parent, child } = yield* setup
      const tool = yield* MessageTool
      const def = yield* tool.init()
      const readTool = yield* MessageReadTool
      const read = yield* readTool.init()
      const { ops } = stub()

      yield* def.execute({ to: child.id, performative: "inform", text: "un" }, ctx(parent.id, ops))
      yield* def.execute({ to: child.id, performative: "inform", text: "deux" }, ctx(parent.id, ops))

      const all = yield* read.execute({}, ctx(child.id, ops))
      expect(all.output).toContain("un")
      expect(all.output).toContain("deux")

      const none = yield* read.execute({ since: 999 }, ctx(child.id, ops))
      expect(none.output).toContain('<acm-inbox count="0"/>')
    }),
  slow,
)
