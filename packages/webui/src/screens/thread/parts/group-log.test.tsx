import { afterEach, describe, expect, test } from "vitest"
import { render } from "solid-js/web"
import { GroupLog } from "./GroupLog"
import { GroupsView } from "./GroupsView"
import type { GroupRow, MessageRow } from "../../../domain/groups"

/**
 * Le journal de groupe et son compositeur — les garanties du §9 de `docs/agent-groups-ux.md`.
 *
 * Ce que ces tests refusent : un journal sans `role="log"`, un message sans nom accessible, une
 * `needs answer` portée par la couleur seule, un identifiant technique dans le texte, un compositeur
 * actif sans groupe sélectionné.
 */

const row = (overrides: Partial<MessageRow> = {}): MessageRow => ({
  id: "msg_1",
  agent: "architect",
  verb: "asked",
  label: "request",
  performative: "request",
  text: "keep the payment flow idempotent",
  state: "delivered",
  at: Date.UTC(2026, 10, 27, 14, 32),
  attention: false,
  count: 1,
  ...overrides,
})

const group = (overrides: Partial<GroupRow> = {}): GroupRow => ({
  id: "grp_1",
  name: "projet",
  agents: 3,
  attention: 1,
  last: 1,
  ...overrides,
})

let dispose: (() => void) | undefined

afterEach(() => {
  dispose?.()
  dispose = undefined
  document.body.innerHTML = ""
})

function mount(jsx: () => unknown) {
  const root = document.createElement("div")
  document.body.append(root)
  dispose = render(jsx as never, root)
  return root
}

describe("group log", () => {
  test("is a polite log region with one named article per message", () => {
    const root = mount(() => <GroupLog rows={[row()]} title="projet" />)
    const log = root.querySelector('[role="log"]')
    expect(log).not.toBeNull()
    expect(log?.getAttribute("aria-live")).toBe("polite")
    expect(log?.getAttribute("aria-atomic")).toBe("false")

    const article = root.querySelector("article")
    expect(article).not.toBeNull()
    const labelledby = article?.getAttribute("aria-labelledby")
    expect(labelledby).toBeTruthy()
    const name = root.querySelector(`#${labelledby}`)?.textContent ?? ""
    expect(name).toContain("architect")
    expect(name).toContain("request")
    expect(name).toContain("14:32")
  })

  test("writes needs answer as a word, never as a colour only", () => {
    const root = mount(() => <GroupLog rows={[row({ performative: "query", label: "question", attention: true })]} title="projet" />)
    expect(root.textContent).toContain("needs answer")
  })

  test("keeps technical identifiers out of the rendered text", () => {
    const root = mount(() => <GroupLog rows={[row({ id: "grp_leak", text: "hi" })]} title="projet" />)
    expect(root.textContent ?? "").not.toMatch(/ses_|grp_|hops=|seq=/)
  })

  test("an empty log says so", () => {
    const root = mount(() => <GroupLog rows={[]} title="projet" />)
    expect(root.textContent).toContain("No messages yet.")
  })
})

describe("groups view", () => {
  const base = {
    rows: [group()],
    log: [row()],
    status: "ready" as const,
    sending: false,
    onSelect: () => {},
    onSend: () => {},
  }

  test("lists groups without any technical identifier", () => {
    const root = mount(() => <GroupsView {...base} />)
    expect(root.textContent).toContain("projet")
    expect(root.textContent).toContain("3 agents")
    expect(root.textContent).toContain("1 needs answer")
    expect(root.textContent ?? "").not.toMatch(/grp_/)
  })

  test("a group without selection shows no composer", () => {
    const root = mount(() => <GroupsView {...base} />)
    expect(root.querySelector(".group-composer")).toBeNull()
  })

  test("a selected group shows its log and a composer", () => {
    const root = mount(() => <GroupsView {...base} selected="grp_1" selectedGroup={group()} />)
    expect(root.querySelector('[role="log"]')).not.toBeNull()
    expect(root.querySelector(".group-composer")).not.toBeNull()
    const input = root.querySelector(".group-input") as HTMLInputElement
    expect(input.getAttribute("aria-label")).toBe("Message to the group")
  })

  test("a transport error is shown, never an empty list", () => {
    const root = mount(() => <GroupsView {...base} rows={[]} status="error" error="boom" />)
    expect(root.textContent).toContain("Could not read the mailbox")
    expect(root.textContent).toContain("boom")
  })
})
