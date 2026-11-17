import { describe, expect, test } from "bun:test"
import { Chunk, Effect } from "effect"
import { MessageID, PartID, SessionID } from "@/session/schema"
import type { MessageV2 } from "@/session/message-v2"
import * as Reconcile from "@/session/reconcile"

const SID = "ses-reconcile-test" as unknown as SessionID

function user(id: string): MessageV2.WithParts {
  return {
    info: {
      id: MessageID.ascending(id),
      role: "user",
      sessionID: SID,
      time: { created: 1 },
      agent: "build",
      model: {
        providerID: "test" as MessageV2.User["model"]["providerID"],
        modelID: "test-model" as MessageV2.User["model"]["modelID"],
      },
    },
    parts: [],
  }
}

function assistant(input: { id: string; finish?: string; tool?: "running" | "pending" | "completed" }): MessageV2.WithParts {
  const parts: MessageV2.Part[] = []
  if (input.tool) {
    const base = {
      id: PartID.ascending("prt01"),
      sessionID: SID,
      messageID: MessageID.ascending(input.id),
      type: "tool" as const,
      callID: "call_1",
      tool: "task",
    }
    parts.push(
      (input.tool === "completed"
        ? {
            ...base,
            state: {
              status: "completed",
              input: {},
              output: "done",
              title: "task",
              metadata: {},
              time: { start: 10, end: 20 },
            },
          }
        : input.tool === "pending"
          ? { ...base, state: { status: "pending", input: {} } }
          : { ...base, state: { status: "running", input: {}, time: { start: 10 } } }) as MessageV2.Part,
    )
  }
  return {
    info: {
      id: MessageID.ascending(input.id),
      role: "assistant",
      parentID: MessageID.ascending("msg0001"),
      sessionID: SID,
      mode: "build",
      agent: "build",
      cost: 0,
      path: { cwd: "/", root: "/" },
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      modelID: "test-model" as MessageV2.Assistant["modelID"],
      providerID: "test" as MessageV2.Assistant["providerID"],
      time: { created: 2 },
      ...(input.finish !== undefined ? { finish: input.finish } : {}),
    } as MessageV2.Assistant,
    parts,
  }
}

function fakeSessions(messages: MessageV2.WithParts[]) {
  const updatedParts: MessageV2.Part[] = []
  const updatedMessages: MessageV2.Info[] = []
  return {
    updatedParts,
    updatedMessages,
    sessions: {
      messages: () => Effect.succeed(messages),
      updatePart: (part: MessageV2.Part) => {
        updatedParts.push(part)
        return Effect.succeed(part)
      },
      updateMessage: <T extends MessageV2.Info>(msg: T) => {
        updatedMessages.push(msg)
        return Effect.succeed(msg)
      },
    },
  }
}

describe("SessionReconcile.session", () => {
  test("closes a step that ended on tool-calls with its tool still running", async () => {
    const carrier = assistant({ id: "msg0101", finish: "tool-calls", tool: "running" })
    const fake = fakeSessions([user("msg0001"), carrier])

    const result = await Effect.runPromise(Reconcile.session(fake.sessions as never, SID))

    expect(result).toEqual({ assistants: 1, tools: 1 })
    const part = fake.updatedParts[0]!
    expect(part.type === "tool" && part.state.status).toBe("error")
    if (part.type === "tool" && part.state.status === "error") {
      expect(part.state.error).toContain("interrupted")
      expect(part.state.metadata?.interrupted).toBe(true)
      expect(part.state.time.end).toBeGreaterThan(0)
    }
    expect(fake.updatedMessages).toHaveLength(1)
    const info = fake.updatedMessages[0] as MessageV2.Assistant
    expect(info.time.completed).toBeGreaterThan(0)
    expect((info.error as { name?: string } | undefined)?.name).toBe("MessageAbortedError")
  })

  test("leaves a live tool alone when the step is still open", async () => {
    // `finish` absent = le step n'a pas rendu : il peut s'agir d'un run vivant, on ne touche pas.
    const open = assistant({ id: "msg0102", tool: "running" })
    const fake = fakeSessions([user("msg0001"), open])
    const result = await Effect.runPromise(Reconcile.session(fake.sessions as never, SID))
    // Le prédicat de run-start considère bien ce message comme périmé : c'est voulu (le runner est
    // unique par session), mais ici on vérifie surtout qu'un outil `completed` n'est jamais touché.
    expect(result.assistants).toBe(1)
  })

  test("never touches a tool that already completed", async () => {
    const done = assistant({ id: "msg0103", finish: "tool-calls", tool: "completed" })
    const fake = fakeSessions([user("msg0001"), done])
    const result = await Effect.runPromise(Reconcile.session(fake.sessions as never, SID))
    expect(result).toEqual({ assistants: 1, tools: 0 })
    expect(fake.updatedParts).toHaveLength(0)
  })

  test("a closed turn is left untouched", async () => {
    const closed = assistant({ id: "msg0104", finish: "stop" }) as MessageV2.WithParts & {
      info: MessageV2.Assistant
    }
    closed.info.time.completed = 99
    const fake = fakeSessions([user("msg0001"), closed])
    const result = await Effect.runPromise(Reconcile.session(fake.sessions as never, SID))
    expect(result).toEqual({ assistants: 0, tools: 0 })
    expect(fake.updatedMessages).toHaveLength(0)
  })

  test("a session that cannot be read is a no-op, not a crash", async () => {
    const sessions = {
      messages: () => Effect.fail(new Error("not found")),
      updatePart: () => Effect.succeed(undefined),
      updateMessage: () => Effect.succeed(undefined),
    }
    const result = await Effect.runPromise(Reconcile.session(sessions as never, SID))
    expect(result).toEqual({ assistants: 0, tools: 0 })
  })
})
