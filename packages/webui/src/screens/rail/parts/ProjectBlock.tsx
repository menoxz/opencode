import { For, Show, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"
import { collapsedMeta, formatAgo, isCollapsed, moreLabel, sliceSessions, type ProjectGroup } from "../model"
import type { SessionEntry } from "../model"
import { RenameField } from "./RenameField"
import { RowAction } from "./RowAction"
import { RowMenu } from "./RowMenu"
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
  /** Retirer ce dossier du rail. Le serveur n'est pas touché : le dossier reste restaurable. */
  onArchive: (id: string) => void
  /** Remettre dans la liste vive un dossier archivé — le geste inverse, sur la même ligne. */
  onRestore: (id: string) => void
  /** Ce dossier est archivé : rendu atténué, et sa commande devient « Restore ». */
  archived: boolean
}) {
  const [renamingId, setRenamingId] = createSignal<string>()
  const [confirmingId, setConfirmingId] = createSignal<string>()

  const collapsed = () => isCollapsed(props.group, props.activeProjectId, props.openIds, props.closedIds)
  const slice = () => sliceSessions(props.group, props.expanded, props.activeSessionId)
  const projectKey = () => `p:${props.group.id}`
  const label = () => moreLabel(props.group.sessions.length - slice().shown.length, props.expanded)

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
       * Archiver n'est pas supprimer, et **le retour arrière vit sur la même ligne** : un dossier
       * archivé reste dans le rail, sous « Archived », et la commande y devient « Restore ». Un
       * archivage dont le retour arrière habite une autre surface est une suppression déguisée, et
       * une commande rangée ailleurs est une commande qu'on ne trouve pas.
       */
      list.push(
        props.archived
          ? { icon: "restore", label: `Restore ${props.group.name}`, onSelect: () => props.onRestore(props.group.id) }
          : { icon: "archive", label: `Archive ${props.group.name}`, onSelect: () => props.onArchive(props.group.id) },
      )
      return list
    }

    return <RowMenu label={`Actions for ${props.group.name}`} items={items()} />
  }

  const sessionActions = (session: SessionEntry) => (
    <div class="rail-row-actions">
      <Show
        when={confirmingId() === session.id}
        fallback={
          <>
            <Show when={!session.busy}>
              <RowAction
                icon="pencil"
                label={`Rename ${session.title}`}
                onClick={() => {
                  setRenamingId(session.id)
                  setConfirmingId()
                }}
              />
              <RowAction
                icon="trash"
                label={`Delete ${session.title}`}
                danger
                onClick={() => setConfirmingId(session.id)}
              />
            </Show>
            <RowAction
              icon="copy"
              label={`Copy link to ${session.title}`}
              title={`#/s/${session.id}`}
              onClick={() => props.onCopy(`#/s/${session.id}`, "Session link copied")}
            />
          </>
        }
      >
        <span class="rail-confirm">Delete?</span>
        <RowAction
          icon="trash"
          label={`Confirm deleting ${session.title}`}
          danger
          onClick={() => {
            setConfirmingId()
            props.onDelete(session.id)
          }}
        />
        <RowAction icon="back" label="Cancel" onClick={() => setConfirmingId()} />
      </Show>
    </div>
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
    <span class="rail-disclose" classList={{ "is-open": !collapsed() }}>
      <span class="rail-disclose-folder">
        <Icon name="folder" />
      </span>
      <span class="rail-disclose-caret">
        <Icon name="caret" />
      </span>
    </span>
  )

  return (
    <div class="rail-group" classList={{ "is-archived": props.archived }}>
      <Row
        leading={leading()}
        label={props.group.name}
        meta={collapsedMeta(props.group, collapsed(), props.now)}
        active={props.group.id === props.activeProjectId}
        expanded={!collapsed()}
        rowKey={projectKey()}
        tabbable={props.tabbable(projectKey())}
        title={props.group.path || props.group.name}
        action={projectActions()}
        onClick={(event) => {
          props.onToggleProject(props.group.id)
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

      <Show when={!collapsed()}>
        <Show
          when={props.group.sessions.length > 0}
          fallback={
            <p class="rail-state-text">
              no session yet —{" "}
              <button class="rail-state-action" onClick={() => props.onNewSession()}>
                Start one
              </button>
            </p>
          }
        >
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
      </Show>
    </div>
  )
}
