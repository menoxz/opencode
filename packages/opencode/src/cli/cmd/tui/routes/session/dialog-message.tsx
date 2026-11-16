import { createMemo } from "solid-js"
import { useSync } from "@tui/context/sync"
import { DialogSelect } from "@tui/ui/dialog-select"
import { useToast } from "@tui/ui/toast"
import { useSDK } from "@tui/context/sdk"
import { useRoute } from "@tui/context/route"
import * as Clipboard from "@tui/util/clipboard"
import type { PromptInfo } from "@tui/component/prompt/history"
import { strip } from "@tui/component/prompt/part"
import { buildHandoff } from "@tui/util/handoff"

export function DialogMessage(props: {
  messageID: string
  sessionID: string
  setPrompt?: (prompt: PromptInfo) => void
}) {
  const sync = useSync()
  const sdk = useSDK()
  const toast = useToast()
  const message = createMemo(() => sync.data.message[props.sessionID]?.find((x) => x.id === props.messageID))
  const route = useRoute()

  return (
    <DialogSelect
      title="Message Actions"
      options={[
        {
          title: "Revert",
          value: "session.revert",
          description: "undo messages and file changes",
          onSelect: async (dialog) => {
            const msg = message()
            if (!msg) return

            // A refusal has to be visible. Reverting the turn the run is serving
            // is refused while it is in flight (`BusyError`), and the previous
            // `void` call turned that into a silent no-op that read as "the queued
            // prompt was cancelled" when it was still going to be served.
            const result = await sdk.client.session.revert({
              sessionID: props.sessionID,
              messageID: msg.id,
            })
            if (result.error) {
              toast.show({
                variant: "error",
                message: `Revert refused: ${JSON.stringify(result.error)}`,
              })
            }

            if (props.setPrompt) {
              const parts = sync.data.part[msg.id]
              const promptInfo = parts.reduce(
                (agg, part) => {
                  if (part.type === "text") {
                    if (!part.synthetic) agg.input += part.text
                  }
                  if (part.type === "file") agg.parts.push(strip(part))
                  return agg
                },
                { input: "", parts: [] as PromptInfo["parts"] },
              )
              props.setPrompt(promptInfo)
            }

            dialog.clear()
          },
        },
        {
          title: "Copy",
          value: "message.copy",
          description: "message text to clipboard",
          onSelect: async (dialog) => {
            const msg = message()
            if (!msg) return

            const parts = sync.data.part[msg.id]
            const text = parts.reduce((agg, part) => {
              if (part.type === "text" && !part.synthetic) {
                agg += part.text
              }
              return agg
            }, "")

            await Clipboard.copy(text)
            dialog.clear()
          },
        },
        {
          title: "Fork",
          value: "session.fork",
          description: "create a new session",
          onSelect: async (dialog) => {
            const result = await sdk.client.session.fork({
              sessionID: props.sessionID,
              messageID: props.messageID,
            })
            const msg = message()
            const prompt = msg
              ? sync.data.part[msg.id].reduce(
                  (agg, part) => {
                    if (part.type === "text") {
                      if (!part.synthetic) agg.input += part.text
                    }
                    if (part.type === "file") agg.parts.push(part)
                    return agg
                  },
                  { input: "", parts: [] as PromptInfo["parts"] },
                )
              : undefined
            route.navigate({
              sessionID: result.data!.id,
              type: "session",
              prompt,
            })
            dialog.clear()
          },
        },
        {
          // Remède mesuré à l'encrassement des sessions longues : 1 166 et 2 374 parts
          // (3,2 et 5,0 Mo) sur deux sessions réelles, steps de 8 à 161 s, cinq messages
          // assistant restés ouverts. Une session neuve reçoit l'objectif, le dernier état, les
          // fichiers touchés et les todos — quelques kilo-octets au lieu de mégaoctets — et le
          // texte reste dans l'éditeur pour relecture avant envoi.
          title: "Resume in a new session",
          value: "session.handoff",
          description: "start from a clean session with the last step's context",
          onSelect: async (dialog) => {
            const messages = sync.data.message[props.sessionID] ?? []
            const partsOf = (messageID: string | undefined) =>
              messageID ? (sync.data.part[messageID] ?? []) : []
            const visibleText = (messageID: string | undefined) =>
              partsOf(messageID)
                .flatMap((part) => (part.type === "text" && !part.synthetic ? [part.text] : []))
                .join("\n")
                .trim()
            // Un tour interrompu laisse souvent une dernière demande triviale (« . », « continue »)
            // et un dernier assistant sans texte visible (uniquement des appels d'outils). On
            // remonte donc au dernier message qui porte réellement du sens, au lieu de produire une
            // reprise vide — mesuré sur la session REPRISE : demande « . » et état vide.
            const lastMeaningful = (role: "user" | "assistant") =>
              [...messages]
                .reverse()
                .filter((item) => item.role === role)
                .find((item) => visibleText(item.id).replace(/[.\s]/g, "").length >= 8)
            const lastUser = lastMeaningful("user")
            const lastAssistant = lastMeaningful("assistant")
            const tools = partsOf([...messages].reverse().find((item) => item.role === "assistant")?.id).flatMap((part) =>
              part.type === "tool"
                ? [
                    {
                      tool: part.tool,
                      status: part.state.status,
                      output: part.state.status === "completed" ? part.state.output : undefined,
                    },
                  ]
                : [],
            )
            const session = sync.data.session.find((item) => item.id === props.sessionID)
            const created = await sdk.client.session.create({
              // La session neuve doit naître dans le dossier de la session d'origine : le TUI peut
              // afficher une session d'un autre projet que l'instance courante, et sans ce champ la
              // reprise atterrissait dans le projet de l'instance (mesuré : session source dans
              // C:\jeanluc\intégrationATD, reprise créée dans le projet courant).
              directory: session?.directory,
              agent: session?.agent,
              model: session?.model
                ? {
                    providerID: session.model.providerID,
                    id: session.model.id,
                    variant: session.model.variant,
                  }
                : undefined,
            })
            if (!created.data) {
              toast.show({ variant: "error", message: "New session: creation refused" })
              return
            }
            route.navigate({
              sessionID: created.data.id,
              type: "session",
              prompt: {
                input: buildHandoff({
                  sourceID: props.sessionID,
                  sourceTitle: session?.title,
                  directory: session?.directory,
                  goal: session?.goalState?.goal,
                  lastUser: visibleText(lastUser?.id),
                  lastAssistant: visibleText(lastAssistant?.id),
                  tools,
                  files: sync.data.session_diff[props.sessionID],
                  todos: (sync.data.todo[props.sessionID] ?? []).map((todo) => ({
                    content: todo.content,
                    status: todo.status,
                  })),
                }),
                parts: [],
              },
            })
            dialog.clear()
          },
        },
      ]}
    />
  )
}
