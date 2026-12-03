import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/unstable/httpapi"
import { InstanceHttpApi } from "../api"
import { Session } from "@/session/session"
import { SessionStatus } from "@/session/status"
import { SessionPrompt } from "@/session/prompt"
import * as Mailbox from "@/session/mailbox"
import { deliver } from "@/session/mailbox-delivery"
import { resolveMessageTarget } from "@/session/message-target"

const textOf = (parts: readonly Mailbox.Part[]) =>
  parts
    .filter((part) => part.kind === "text")
    .map((part) => (part.kind === "text" ? part.text : ""))
    .join("\n")

const state = (value: Mailbox.State) => value

export const messagingHandlers = HttpApiBuilder.group(InstanceHttpApi, "messaging", (handlers) =>
  Effect.gen(function* () {
    const prompt = yield* SessionPrompt.Service
    const status = yield* SessionStatus.Service
    const sessions = yield* Session.Service

    /** Nom d'agent et titre d'une session, pour que l'UI n'affiche jamais un identifiant. */
    const member = Effect.fn("MessagingHttpApi.member")(function* (id: string) {
      const info = yield* sessions
        .get(id as never)
        .pipe(Effect.catch(() => Effect.succeed(undefined)))
      return {
        id,
        ...(info?.agent ? { agent: info.agent } : {}),
        ...(info?.title ? { title: info.title } : {}),
      }
    })

    const mailbox = Effect.fn("MessagingHttpApi.mailbox")(function* (ctx: { params: { sessionID: string } }) {
      const stored = yield* Effect.sync(() => Mailbox.inbox(ctx.params.sessionID, { limit: 100 }))
      const groups = yield* Effect.forEach(
        Mailbox.groupsOf(ctx.params.sessionID),
        (group) =>
          Effect.gen(function* () {
            const members = yield* Effect.forEach(group.members, (id) => member(id), { concurrency: 4 })
            return { id: group.id, owner: group.owner, name: group.name, created: group.created, members }
          }),
        { concurrency: 2 },
      )
      const agents = new Map<string, string | undefined>()
      for (const id of new Set(stored.map((message) => message.source))) {
        const info = yield* member(id)
        agents.set(id, info.agent)
      }
      return {
        groups,
        messages: stored.map((message) => ({
          id: message.id,
          source: message.source,
          ...(agents.get(message.source) ? { sourceAgent: agents.get(message.source) } : {}),
          receiver: message.receiver,
          performative: message.performative,
          ...(message.group ? { group: message.group } : {}),
          ...(message.conversation ? { conversation: message.conversation } : {}),
          ...(message.subject ? { subject: message.subject } : {}),
          ...(message.inReplyTo ? { inReplyTo: message.inReplyTo } : {}),
          hops: message.hops,
          seq: message.seq,
          state: state(message.state),
          ...(textOf(message.parts) ? { text: textOf(message.parts) } : {}),
          created: message.created,
        })),
      }
    })

    const send = Effect.fn("MessagingHttpApi.send")(function* (ctx: {
      params: { sessionID: string }
      payload: { to?: string; group?: string; performative: Mailbox.Performative; text: string; subject?: string }
    }) {
      const source = ctx.params.sessionID
      const target = ctx.payload.group ?? ctx.payload.to ?? "parent"

      // Même règle que l'outil `message` : une destination est le parent, un enfant, ou un co-membre
      // d'un groupe — jamais un mot-clé ni un identifiant arbitraire. Sans cela, `to:"parent"` depuis
      // une session racine était stocké pour un destinataire nommé « parent » (mesuré le 2026-12-03).
      const self = yield* sessions.get(source as never).pipe(Effect.catch(() => Effect.succeed(undefined)))
      const children = yield* sessions.children(source as never).pipe(Effect.catch(() => Effect.succeed([])))
      const groups = [...Mailbox.groupsOf(source)]
      if (target.startsWith("grp_")) {
        const named = Mailbox.group(target)
        if (named && !groups.some((group) => group.id === named.id)) groups.push(named)
      }
      const resolved = resolveMessageTarget({
        source,
        target,
        parentID: self?.parentID ?? undefined,
        children: children.map((child) => child.id),
        groups,
      })
      if (!resolved) return yield* Effect.fail(new HttpApiError.BadRequest({}))
      const receivers = resolved.receivers

      const id = `msg_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`
      const envelope: Mailbox.Envelope = {
        id,
        source,
        performative: ctx.payload.performative,
        conversation: `conv_${id.slice(4)}`,
        hops: Mailbox.MAX_HOPS,
        parts: [{ kind: "text", text: ctx.payload.text }],
        ...(resolved.group ? { group: resolved.group } : {}),
        ...(ctx.payload.subject ? { subject: ctx.payload.subject } : {}),
      }
      const errors = Mailbox.validate(envelope)
      if (errors.length > 0) return yield* Effect.fail(new HttpApiError.BadRequest({}))

      const seq = Mailbox.nextSeq()
      Mailbox.store(envelope, receivers, seq)
      const outcomes = yield* deliver(
        {
          prompt: (input) => prompt.prompt(input).pipe(Effect.catch(() => Effect.succeed(undefined))),
          status: { get: (sessionID) => status.get(sessionID) },
          sessions: { get: (sessionID) => sessions.get(sessionID) },
        },
        envelope,
        receivers,
      )
      for (const outcome of outcomes) Mailbox.mark(id, outcome.receiver, outcome.state, outcome.reason)

      return {
        id,
        delivered: outcomes.filter((outcome) => outcome.state === "delivered").length,
        receivers: outcomes.map((outcome) => outcome.receiver),
      }
    })

    return handlers.handle("mailbox", mailbox).handle("send", send)
  }),
)
