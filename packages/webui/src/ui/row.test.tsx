import { describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { Row } from "./row"

/**
 * `Row` — la ligne de liste, testée sur sa **structure d'accessibilité**.
 *
 * La raison de ces tests est un défaut mesuré le 2026-11-03 : la ligne portait `role="button"` et
 * contenait ses commandes, si bien que son nom accessible valait « New session 34m Delete? Confirm
 * deleting New session Cancel » — tout son contenu concaténé. Un bouton dans un bouton est invalide.
 *
 * Ce qui est donc vérifié : le geste principal est un **vrai** `<button>` (donc `Entrée`, `Espace`,
 * focus et désactivation natifs), les commandes sont **dehors**, et le conteneur ne porte ni rôle ni
 * arrêt de tabulation.
 */
function mount(node: () => unknown) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(node as () => never, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

describe("Row", () => {
  test("affiche icône, libellé, méta", () => {
    const { root, dispose } = mount(() => (
      <Row leading={<span>•</span>} label="session A" meta="2h" />
    ))
    expect(root.querySelector(".ui-row-label")?.textContent).toBe("session A")
    expect(root.querySelector(".ui-row-meta")?.textContent).toBe("2h")
    expect(root.querySelector(".ui-row-leading")?.textContent).toBe("•")
    dispose()
  })

  test("sans action, le conteneur n'est ni un bouton ni tabulable", () => {
    const { root, dispose } = mount(() => <Row label="inerte" />)
    const container = root.querySelector(".ui-row")!
    expect(container.getAttribute("role")).toBeNull()
    expect(container.getAttribute("tabindex")).toBeNull()
    // Le geste principal existe quand même, mais il est désactivé faute de `onClick`.
    expect((root.querySelector(".ui-row-main") as HTMLButtonElement).disabled).toBe(true)
    dispose()
  })

  test("avec action, le geste principal est un bouton natif, et il est nommé", () => {
    const onClick = vi.fn()
    const { root, dispose } = mount(() => <Row label="ouvrable" onClick={onClick} />)

    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    expect(main.tagName).toBe("BUTTON")
    expect(main.getAttribute("role")).toBeNull()
    expect(main.textContent).toContain("ouvrable")

    main.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    expect(onClick).toHaveBeenCalled()
    dispose()
  })

  test("les commandes sont des frères du geste, pas ses enfants", () => {
    const { root, dispose } = mount(() => (
      <Row label="avec commandes" onClick={() => {}} action={<button aria-label="Supprimer">x</button>} />
    ))

    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    const command = root.querySelector('[aria-label="Supprimer"]')

    expect(command).not.toBeNull()
    // Le point du correctif : aucune commande n'est imbriquée dans le bouton principal.
    expect(main.contains(command!)).toBe(false)
    // Donc le nom accessible du bouton ne contient pas la commande.
    expect(main.textContent).not.toContain("Supprimer")
    dispose()
  })

  test("désactivé : le bouton est désactivé, pas seulement grisé", () => {
    const onClick = vi.fn()
    const { root, dispose } = mount(() => <Row label="indispo" disabled onClick={onClick} />)
    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    expect(main.disabled).toBe(true)
    expect(root.querySelector(".ui-row")?.classList.contains("is-disabled")).toBe(true)
    dispose()
  })

  test("actif : aria-current sur le geste principal", () => {
    const { root, dispose } = mount(() => <Row label="actif" active onClick={() => {}} />)
    expect(root.querySelector(".ui-row")?.classList.contains("is-active")).toBe(true)
    expect(root.querySelector(".ui-row-main")?.getAttribute("aria-current")).toBe("true")
    dispose()
  })

  test("occupé : l'indicateur porte un nom, et la ligne porte la classe animée", () => {
    const { root, dispose } = mount(() => <Row label="en cours" busy onClick={() => {}} />)
    const status = root.querySelector('.ui-row [role="status"]')
    expect(status).not.toBeNull()
    expect(status?.getAttribute("aria-label")).toContain("en cours")
    expect(root.querySelector(".ui-row-main")?.getAttribute("aria-busy")).toBe("true")
    // Demande du 2026-11-11 : « je ne vois aucun feedback visuel ». La vague de lueur est portée par la
    // **ligne**, donc la classe doit être sur `.ui-row` et non sur le bouton.
    expect(root.querySelector(".ui-row")?.classList.contains("is-busy")).toBe(true)
    expect(root.querySelector(".ui-row .ui-spinner")).not.toBeNull()
    dispose()
  })

  test("au repos : aucune marque d'activité", () => {
    const { root, dispose } = mount(() => <Row label="au repos" onClick={() => {}} />)
    expect(root.querySelector(".ui-row")?.classList.contains("is-busy")).toBe(false)
    expect(root.querySelector(".ui-row .ui-spinner")).toBeNull()
    dispose()
  })

  test("niveau session : la classe est portée par le conteneur", () => {
    const { root, dispose } = mount(() => <Row label="niveau 1" depth={1} />)
    expect(root.querySelector(".ui-row")!.classList.contains("is-nested")).toBe(true)
    dispose()
  })

  test("une seule ligne tabulable : `tabbable={false}` retire l'arrêt de tabulation", () => {
    const { root, dispose } = mount(() => <Row label="secondaire" tabbable={false} onClick={() => {}} />)
    expect((root.querySelector(".ui-row-main") as HTMLButtonElement).tabIndex).toBe(-1)
    dispose()
  })

  test("la clé de ligne est posée sur le bouton, pour le déplacement du focus", () => {
    const { root, dispose } = mount(() => <Row label="clé" rowKey="s:42" onClick={() => {}} />)
    expect(root.querySelector("[data-row-key]")?.getAttribute("data-row-key")).toBe("s:42")
    dispose()
  })

  test("l'infobulle s'ouvre après un délai, se lie au bouton, et Échap la ferme", async () => {
    vi.useFakeTimers()
    const { root, dispose } = mount(() => (
      <Row label="session longue" onClick={() => {}} tip={<span class="probe">détail</span>} />
    ))
    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    const container = root.querySelector(".ui-row") as HTMLElement

    container.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))
    // Le délai existe pour qu'une souris qui traverse n'ouvre rien.
    expect(root.querySelector(".ui-tip")).toBeNull()

    vi.advanceTimersByTime(400)
    // L'infobulle est rendue dans `document.body` (portail) : elle ne doit pas appartenir au
    // conteneur défilant, sinon elle crée une barre horizontale dans le rail.
    const tip = document.body.querySelector(".ui-tip")
    expect(tip).not.toBeNull()
    expect(root.contains(tip)).toBe(false)
    expect(tip?.getAttribute("role")).toBe("tooltip")
    // Le lien lecteur d'écran : le bouton décrit par l'infobulle.
    expect(main.getAttribute("aria-describedby")).toBe(tip?.id)

    container.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    expect(document.body.querySelector(".ui-tip")).toBeNull()
    expect(main.getAttribute("aria-describedby")).toBeNull()

    vi.useRealTimers()
    dispose()
  })

  test("sans `tip`, aucune infobulle dessinée et le title natif reste", () => {
    const { root, dispose } = mount(() => <Row label="brut" onClick={() => {}} title="chemin brut" />)
    const main = root.querySelector(".ui-row-main") as HTMLButtonElement
    expect(main.getAttribute("title")).toBe("chemin brut")
    expect(root.querySelector(".ui-tip")).toBeNull()
    dispose()
  })

  test("le débordement est mesuré, jamais supposé", () => {
    // jsdom n'a pas de mise en page : `scrollWidth === clientWidth === 0`, donc pas de débordement.
    // Ce test fixe le **contrat** (un attribut posé par mesure), pas la valeur observée en navigateur —
    // celle-ci est relevée sur la page réelle.
    const { root, dispose } = mount(() => <Row label="court" onClick={() => {}} />)
    const label = root.querySelector(".ui-row-label")
    expect(label?.getAttribute("data-overflow")).toBe("false")
    expect(label?.querySelector(".ui-row-label-text")?.textContent).toBe("court")
    dispose()
  })
})

/**
 * L'infobulle **s'éteint sur les commandes**. Défaut relevé le 2026-11-04 : viser le bouton « … »
 * gardait la bulle de la ligne ouverte par-dessus le menu qui venait de s'ouvrir — deux panneaux pour
 * une intention. Le test monte une ligne avec `tip` et `action`, ouvre la bulle au survol du texte,
 * puis survole la queue et vérifie qu'elle a disparu **sans attendre le délai** : une bulle qui
 * s'éteint après 350 ms serait encore lue.
 */
describe("Row — infobulle et commandes", () => {
  test("survoler la queue éteint l'infobulle ouverte par la ligne", () => {
    vi.useFakeTimers()
    const { root, dispose } = mount(() => (
      <Row label="session A" tip={<span>details</span>} action={<button>…</button>} />
    ))
    const row = root.querySelector(".ui-row") as HTMLElement
    row.dispatchEvent(new MouseEvent("mouseenter"))
    vi.advanceTimersByTime(400)
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull()

    const tail = root.querySelector(".ui-row-tail") as HTMLElement
    tail.dispatchEvent(new MouseEvent("mouseenter"))
    expect(document.querySelector('[role="tooltip"]')).toBeNull()

    dispose()
    vi.useRealTimers()
  })
})

describe("Row — une seule instance de la queue", () => {
  /**
   * Défaut mesuré le 2026-11-10 dans le rail réel : `Show when={props.trailing || props.action}`
   * testait l'accesseur JSX puis `{props.action}` l'insérait, donc **deux** `SessionMenu` vivaient.
   * La première instance n'était pas dans la page, mais son `Portal` s'ajoutait au `document.body` :
   * deux menus « Confirm deleting … » empilés, dont le `pointerdown` refermait tout avant le `click`.
   * La suppression d'une session n'atteignait jamais le serveur. Ce test compte les montages.
   */
  test("l'action est montée une fois, pas une par lecture", () => {
    const mounted = vi.fn()
    function Actions() {
      mounted()
      return <button aria-label="Commandes">…</button>
    }

    const { root, dispose } = mount(() => <Row label="une seule instance" action={<Actions />} />)

    expect(mounted).toHaveBeenCalledTimes(1)
    expect(root.querySelectorAll('[aria-label="Commandes"]').length).toBe(1)
    dispose()
  })
})

describe("Row — l'infobulle se tait quand le menu de la ligne existe", () => {
  test("un panneau ouvert empêche la bulle de s'ouvrir", () => {
    vi.useFakeTimers()
    const menu = document.createElement("div")
    menu.setAttribute("role", "menu")
    document.body.appendChild(menu)

    const { root, dispose } = mount(() => <Row label="session B" tip={<span>details</span>} action={<button>…</button>} />)
    const row = root.querySelector(".ui-row") as HTMLElement
    row.dispatchEvent(new MouseEvent("mouseenter"))
    vi.advanceTimersByTime(400)
    expect(document.querySelector('[role="tooltip"]')).toBeNull()

    menu.remove()
    dispose()
    vi.useRealTimers()
  })
})
