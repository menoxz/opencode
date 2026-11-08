import { describe, expect, test } from "vitest"
import { stepObject, toolVerb } from "./step-identity"
import { isServerTool, serverObject, serverVerb } from "./step-mcp"

/**
 * Les outils **de serveur** (MCP) se vérifient sans DOM, comme le reste de l'identité d'outil.
 *
 * Ce que ces tests verrouillent, et pourquoi : relevé du 2026-11-08, 900+ appels `web-browser_*` et
 * `llm-memory-tool_*` affichaient « runs » suivi du nom brut, parce que le serveur ne fournit aucun
 * titre et que la table de verbes ne connaît que des noms exacts. Le nom de l'outil porte pourtant
 * les deux moitiés de la ligne.
 */
describe("step-mcp", () => {
  test("un outil sans espace de noms n'est pas un outil de serveur", () => {
    expect(isServerTool("bash")).toBe(false)
    expect(isServerTool("read")).toBe(false)
    expect(serverVerb("bash")).toBeUndefined()
    expect(serverObject("bash")).toBeUndefined()
  })

  test("le dernier segment porte le verbe quand c'est un verbe", () => {
    // Convention `<serveur>_<objet>_<verbe>` : `memory_store`, `graph_entity_search`.
    expect(serverVerb("llm-memory-tool_memory_store")).toBe("stores")
    expect(serverObject("llm-memory-tool_memory_store")).toBe("memory")
    expect(serverVerb("graph_entity_search")).toBe("searches")
    expect(serverObject("graph_entity_search")).toBe("graph entity")
  })

  test("sinon le premier segment porte le verbe, et le dernier reste l'objet", () => {
    // Convention `<serveur>_<verbe>_<objet>` : c'est le cas des outils de navigateur.
    expect(serverVerb("web-browser_evaluate_script")).toBe("evaluates")
    expect(serverObject("web-browser_evaluate_script")).toBe("script")
    expect(serverVerb("web-browser_navigate_page")).toBe("navigates")
    expect(serverObject("web-browser_navigate_page")).toBe("page")
  })

  /**
   * Le défaut attrapé en écrivant la première version : `screenshot` figurait dans la table des verbes,
   * donc `take_screenshot` se lisait « captures take » — le nom avait dévoré l'objet.
   */
  test("un nom comme screenshot ne dévore pas l'objet", () => {
    expect(serverVerb("web-browser_take_screenshot")).toBe("takes")
    expect(serverObject("web-browser_take_screenshot")).toBe("screenshot")
  })

  test("un nom sans verbe connu retombe sur l'inconnu, pas sur un mensonge", () => {
    // `todowrite` n'a ni espace de noms ni verbe : il garde le comportement d'avant.
    expect(toolVerb("todowrite")).toBe("runs")
    expect(serverVerb("agent-tools_unknown_thing")).toBeUndefined()
  })
})

describe("step-identity — outils de serveur", () => {
  test("le verbe et l'objet viennent du nom, sans titre serveur", () => {
    expect(toolVerb("web-browser_evaluate_script")).toBe("evaluates")
    // `title` vide et `input` vide : c'est exactement ce que le serveur envoie pour ces outils.
    expect(stepObject({ tool: "web-browser_evaluate_script", title: "", input: "" })).toBe("script")
  })

  test("un outil connu garde sa table exacte", () => {
    expect(toolVerb("bash")).toBe("runs")
    expect(toolVerb("grep")).toBe("searches")
    expect(stepObject({ tool: "bash", title: "bun test", input: "" })).toBe("bun test")
  })

  /**
   * Mesuré : `evaluate_script` envoyait le **corps du script** comme titre, et la ligne affichait
   * 200 caractères de code. Un titre qui ne tient pas sur une ligne courte n'est pas un titre.
   */
  test("une charge utile recopiee en titre n'est pas un objet", () => {
    const code = "() => {\n  const rail = document.querySelector('.rail')\n  return rail !== null\n}"
    expect(stepObject({ tool: "web-browser_evaluate_script", title: code, input: "" })).toBe("script")
  })

  test("un titre court reste l'objet", () => {
    expect(stepObject({ tool: "web-browser_take_snapshot", title: "snapshot", input: "" })).toBe("snapshot")
  })
})
