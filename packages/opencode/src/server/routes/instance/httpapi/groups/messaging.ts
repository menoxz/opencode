import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiError, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { SessionID } from "@/session/schema"
import { Authorization } from "../middleware/authorization"
import { InstanceContextMiddleware } from "../middleware/instance-context"
import { WorkspaceRoutingMiddleware, WorkspaceRoutingQuery } from "../middleware/workspace-routing"
import { described } from "./metadata"
import * as Mailbox from "@/session/mailbox"

const root = "/session"

export const Message = Schema.Struct({
  id: Schema.String,
  source: Schema.String,
  sourceAgent: Schema.optional(Schema.String),
  receiver: Schema.String,
  performative: Schema.Literals(Mailbox.PERFORMATIVES),
  group: Schema.optional(Schema.String),
  conversation: Schema.optional(Schema.String),
  subject: Schema.optional(Schema.String),
  inReplyTo: Schema.optional(Schema.String),
  hops: Schema.Number,
  seq: Schema.Number,
  state: Schema.Literals(["queued", "delivered", "read", "answered", "expired", "failed"]),
  text: Schema.optional(Schema.String),
  created: Schema.Number,
})

export const Member = Schema.Struct({
  id: Schema.String,
  agent: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
})

export const Group = Schema.Struct({
  id: Schema.String,
  owner: Schema.String,
  name: Schema.optional(Schema.String),
  members: Schema.Array(Member),
  created: Schema.Number,
})

export const MailboxView = Schema.Struct({
  groups: Schema.Array(Group),
  messages: Schema.Array(Message),
})

export const SendPayload = Schema.Struct({
  to: Schema.optional(Schema.String).annotate({ description: "Group id, agent session id, `parent` or `children`" }),
  group: Schema.optional(Schema.String),
  performative: Schema.Literals(Mailbox.PERFORMATIVES),
  text: Schema.String,
  subject: Schema.optional(Schema.String),
})

export const SendResult = Schema.Struct({
  id: Schema.String,
  delivered: Schema.Number,
  receivers: Schema.Array(Schema.String),
})

export const MessagingApi = HttpApi.make("messaging")
  .add(
    HttpApiGroup.make("messaging")
      .add(
        HttpApiEndpoint.get("mailbox", `${root}/:sessionID/mailbox`, {
          params: { sessionID: SessionID },
          query: WorkspaceRoutingQuery,
          success: described(MailboxView, "Groups of the session and their messages"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "messaging.mailbox",
            summary: "Read the agent mailbox",
            description: "Groups the session belongs to, and the messages addressed to it, newest last.",
          }),
        ),
        HttpApiEndpoint.post("send", `${root}/:sessionID/mailbox`, {
          params: { sessionID: SessionID },
          query: WorkspaceRoutingQuery,
          payload: SendPayload,
          success: described(SendResult, "Message stored and delivered"),
          error: [HttpApiError.BadRequest],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "messaging.send",
            summary: "Send a message as the human",
            description:
              "Stores an ACM/1 message from the human into a group or to an agent, and delivers it with the same rules as the `message` tool. Posts to the mailbox collection, the same path the GET lists: a POST to `/message` collided with `session.prompt` (method already declared) and made every server fail at boot.",
          }),
        ),
      )
      .annotateMerge(OpenApi.annotations({ title: "messaging", description: "Agent messaging routes." }))
      .middleware(InstanceContextMiddleware)
      .middleware(WorkspaceRoutingMiddleware)
      .middleware(Authorization),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "opencode HttpApi",
      version: "0.0.1",
      description: "Effect HttpApi surface for instance routes.",
    }),
  )
