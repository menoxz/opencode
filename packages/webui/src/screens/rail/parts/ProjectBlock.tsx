import { For, Show, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"
import { collapsedMeta, formatAgo, isCollapsed, moreLabel, SESSION_RANGES, sliceSessions, type ProjectGroup, type SessionRange } from "../model"
import type { SessionEntry } from "../model"
import { RenameField } from "./RenameField"
import { RowMenu } from "./RowMenu"
import { SessionMenu } from "./SessionMenu"
import { SessionTip } from "./SessionTip"
import type { MenuItem } from "../../../ui/menu"

/**
 * `ProjectBlock` — un projet, ses sessions, ses commandes, et le résumé « Show N more sessions ».
 *
 * **Ce que la ligne porte maintenant** (2026-11-03), et pourquoi :
 *  - un projet expose **« Restreindre à ce dossier »** (filtre le rail sur son arborescence) et
 *    **« Copier le chemin »**. Les deux ne sont affichés que si le serveur donne un dossier : une
 *    action qui copierait `""` ou qui filtrerait sur rien serait un bouton mort ;
 *  - une session expose **renommer**, **copier l'identifiant** (le lien `#/s/<id>` se partage) et
 *    **supprimer**. La suppression est en **deux temps** : le premier clic arme, le second exécute.
 *    C'est une écriture destructive, elle ne doit pas partir d'un survol mal placé ;
 *  - une session **occupée** (`/session/status`) montre l'indicateur d'activité et refuse le
 *    renommage et la suppression : deux écritures concurrentes sur la même session n'ont pas de sens.
 *
 * Les commandes sont dans le créneau `action` de `ui/Row`, révélé au survol **et au focus clavier**.
 * Elles ne changent jamais la hauteur de la ligne : leur place est réservée en opacité.
 */
export function ProjectBlock(props: {
  group: ProjectGroup
  activeProjectId?: string
  activeSessionId?: string
  openIds: readonly string[]
  /** Projets repliés explicitement : prioritaire sur « l'actif est ouvert ». */
  closedIds: readonly string[]
  expanded: boolean
  now: number
  tabbable: (key: string) => boolean
  onToggleProject: (id: string) => void
  onSelectSession: (id: string) => void
  onShowMore: (id: string) => void
  onShowLess: (id: string) => void
  onNewSession: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
  onCopy: (value: string, label: string) => void
  onScope: (path: string) => void
  /** Retirer ce dossier du rail. Le serveur n'est pas touché : le dossier reste dans `#/archived`. */
  onArchive: (id: string) => void
  /** La fenêtre temporelle en vigueur — l'entrée active du menu le dit, et elle s'applique à tous les dossiers. */
  range: SessionRange
  onRange: (value: SessionRange) => void
}) {
  const [renamingId, setRenamingId] = createSignal<string>()
  const [confirmingId, setConfirmingId] = createSignal<string>()

  /**
   * Un dossier **sans session ne se déplie pas** (2026-11-04). Il n'y a rien à révéler : déplier
   * n'affichait qu'une ligne vide, et le clic laissait croire à un contenu qui n'existe pas. Deux
   * chemins sont fermés — l'état est forcé à « replié », et le clic ne bascule plus — parce qu'un
   * dossier peut perdre sa dernière session alors qu'il était ouvert.
   */
  const hasSessions = () => props.group.sessions.length > 0
  const collapsed = () => !hasSessions() || isCollapsed(props.group, props.activeProjectId, props.openIds, props.closedIds)
  const slice = () => sliceSessions(props.group, props.expanded, props.activeSessionId)
  const projectKey = () => `p:${props.group.id}`
  const label = () => moreLabel(props.group.sessions.length - slice().shown.length, props.expanded)

  /**
   * Le dossier n'est **pas** marqué actif quand une de ses sessions l'est (2026-11-04).
   *
   * `activeProjectId` dérive de la session active : sélectionner une session allumait donc aussi le
   * dossier qui la contient. Deux fonds à 7 % pour une seule sélection, et une ligne de dossier qui
   * garde un effet de focus alors que le focus est ailleurs. La sélection appartient à la ligne qu'on a
   * cliquée ; le dossier ne s'allume que s'il est l'espace de travail actif **sans** session ouverte.
   */
  const folderSelected = () =>
    props.group.id === props.activeProjectId &&
    !props.group.sessions.some((session) => session.id === props.activeSessionId)

  const projectActions = () => {
    // `Show` ne rétrécit pas le type de `props.group.path` : on lit une valeur sûre, et c'est elle
    // que les rappels capturent. Un chemin vide ne produit aucune commande, pas un bouton mort.
    const path = () => props.group.path ?? ""

    const items = (): MenuItem[] => {
      const list: MenuItem[] = []
      if (path()) {
        list.push({ icon: "folder-plus", label: `Scope to ${props.group.name}`, onSelect: () => props.onScope(path()) })
        list.push({ icon: "copy", label: "Copy path", onSelect: () => props.onCopy(path(), "Path copied") })
      }
      /**
       * Archiver n'est pas supprimer : la commande est disponible même sans chemin connu, et elle ne
       * demande pas de confirmation — le dossier quitte le rail mais reste dans `#/archived`, où il se
       * restaure ou se purge. Une boîte de dialogue pour un geste réversible est du bruit.
       */
      list.push({ icon: "archive", label: `Archive ${props.group.name}`, onSelect: () => props.onArchive(props.group.id) })

      /**
       * La fenêtre temporelle (demande du 2026-11-08). Elle vit sur le menu d'un dossier parce que
       * c'est là qu'on remarque qu'une session manque — mais elle s'applique à **tous** les dossiers :
       * un filtre par dossier multiplierait les états et rendrait les listes incomparables.
       *
       * L'entrée active est marquée d'une coche : sans elle, quatre commandes identiques au passé ne
       * disent pas laquelle est en vigueur, et l'utilisateur ne peut pas revenir à « All time ».
       */
      for (const option of SESSION_RANGES) {
        const active = option.value === props.range
        list.push({
          icon: "clock",
          label: active ? `${option.label} ✓` : option.label,
          onSelect: () => props.onRange(option.value),
        })
      }

      return list
    }

    return <RowMenu label={`Actions for ${props.group.name}`} items={items()} />
  }

  /** Les commandes d'une session vivent dans un menu, pas sur la ligne — voir `SessionMenu`. */
  const sessionActions = (session: SessionEntry) => (
    <SessionMenu
      session={session}
      confirming={confirmingId() === session.id}
      onConfirm={setConfirmingId}
      onRename={setRenamingId}
      onDelete={props.onDelete}
      onCopy={props.onCopy}
    />
  )

  /**
   * L'icône de tête d'un dossier **change au survol** : le dossier cède la place à un triangle de
   * pli, pointe à droite quand le projet est replié, vers le bas quand il est ouvert.
   *
   * Deux raisons, mesurées à l'usage : au repos, un dossier dit « ceci est un projet » — c'est
   * l'information dominante d'une colonne de navigation ; au survol, on est en train de viser cette
   * ligne pour l'ouvrir, et c'est le **sens du pli** qui devient l'information utile. Le remplacement
   * se fait en CSS (`:hover` et `:focus-within`) pour que le clavier voie exactement la même chose,
   * et la rotation est animée : un chevron qui pivote se lit comme un mouvement, un chevron qui
   * change de forme apparaîtrait d'un coup.
   */
  const leading = () => (
    <span class="rail-disclose" classList={{ "is-open": !collapsed(), "is-static": !hasSessions() }}>
      <span class="rail-disclose-folder">
        <Icon name="folder" />
      </span>
      <Show when={hasSessions()}>
        <span class="rail-disclose-caret">
          <Icon name="caret" />
        </span>
      </Show>
    </span>
  )

  return (
    <div class="rail-group">
      <Row
        leading={leading()}
        label={props.group.name}
        meta={collapsedMeta(props.group, collapsed(), props.now)}
        active={folderSelected()}
        expanded={!collapsed()}
        rowKey={projectKey()}
        tabbable={props.tabbable(projectKey())}
        tip={<span>{props.group.path || props.group.name}</span>}
        action={projectActions()}
        onClick={(event) => {
          // Un dossier vide ne bascule rien, mais il **perd le focus** comme les autres : sortir avant
          // le `blur` laissait `:focus-within` allumé sur la ligne, donc le bouton « … » restait visible
          // au repos après un clic, alors que le survol était terminé (constaté le 2026-11-04).
          if (hasSessions()) props.onToggleProject(props.group.id)
          /**
           * Un clic pointeur ne doit pas laisser la ligne en focus : le dossier se replie, et la
           * ligne continuait d'afficher l'anneau de focus et la flèche de survol sur un groupe qu'on
           * venait de fermer. Relevé le 2026-11-03 : `document.activeElement` restait le bouton.
           *
           * `detail > 0` est ce qui sépare les deux gestes : un clic souris arrive avec un numéro de
           * clic, une activation clavier (Entrée, Espace) arrive avec `0`. Au clavier on **garde** le
           * focus — le retirer ferait repartir la tabulation du début du document, et l'utilisateur
           * perdrait la ligne qu'il vient de plier.
           */
          if (event.detail > 0) (event.currentTarget as HTMLElement | null)?.blur()
        }}
      />

      {/* Un dossier sans session n'affiche **rien** quand on le déplie (2026-11-04). La ligne
          « no session yet — Start one » occupait une dizaine de lignes de rail pour dire une évidence —
          elle est déjà dite par le nom du dossier et par son compte de sessions. La commande qui
          créait la session reste sur le menu « … » du dossier, donc rien n'est perdu. */}
      <Show when={!collapsed() && props.group.sessions.length > 0}>
          <div class="rail-sessions" role="group" aria-label={props.group.name}>
            <For each={slice().shown}>
              {(session: SessionEntry) => (
                <Show
                  when={renamingId() === session.id}
                  fallback={
                    <Row
                      depth={1}
                      label={session.title}
                      meta={formatAgo(props.now, session.updatedAt)}
                      busy={session.busy}
                      active={session.id === props.activeSessionId}
                      rowKey={`s:${session.id}`}
                      tabbable={props.tabbable(`s:${session.id}`)}
                      // Pas de `title` natif : l'infobulle dessinée le remplace, et deux bulles
                      // superposées (native + dessinée) sont pires qu'aucune.
                      tip={<SessionTip session={session} now={props.now} />}
                      action={sessionActions(session)}
                      onClick={() => props.onSelectSession(session.id)}
                    />
                  }
                >
                  <RenameField
                    value={session.title}
                    onCommit={(title) => {
                      setRenamingId()
                      props.onRename(session.id, title)
                    }}
                    onCancel={() => setRenamingId()}
                  />
                </Show>
              )}
            </For>

            <Show when={label()}>
              <button
                class="rail-more"
                aria-expanded={props.expanded ? "true" : "false"}
                onClick={() => (props.expanded ? props.onShowLess(props.group.id) : props.onShowMore(props.group.id))}
              >
                {label()}
              </button>
            </Show>
          </div>
        </Show>
    </div>
  )
}
