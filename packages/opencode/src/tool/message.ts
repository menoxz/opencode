import { Effect, Schema } from "effect"
import * as Tool from "./tool"
import { Session } from "@/session/session"
import { SessionStatus } from "@/session/status"
import { SessionID } from "@/session/schema"
import type { TaskPromptOps } from "./task"
import { RuntimeFlags } from "@/effect/runtime-flags"
import * as Mailbox from "@/session/mailbox"

const PERFORMATIVES = Mailbox.PERFORMATIVES

const DESCRIPTION = [
  "Exchange a message with another agent (parent, child, or a member of a group) — norme ACM/1.",
  "",
  "`send` (default): address `to` with a performative. `to` accepts a session id, `parent`, `children`, or a group id.",
  "`request`/`query`/`propose`/`cancel` reach a busy agent at its next step (steer) and wake an idle one;",
  "`inform`/`agree`/`refuse`/`failure` never wake: they are deposited and read at the receiver's next run.",
  "Reply to a message with `in_reply_to`; the hop budget decrements on every reply and stops a conversation at 0.",
  "Group actions: `group_create` (members default to your direct children), `group_add`, `group_remove`, `group_list`.",
  "Read your own mailbox with the `message_read` tool. Bodies are bounded to 64 KiB; send a file path instead of a large payload.",
].join("\n")

export const Parameters = Schema.Struct({
  action: Schema.optional(Schema.Literals(["send", "group_create", "group_add", "group_remove", "group_list"])).annotate({
    description: "send (default) or a group administration action",
  }),
  to: Schema.optional(Schema.String).annotate({
    description: "Receiver: session id, `parent`, `children`, or a group id (grp_…)",
  }),
  performative: Schema.optional(Schema.Literals(PERFORMATIVES)).annotate({
    description: "FIPA act: request | query | propose | inform | agree | refuse | cancel | failure | not-understood",
  }),
  text: Schema.optional(Schema.String).annotate({ description: "Message body" }),
  data: Schema.optional(Schema.Unknown).annotate({ description: "Structured body (JSON), alternative to text" }),
  file: Schema.optional(Schema.String).annotate({ description: "Path or URI to an artifact instead of an inline body" }),
  subject: Schema.optional(Schema.String).annotate({ description: "Artifact concerned: path, diff, decision id" }),
  conversation: Schema.optional(Schema.String).annotate({ description: "Conversation id shared by a thread" }),
  group: Schema.optional(Schema.String).annotate({ description: "Group id the message belongs to" }),
  in_reply_to: Schema.optional(Schema.String).annotate({ description: "Id of the message being answered" }),
  reply_by: Schema.optional(Schema.String).annotate({ description: "ISO deadline for an answer" }),
  hops: Schema.optional(Schema.Number).annotate({ description: `Remaining exchanges, default ${Mailbox.MAX_HOPS}` }),
  optional: Schema.optional(Schema.Boolean).annotate({ description: "An answer is optional (silence means refusal)" }),
  id: Schema.optional(Schema.String).annotate({ description: "Reuse an id to retry a send without duplicating it" }),
  members: Schema.optional(Schema.Array(Schema.String)).annotate({ description: "group_create/group_add: session ids" }),
  name: Schema.optional(Schema.String).annotate({ description: "group_create: human name" }),
})


export const MessageTool = Tool.define<typeof Parameters, { id: string; deliveries: number }, Session.Service | SessionStatus.Service | RuntimeFlags.Service>(
  "message",
  Effect.gen(function* () {
    const sessions = yield* Session.Service
    const status = yield* SessionStatus.Service
    const flags = yield* RuntimeFlags.Service

    const ops = (ctx: Tool.Context) => (ctx.extra?.promptOps as TaskPromptOps | undefined) ?? undefined

    const deliverOne = (input: {
      target: string
      envelope: Mailbox.Envelope
      ctx: Tool.Context
      promptOps: NonNullable<ReturnType<typeof ops>>
    }) =>
      Effect.gen(function* () {
        const target = SessionID.make(input.target)
        const info = yield* sessions.get(target).pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (!info) return { receiver: input.target, state: "failed" as const, reason: "unknown session" }

        const busy = (yield* status.get(target)).type !== "idle"
        const call = Mailbox.wakes(input.envelope.performative)
        const wake = call && !busy
        const text = Mailbox.render(input.envelope)

        yield* input.promptOps.prompt({
          sessionID: target,
          ...(info.agent ? { agent: info.agent } : {}),
          parts: [
            {
              type: "text" as const,
              text,
              synthetic: true,
              metadata: {
                ...(call && busy ? { steer: true } : {}),
                ...(wake ? {} : { acm_notification: true }),
                acm: {
                  id: input.envelope.id,
                  performative: input.envelope.performative,
                  source: input.envelope.source,
                  ...(input.envelope.conversation ? { conversation: input.envelope.conversation } : {}),
                  ...(input.envelope.group ? { group: input.envelope.group } : {}),
                },
              },
            },
          ],
          ...(wake ? {} : { noReply: true }),
        })

        return { receiver: input.target, state: "delivered" as const, reason: wake ? "woke" : busy ? "steered" : "deposited" }
      })

    const resolve = (ctx: Tool.Context, to: string) =>
      Effect.gen(function* () {
        const self = yield* sessions.get(ctx.sessionID)
        if (to === "parent") return self.parentID ? { receivers: [self.parentID], group: undefined } : undefined
        if (to === "children") {
          const kids = yield* sessions.children(ctx.sessionID)
          return kids.length > 0 ? { receivers: kids.map((kid) => kid.id), group: undefined } : undefined
        }
        if (to.startsWith("grp_")) {
          const found = Mailbox.group(to)
          if (!found || !Mailbox.isMember(to, ctx.sessionID)) return undefined
          return { receivers: found.members.filter((member) => member !== ctx.sessionID), group: to }
        }
        // Un agent explicite : parent, enfant direct, ou co-membre d'un groupe.
        const direct =
          self.parentID === to || (yield* sessions.children(ctx.sessionID)).some((kid) => kid.id === to)
        const shared = Mailbox.groupsOf(ctx.sessionID).some((group) => Mailbox.isMember(group.id, to))
        return direct || shared ? { receivers: [to], group: undefined } : undefined
      })

    const send = (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
      Effect.gen(function* () {
        const promptOps = ops(ctx)
        if (!promptOps) return yield* Effect.fail(new Error("Agent messaging needs a prompting runtime: no prompt ops."))
        const to = params.to?.trim()
        if (!to) return yield* Effect.fail(new Error("`to` is required for a message"))
        const performative = (params.performative ?? "request") as Mailbox.Performative
        const resolved = yield* resolve(ctx, to)
        if (!resolved) return yield* Effect.fail(new Error(`Refused: ${to} is neither an agent of your tree nor a member of your groups.`))
        if (resolved.receivers.length === 0) return yield* Effect.fail(new Error(`Refused: ${to} has no other member.`))
        if (resolved.receivers.length > 8) return yield* Effect.fail(new Error("Refused: at most 8 receivers per message."))

        yield* ctx.ask({
          permission: "message",
          patterns: [to],
          always: ["*"],
          metadata: { description: `agent message (${performative}) → ${to}`, performative },
        })

        const parts: Mailbox.Part[] = []
        if (params.text?.trim()) parts.push({ kind: "text", text: params.text })
        if (params.data !== undefined) parts.push({ kind: "data", data: params.data })
        if (params.file?.trim()) parts.push({ kind: "file", path: params.file })
        if (parts.length === 0) parts.push({ kind: "text", text: `(${performative})` })

        const id = params.id?.trim() || `msg_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`
        if (Mailbox.seen(id, ctx.sessionID))
          return { title: `message ${id}`, metadata: { id, deliveries: 0 }, output: `<message id="${id}" state="duplicate"/>` }

        if (Mailbox.sentInLastMinute(ctx.sessionID) >= Mailbox.RATE_PER_MINUTE)
          return yield* Effect.fail(new Error(`Refused: rate limit ${Mailbox.RATE_PER_MINUTE}/min reached.`))

        const previous = params.in_reply_to ? Mailbox.find(params.in_reply_to) : undefined
        const hops = previous ? previous.hops - 1 : (params.hops ?? Mailbox.MAX_HOPS)
        if (hops < 0)
          return yield* Effect.fail(
            new Error("Refused: hop budget exhausted for this conversation — stop the exchange and report to the human."),
          )

        const conversation = params.conversation ?? previous?.conversation ?? `conv_${id.slice(4)}`
        if (Mailbox.conversationSize(conversation) >= Mailbox.CONVERSATION_BUDGET)
          return yield* Effect.fail(new Error(`Refused: conversation ${conversation} reached its budget.`))

        const envelope: Mailbox.Envelope = {
          id,
          source: ctx.sessionID,
          performative,
          conversation,
          ...(resolved.group ? { group: resolved.group } : params.group ? { group: params.group } : {}),
          ...(params.subject ? { subject: params.subject } : {}),
          ...(params.in_reply_to ? { inReplyTo: params.in_reply_to } : {}),
          ...(params.reply_by ? { replyBy: Date.parse(params.reply_by) } : {}),
          hops,
          parts,
        }

        const errors = Mailbox.validate(envelope)
        if (errors.length > 0) return yield* Effect.fail(new Error(`Invalid message: ${errors.join("; ")}`))

        const seq = Mailbox.nextSeq()
        const queued = Mailbox.store(envelope, resolved.receivers, seq)

        const outcomes = yield* Effect.forEach(queued, (delivery) =>
          deliverOne({ target: delivery.receiver, envelope, ctx, promptOps }).pipe(
            Effect.catch((error: unknown) =>
              Effect.succeed({ receiver: delivery.receiver, state: "failed" as const, reason: String(error) }),
            ),
          ),
        )
        for (const outcome of outcomes) Mailbox.mark(id, outcome.receiver, outcome.state as Mailbox.State, outcome.reason)
        Mailbox.mark(id, ctx.sessionID, "queued", "sent")

        const delivered = outcomes.filter((outcome) => outcome.state === "delivered").length
        return {
          title: `${performative} → ${to}`,
          metadata: { id, deliveries: delivered },
          output: [
            `<message id="${id}" performative="${performative}" state="${delivered > 0 ? "delivered" : "failed"}" receivers="${outcomes.length}" seq="${seq}" conversation="${conversation}" hops="${hops}"/>`,
            ...outcomes.map(
              (outcome) => `<delivery to="${outcome.receiver}" state="${outcome.state}"${outcome.reason ? ` reason="${outcome.reason}"` : ""}/>`,
            ),
            performative === "query" && delivered > 0
              ? "<guidance>The receiver was asked; its answer arrives as an AC M `inform` in your mailbox. Do not poll: continue your work, or end your turn if you cannot proceed.</guidance>"
              : "",
          ]
            .filter(Boolean)
            .join("\n"),
        }
      })

    const groupAction = (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
      Effect.gen(function* () {
        if (params.action === "group_create") {
          const kids = yield* sessions.children(ctx.sessionID)
          const members = params.members && params.members.length > 0 ? params.members : kids.map((kid) => kid.id)
          const group = Mailbox.createGroup({ owner: ctx.sessionID, members, name: params.name })
          return {
            title: `group ${group.id}`,
            metadata: { id: group.id, deliveries: 0 },
            output: `<group id="${group.id}" owner="${group.owner}" members="${group.members.length}">${group.members.join(" ")}</group>`,
          }
        }
        if (params.action === "group_list") {
          const groups = Mailbox.groupsOf(ctx.sessionID)
          return {
            title: `${groups.length} group(s)`,
            metadata: { id: "", deliveries: 0 },
            output: [
              `<groups count="${groups.length}">`,
              ...groups.map(
                (group) =>
                  `<group id="${group.id}" owner="${group.owner}" name="${group.name ?? ""}">${group.members.join(" ")}</group>`,
              ),
              "</groups>",
            ].join("\n"),
          }
        }

        const groupID = params.group?.trim() ?? params.to?.trim()
        if (!groupID || !groupID.startsWith("grp_")) return yield* Effect.fail(new Error("`group` is required"))
        const found = Mailbox.group(groupID)
        if (!found) return yield* Effect.fail(new Error(`Unknown group: ${groupID}`))
        if (found.owner !== ctx.sessionID) return yield* Effect.fail(new Error("Only the group owner may change its members."))
        if (params.action === "group_add") {
          const members = params.members ?? []
          if (members.length === 0) return yield* Effect.fail(new Error("`members` is required"))
          Mailbox.addMembers(groupID, members)
        }
        if (params.action === "group_remove") {
          for (const member of params.members ?? []) Mailbox.removeMember(groupID, member)
        }
        return {
          title: `group ${groupID}`,
          metadata: { id: groupID, deliveries: 0 },
          output: `<group id="${groupID}" members="${Mailbox.membersOf(groupID).length}">${Mailbox.membersOf(groupID).join(" ")}</group>`,
        }
      })

    return {
      description: DESCRIPTION,
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        Effect.gen(function* () {
          if (!flags.experimentalAgentMessaging)
            return yield* Effect.fail(
              new Error("Agent messaging is disabled. Set OPENCODE_EXPERIMENTAL_AGENT_MESSAGING=true to opt in."),
            )
          const action = params.action ?? "send"
          if (action === "send") return yield* send(params, ctx)
          return yield* groupAction(params, ctx)
        }).pipe(Effect.orDie),
    }
  }),
)

// ── lecture de sa propre boîte ────────────────────────────────────────

export const ReadParameters = Schema.Struct({
  since: Schema.optional(Schema.Number).annotate({ description: "Only messages with a sequence number above this" }),
  limit: Schema.optional(Schema.Number).annotate({ description: "At most this many messages (default 20, max 50)" }),
  conversation: Schema.optional(Schema.String).annotate({ description: "Restrict to one conversation" }),
})

const READ_DESCRIPTION = [
  "Read your own ACM mailbox and mark what it returns as read.",
  "Unread messages arrive on their own at the start of your next run: use this tool to catch up on a group after an idle period,",
  "or to re-read a conversation with `since`.",
].join("\n")

export const MessageReadTool = Tool.define<typeof ReadParameters, { count: number }, Session.Service | RuntimeFlags.Service>(
  "message_read",
  Effect.gen(function* () {
    const flags = yield* RuntimeFlags.Service
    return {
      description: READ_DESCRIPTION,
      parameters: ReadParameters,
      execute: (params: Schema.Schema.Type<typeof ReadParameters>, ctx: Tool.Context) =>
        Effect.gen(function* () {
          if (!flags.experimentalAgentMessaging)
            return yield* Effect.fail(
              new Error("Agent messaging is disabled. Set OPENCODE_EXPERIMENTAL_AGENT_MESSAGING=true to opt in."),
            )
          const limit = Math.min(Math.max(params.limit ?? 20, 1), 50)
          const messages = Mailbox.drain(ctx.sessionID, Math.max(limit, 50)).filter(
            (message) => params.conversation === undefined || message.conversation === params.conversation,
          )
          const selected = messages
            .filter((message) => params.since === undefined || message.seq > params.since)
            .slice(0, limit)
          return {
            title: `${selected.length} message(s)`,
            metadata: { count: selected.length },
            output: selected.length
              ? selected.map((message) => Mailbox.render(message, { seq: message.seq, state: message.state })).join("\n")
              : `<acm-inbox count="0"/>`,
          }
        }).pipe(Effect.orDie),
    }
  }),
)
