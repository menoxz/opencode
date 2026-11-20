import { Show, createEffect, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js"
import { Shell } from "./shell/Shell"
import { AppOverlays } from "./shell/AppOverlays"
import { AppRail } from "./shell/AppRail"
import { Home } from "./screens/home/Home"
import { Thread } from "./screens/thread/Thread"
import { projectRail, reuseProjects, sameIds, type RailProject } from "./domain/rail"
import { formatRoute, parseRoute, type Route } from "./domain/route"
import { patchRailState, readRailState } from "./screens/rail/persist"
import { archiveRows, archiveTotals } from "./domain/archived"
import { destroySessions } from "./shell/archive"
import { fetchRail } from "./transport/rail"
import { fetchBusySessionIds, createSession, listStreamMessages, sendPrompt } from "./transport/session"
import { listAgents } from "./transport/agents"
import { listCommands } from "./transport/commands"
import { readDefaultModel } from "./transport/config"
import { listFileNodes } from "./transport/files"
import { listProviders } from "./transport/providers"
import { messageParts } from "./domain/attachments"
import { fetchServerInfo } from "./transport/system"
import { subscribeEventLog, type LoggedEvent } from "./transport/events"
import { createRailActions } from "./screens/rail/actions"

/**
 * Le point de composition — la coque porte deux zones, et quatre responsabilités.
 *
 * **Charger** : `createResource` + un `AbortController` remplacé à chaque reprise et annulé au
 * démontage, pour qu'aucune réponse tardive n'écrase une plus récente.
 *
 * **Router** : le fragment (`#/s/<id>`, `#/archived`) est la source de vérité de ce qui est affiché.
 * Pas un signal seul — sinon un lien ne s'ouvre pas et le bouton retour ne ramène nulle part.
 * Sélectionner une session **écrit** donc la route, et l'écouteur `hashchange` la relit.
 *
 * **Portée** : le dossier choisi filtre les sessions avant la projection. Le filtre vit ici et non
 * dans le rail, parce que deux zones (le rail et la feuille Server) l'affichent.
 *
 * **Archiver** : les clés de dossier archivées sont retenues en `localStorage` et ne vivent plus dans
 * le rail — une archive au premier plan n'est pas une archive. L'écran `#/archived` les montre, les
 * restaure, et peut purger leurs sessions ; la purge elle-même est dans `shell/archive.ts`, parce
 * qu'elle appelle le transport et qu'un écran n'appelle pas le transport.
 */
/** L'ensemble vide partagé : en créer un neuf à chaque lecture rendrait toute égalité fausse. */
const EMPTY_IDS: ReadonlySet<string> = new Set<string>()

export default function App() {
  let inflight: AbortController | undefined

  const load = async () => {
    inflight?.abort()
    const controller = new AbortController()
    inflight = controller
    return fetchRail(controller.signal)
  }
  onCleanup(() => inflight?.abort())

  const initialHash = typeof location === "undefined" ? undefined : location.hash
  const [route, setRoute] = createSignal<Route>(parseRoute(initialHash))
  const [payload, { refetch, mutate }] = createResource(load)

  /**
   * La session qu'un « Scope to `<dossier>` » vient de créer et qui attend son premier message.
   *
   * Le clic crée la session et la fait apparaître dans la sidebar, mais laisse l'accueil affiché : sans
   * cette mémoire, le premier message envoyé depuis l'accueil créerait une **seconde** session et
   * laisserait la première vide — une ligne morte par clic.
   */
  const [pendingStart, setPendingStart] = createSignal<{ id: string; directory?: string } | undefined>()

  /**
   * Le **journal borné** des événements reçus (ADR-017 §H L2), et son seul point de câblage.
   *
   * Il appartient à la coque pour la même raison que la connexion (`shell/live.ts`) : c'est un flux, il
   * traverse les sessions, et aucun écran ne décide ce qui est écouté. Le fil le reçoit en propriété et
   * le passe à la vue `Logs` ; ni le fil ni la vue ne savent qu'il vient du transport.
   *
   * Rien ne s'affiche ici : aucune surface, aucun badge. Une entrée n'existe à l'écran que si
   * l'utilisateur ouvre `Logs`.
   */
  const [events, setEvents] = createSignal<readonly LoggedEvent[]>([])
  onMount(() => onCleanup(subscribeEventLog(setEvents)))

  /**
   * Ajoute **la seule ligne** d'une session créée à l'instant, et la retient comme cible du prochain
   * départ (demande du 2026-11-11 : le clic doit se voir dans la sidebar).
   *
   * Insérer localement plutôt que relire la liste : un `refetch()` rejouait la projection entière, donc
   * les dossiers changeaient de place sous le curseur pour une seule ligne ajoutée. La déduplication par
   * `id` rend l'insertion idempotente.
   */
  const insertSession = (created: { id: string; title: string; directory?: string; created: number }) => {
    mutate((current) =>
      current
        ? {
            ...current,
            sessions: [
              {
                id: created.id,
                title: created.title,
                directory: created.directory,
                time: { created: created.created },
              },
              ...current.sessions.filter((session) => session.id !== created.id),
            ],
          }
        : current,
    )
    setPendingStart({ id: created.id, directory: created.directory })
  }

  /**
   * La cible d'un départ depuis l'accueil : la session créée par « Scope to », **tant que le dossier visé
   * n'a pas changé**. Un dossier différent signifie que l'utilisateur a changé d'avis entre-temps ; le
   * départ crée alors sa propre session plutôt que d'écrire dans la mauvaise.
   */
  const takePendingStart = (directory: string | undefined) => {
    const target = pendingStart()
    if (!target) return undefined
    setPendingStart(undefined)
    return (target.directory ?? "") === (directory ?? "") ? target : undefined
  }

  /**
   * Une session **vide** n'est pas un fil : c'est l'accueil, avec son dossier déjà rempli.
   *
   * Demande du 2026-11-11 : ouvrir une session neuve tombait sur un fil sans un message, où il fallait
   * deviner quoi faire — alors que l'accueil porte le dossier, l'agent, le modèle, la variante et les
   * fichiers. Tant qu'aucun message n'existe, on y renvoie ; la session reste la cible du premier envoi
   * (`pendingStart`), sinon envoyer depuis cet accueil en créerait une seconde et laisserait la
   * première vide.
   *
   * La lecture se fait ici, une fois par session ouverte : le fil lit les mêmes messages pour son
   * rendu, mais le choix accueil/fil appartient à la coque, pas à l'écran qui les affiche.
   */
  const [blankId, setBlankId] = createSignal<string>()
  createEffect(() => {
    const id = activeSessionId()
    setBlankId(undefined)
    if (!id) return
    let alive = true
    void listStreamMessages(id)
      .then((list) => {
        if (!alive || list.length > 0) return
        setBlankId(id)
        const directory = sessions().find((session) => session.id === id)?.directory
        // La portée **est** le dossier de la session : la pastille du compositeur doit l'afficher, et
        // `takePendingStart` compare ce dossier à celui du départ pour retrouver la bonne cible.
        if (directory) setScope(directory)
        setPendingStart({ id, directory })
      })
      .catch(() => {
        // Lecture impossible : on reste sur le fil, qui sait déjà afficher son erreur de chargement.
      })
    onCleanup(() => {
      alive = false
    })
  })

  /**
   * Retire **la seule ligne** d'une session supprimée, sans relire la liste.
   *
   * Un `refetch()` rejouait la projection entière — dossiers, comptes, ordre — alors qu'une seule
   * ligne avait disparu. Le serveur a déjà
   * répondu 200 à la suppression ; relire la liste pour l'apprendre réordonnait la sidebar sous le
   * curseur (demande du 2026-11-10).
   *
   * Neutralisée quand la ressource n'a jamais abouti : il n'y a alors rien à retirer, et un état
   * absent ne doit pas être remplacé par une liste vide — le prochain chargement ferait foi.
   */
  const dropSession = (id: string) => {
    mutate((current) =>
      current ? { ...current, sessions: current.sessions.filter((session) => session.id !== id) } : current,
    )
  }

  /**
   * Les sessions occupées. Ressource **séparée** de la liste : si `/session/status` échoue, le rail
   * affiche ses sessions sans indicateur d'activité — il ne tombe pas en erreur pour un statut
   * manquant. Un ensemble vide est donc un cas normal.
   */
  const [busy, { refetch: refetchBusy }] = createResource(() => fetchBusySessionIds().catch(() => EMPTY_IDS))

  /**
   * Le même ensemble d'identifiants qu'au sondage précédent **garde son identité**.
   *
   * `/session/status` rend un `Set` neuf à chaque appel : sans cette égalité, le mémo qui suivait
   * changeait de valeur toutes les 4 s alors qu'aucune session n'avait bougé, et toute la projection du
   * rail se refaisait pour rien (mesuré : 28 nœuds recréés dans `.rail-body` à chaque sondage).
   */
  /**
   * Les sessions en cours : le **statut du serveur**, et lui seul (mécanique du TUI).
   *
   * `GET /session/status` exige `?directory=` — sans lui il répond `{}`, donc « rien ne travaille »
   * (mesuré le 2026-11-11). Il rend l'état réel et, lui seul, éteint une ligne : les statuts reçus par
   * le flux ne se corrigent jamais d'eux-mêmes, et une session abandonnée restait « en cours » à vie.
   */
  const busyIds = createMemo(() => busy() ?? EMPTY_IDS, undefined, { equals: sameIds })

  /** La session où l'envoi vient d'être déclenché : elle travaille avant même que le serveur le dise. */
  const [sendingId, setSendingId] = createSignal<string>()

  const busyWithSend = createMemo(() => {
    const set = new Set(busyIds())
    const sending = sendingId()
    if (sending) set.add(sending)
    return set
  }, undefined, { equals: sameIds })

  /**
   * `/session/status` était lu **une fois**, au montage : une session démarrée ensuite ne pouvait donc
   * jamais s'afficher « en cours » dans la sidebar, qui restait muette (demande du 2026-11-11). Une
   * ressource ne se rafraîchit pas seule ; on la réinterroge à cadence lente, et **pas du tout** quand
   * l'onglet est caché — un état qui doit se voir, sans coût quand personne ne regarde.
   */
  onMount(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) void refetchBusy()
    }, 4000)
    onCleanup(() => window.clearInterval(timer))
  })
  const [serverInfo] = createResource(() => fetchServerInfo())
  const [sheet, setSheet] = createSignal<"folder" | "server" | "archived">()
  /**
   * Dossiers ajoutés à la main par le « + » du rail.
   *
   * Le serveur n'expose **aucune** route de création de projet (`GET /project`,
   * `PATCH /project/:id`, `POST /project/git/init` seulement, relevé le 2026-11-04). Un dossier choisi
   * n'existe donc pour personne tant qu'il n'a pas de session : il n'apparaît ni dans `/project` ni dans
   * les sessions. La liste est tenue ici et persiste dans `localStorage` (`persist.ts`) pour que le
   * dossier soit encore là après un rechargement.
   */
  const [addedFolders, setAddedFolders] = createSignal<string[]>(readRailState().added)

  /**
   * Les listes que l'écran de départ doit offrir : agents, commandes du harnais, fournisseurs et
   * dossiers. Chargées une fois, à la demande de l'écran — la coquille est seule à parler au transport
   * (ADR-014), et un échec de l'une n'empêche pas les autres de s'afficher : `createResource` garde
   * chaque erreur dans son propre accès, donc une liste vide n'efface pas le compositeur.
   */
  const [agents] = createResource(() => listAgents())
  const [commands] = createResource(() => listCommands())
  const [providers] = createResource(() => listProviders())
  /**
   * Le modèle que le serveur appliquerait sans choix : `config.model`. Il sert de repli quand l'agent
   * choisi n'en porte pas (sept agents sur trente et un), pour que la pastille n'affiche jamais un
   * libellé creux du genre « défaut ».
   */
  const [serverModel] = createResource(() => readDefaultModel())
  /**
   * `GET /folder` **exige un chemin** : sans paramètre il répond 400 (`{name, data}`), relevé sur la page
   * le 2026-11-04 — et la liste `@` restait vide, ce qui se lisait comme « aucun dossier ». La ressource
   * attend donc le dossier de travail du serveur avant de demander quoi que ce soit.
   */
  const [folders] = createResource(
    () => serverInfo()?.worktree,
    () => listFileNodes("."),
  )
  /**
   * Le repli et la portée survivent au rechargement : ce sont des choix d'espace de travail, pas des
   * effets de session. `patchRailState` écrit **un** champ sans écraser les autres — le rail possède
   * les projets ouverts, la coque possède les autres, et une écriture complète depuis l'un effacerait
   * le champ de l'autre.
   */
  const [railHidden, setRailHidden] = createSignal(readRailState().hidden)
  const [scope, setScope] = createSignal<string | undefined>(readRailState().scope)

  /**
   * Les espaces de travail proposés par le compositeur : le dossier de travail du serveur, puis les
   * dossiers ajoutés à la main. Dédupliqués par chemin — le même dossier dans les deux sources ne doit
   * pas apparaître deux fois dans la liste, sinon on ne sait plus lequel est sélectionné.
   */
  /* La liste des espaces de travail est construite plus bas, à partir de `allGroups` : une seule source
     pour le rail et pour la pastille, sinon les deux divergent au premier dossier ajouté ou archivé. */
  /**
   * Les dossiers archivés : des **clés** de dossier, pas des noms. La coque les possède parce que
   * deux surfaces les regardent — le rail, qui les retire, et l'écran d'archive, qui les restaure.
   */
  const [archived, setArchived] = createSignal<string[]>(readRailState().archived)
  const [failure, setFailure] = createSignal<string>()
  /** Retour bref d'une action réussie (« Path copied ») : un échec va dans `failure`, un succès ici. */
  const [notice, setNotice] = createSignal<string>()
  /** `navigator.onLine` n'est qu'un indice ; il est complété par l'échec de chargement. */
  const [online, setOnline] = createSignal(typeof navigator === "undefined" ? true : navigator.onLine !== false)

  createEffect(() => {
    patchRailState({ hidden: railHidden(), scope: scope(), archived: archived() })
  })

  const go = (next: Route) => {
    setRoute(next)
    if (typeof location === "undefined") return
    const hash = formatRoute(next)
    if (location.hash !== hash) location.hash = hash
  }

  onMount(() => {
    const onHash = () => setRoute(parseRoute(location.hash))
    /**
     * `⌘B` replie le rail. Il double le chevron de l'en-tête : un raccourci sans bouton visible ne
     * s'apprend pas, un bouton sans raccourci se subit.
     */
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "b" || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      setRailHidden((value) => !value)
    }
    window.addEventListener("hashchange", onHash)
    window.addEventListener("keydown", onKey)
    /**
     * Hors ligne : deux sources, parce qu'aucune ne suffit. `navigator.onLine` sait que la machine a
     * perdu son réseau ; l'échec de chargement sait que le **serveur** ne répond plus alors que le
     * réseau est bon. L'état affiché est la réunion des deux (voir `offline()`).
     */
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    onCleanup(() => {
      window.removeEventListener("hashchange", onHash)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
    })
  })

  const sessions = createMemo(() => payload()?.sessions ?? [])

  /**
   * Le rail montre **toujours tout** : tous les dossiers, toutes leurs sessions.
   *
   * La version précédente filtrait les sessions par `scope` : choisir un dossier dans le rail vidait
   * les sessions des autres, et la liste ne montrait plus que des dossiers sans contenu (relevé sur la
   * page réelle le 2026-11-04). `scope` ne sert désormais qu'à **où la prochaine session démarre** —
   * la navigation et le démarrage sont deux choses différentes, et les confondre coûtait la liste.
   */
  let previousGroups: RailProject[] = []
  const groups = createMemo(
    () =>
      (previousGroups = reuseProjects(
        previousGroups,
        projectRail(sessions(), payload()?.projects ?? [], busyWithSend(), addedFolders()),
      )),
  )

  /**
   * La projection **non filtrée** par la portée. L'écran d'archive ne doit pas se vider parce que le
   * rail est restreint à un autre dossier : on y range des dossiers, pas des vues.
   */
  let previousAllGroups: RailProject[] = []
  const allGroups = createMemo(
    () =>
      (previousAllGroups = reuseProjects(
        previousAllGroups,
        projectRail(sessions(), payload()?.projects ?? [], busyIds(), addedFolders()),
      )),
  )
  const shelved = createMemo(() => archiveRows(archived(), allGroups()))

  /**
   * Les espaces de travail du compositeur sont **les dossiers que le rail affiche** — même source
   * (`groups()`, donc la même portée), archivés exclus.
   *
   * Deux divergences mesurées le 2026-11-04, et c'est ce qui a imposé cette réécriture :
   *  - la liste partait de `allGroups()`, non filtré par la portée : le rail montrait 6 dossiers, la
   *    pastille en proposait 12 ;
   *  - la comparaison d'archive était sensible à la casse. `localStorage` garde `c:/jeanluc/app_manager`,
   *    un groupe porte `C:/jeanluc/app_manager` : `includes()` ne les reconnaissait pas, donc un dossier
   *    archivé restait proposé. Les chemins sont donc normalisés (casse, séparateurs, barre finale)
   *    avant toute comparaison.
   */
  const pathKey = (path: string) => path.toLowerCase().replace(/\\/g, "/").replace(/\/+$/, "")
  const shelvedKeys = createMemo(() => new Set(archived().map(pathKey)))
  const workspaces = createMemo(() =>
    groups()
      .filter((group) => !shelvedKeys().has(pathKey(group.path)))
      .map((group) => ({ name: group.name, path: group.path })),
  )
  const shelvedTotals = createMemo(() => archiveTotals(shelved()))

  const activeSessionId = () => {
    const current = route()
    return current.name === "thread" ? current.sessionId : undefined
  }

  const activeProjectId = createMemo(() => {
    const id = activeSessionId()
    if (!id) return undefined
    return groups().find((group) => group.sessions.some((session) => session.id === id))?.id
  })

  const activeTitle = createMemo(() => {
    const id = activeSessionId()
    if (!id) return undefined
    for (const group of groups()) {
      const session = group.sessions.find((entry) => entry.id === id)
      if (session) return session.title
    }
    return undefined
  })

  const state = (): "loading" | "ready" | "error" => {
    if (failure()) return "error"
    if (payload.loading) return "loading"
    if (payload.error) return "error"
    return "ready"
  }

  const message = (): string | undefined => {
    const own = failure()
    if (own) return own
    const cause = payload.error
    if (!cause) return undefined
    return cause instanceof Error ? cause.message : String(cause)
  }

  /** Hors ligne = réseau perdu **ou** serveur injoignable. Distinct d'une erreur de lecture. */
  const offline = () => !online() || payload.error !== undefined

  /**
   * Les quatre écritures de la sidebar — créer, renommer, supprimer, copier — vivent dans
   * `screens/rail/actions.ts`. Même forme, même exigence : un échec se voit dans le rail, un succès se
   * dit une seconde.
   */
  const { start, startIn, rename, remove, copy } = createRailActions({
    refetch,
    backHome: () => go({ name: "home" }),
    currentSessionId: activeSessionId,
    fail: (message) => setFailure(message),
    notify: (message) => setNotice(message),
    onSessionDeleted: dropSession,
    onSessionCreated: insertSession,
  })

  /**
   * Restaurer ne demande rien au serveur : c'est une clé qu'on retire du stockage. Le dossier
   * réapparaît dans le rail à sa place d'activité, à la prochaine projection.
   */
  const restore = (key: string) => {
    setArchived((current) => current.filter((entry) => entry !== key))
    setNotice("Folder restored")
  }

  const restoreAll = () => {
    const count = archived().length
    setArchived([])
    setNotice(count > 1 ? `${count} folders restored` : "Folder restored")
  }

  /**
   * La purge : `DELETE /session/{id}` pour chaque session du dossier, séquentiellement. Le compte
   * s'affiche pendant l'opération, et **la clé n'est retirée que si tout a réussi** — une suppression
   * partielle laisse le dossier dans l'archive, avec ses restes, plutôt que de faire croire à un
   * nettoyage complet.
   */
  const destroy = async (key: string, ids: string[]) => {
    if (ids.length === 0) {
      restore(key)
      return
    }

    const report = await destroySessions(ids, {
      onProgress: (done, total) => setNotice(`Deleting ${done}/${total}…`),
    })

    if (report.failed > 0) {
      setFailure(`${report.failed} of ${ids.length} sessions could not be deleted${report.error ? `: ${report.error}` : ""}`)
      return
    }

    setArchived((current) => current.filter((entry) => entry !== key))
    setNotice(report.deleted === 1 ? "1 session deleted" : `${report.deleted} sessions deleted`)
    void refetchBusy()
    void refetch()
  }

  return (
    <Shell
      railHidden={railHidden()}
      onShowRail={() => setRailHidden(false)}
      rail={
        <AppRail
          groups={groups()}
          state={state()}
          error={message()}
          activeProjectId={activeProjectId()}
          activeSessionId={activeSessionId()}
          scope={scope()}
          archived={archived()}
          offline={offline()}
          onNewSession={start}
          onNewProject={() => setSheet("folder")}
          onOpenFolder={() => setSheet("folder")}
          onSelectSession={(id) => go({ name: "thread", sessionId: id })}
          onServer={() => setSheet("server")}
          onArchived={() => setSheet("archived")}
          onHide={() => setRailHidden(true)}
          onRename={(id, title) => void rename(id, title)}
          onDelete={(id) => void remove(id)}
          onCopy={(value, label) => void copy(value, label)}
        onScope={(path) => {
            /**
             * « Scope to `<dossier>` » **crée la session et la montre** (demande du 2026-11-11), sans
             * ouvrir son fil.
             *
             * Les deux formes précédentes échouaient sur la même chose, ce que l'écran montre : ne rien
             * créer laissait l'utilisateur devant un geste sans effet (2026-11-09), et créer puis ouvrir
             * le fil l'amenait sur une page vide, alors que le départ se choisit sur l'accueil — agent,
             * modèle, fichiers joints (2026-11-10). Ici la ligne apparaît dans la sidebar, ce qui rend le
             * clic visible, et l'accueil reste affiché.
             *
             * La session créée est retenue comme cible du prochain départ : le premier message part
             * dedans au lieu d'en créer une seconde (`takePendingStart`). `undefined` efface la portée.
             */
            setScope(path)
            if (path) void startIn(path)
            else go({ name: "home" })
          }}
          onClearScope={() => setScope()}
          onArchive={(id) => setArchived((current) => (current.includes(id) ? current : [...current, id]))}
          onRetry={() => {
            setFailure()
            void refetch()
          }}
        />
      }
      overlay={
        <AppOverlays
          notice={notice()}
          sessionId={activeSessionId()}
          folder={{
            open: sheet() === "folder",
            start: serverInfo()?.worktree ?? "",
            scope: scope(),
            onClose: () => setSheet(),
            onUse: (path) => {
              /**
               * Le geste « + » **ajoute** le dossier au rail, il ne le filtre pas. Filtrer (l'ancien
               * comportement) donnait l'impression que rien ne s'était passé dès que le dossier n'avait
               * aucune session : le rail se vidait au lieu de s'enrichir. La portée est donc remise à
               * zéro ici — on regarde ce qu'on vient d'ajouter, pas un sous-ensemble.
               */
              const trimmed = path.trim()
              if (trimmed.length > 0) {
                const next = [...new Set([...addedFolders(), trimmed])]
                setAddedFolders(next)
                patchRailState({ added: next })
                setNotice(`${trimmed.split(/[\\/]/).filter(Boolean).pop() ?? trimmed} added to the rail`)
              }
              setScope()
              setSheet()
            },
          }}
          server={{
            open: sheet() === "server",
            info: serverInfo(),
            loading: serverInfo.loading,
            sessions: payload()?.sessions.length ?? 0,
            projects: payload()?.projects.length ?? 0,
            scope: scope(),
            onClearScope: () => setScope(),
            onClose: () => setSheet(),
          }}
          archived={{
            open: sheet() === "archived",
            state: payload.loading ? "loading" : payload.error ? "error" : "ready",
            error: message(),
            rows: shelved(),
            totals: shelvedTotals(),
            onClose: () => setSheet(),
            onRetry: () => {
              setFailure()
              void refetch()
            },
            onRestore: restore,
            onRestoreAll: restoreAll,
            onOpenSession: (id) => {
              setSheet()
              go({ name: "thread", sessionId: id })
            },
            onDestroy: destroy,
          }}
        />
      }
    >
      {/* Une session **vide** affiche l'accueil, pas un fil sans message (demande du 2026-11-11) :
          `blankId` porte l'identifiant constaté vide, et il est remis à zéro dès qu'un départ le remplit. */}
      <Show
        when={activeSessionId() && blankId() !== activeSessionId()}
        fallback={
          <Home
            agents={agents() ?? []}
            providers={providers()}
            defaultModel={serverModel()}
            providersLoading={providers.loading}
            commands={commands() ?? []}
            folders={folders() ?? []}
            workspaces={workspaces()}
            /**
             * Le dossier **effectif**, pas le filtre : sans portée choisie, la demande part dans le
             * dossier de travail du serveur. Afficher « No workspace » dans ce cas était faux — la
             * pastille dit où le message atterrit, et elle le dit avant l'envoi.
             */
            scope={scope() ?? serverInfo()?.worktree}
            onScope={(path) => setScope(path)}
            onAddFolder={() => setSheet("folder")}
            version={serverInfo()?.version}
            onStart={async (payload) => {
              /**
               * Le départ en deux temps, et c'est ce qui rend les choix possibles : la session est
               * créée vide, puis le prompt part avec `agent` et `model`. En un seul appel, il aurait
               * fallu connaître l'identifiant de la session avant de l'avoir.
               */
              /**
               * Le dossier est transmis **ici**, et c'est le seul endroit qui compte : la session est
               * créée au moment de l'envoi, donc c'est ce départ qui décide où elle vit. Sans ce
               * paramètre, une portée choisie dans le rail était perdue au premier message
               * (correctif du 2026-11-09).
               */
              const directory = scope() ?? serverInfo()?.worktree
              /**
               * Un « Scope to `<dossier>` » vient peut-être de créer la session : elle sert alors de cible,
               * sinon le premier message en créerait une seconde et laisserait la première vide — une
               * ligne morte par clic (demande du 2026-11-11). `takePendingStart` refuse la cible si le
               * dossier visé a changé entre-temps.
               */
              const pending = takePendingStart(directory)
              const session = pending ?? (await createSession({ directory }))
              // La session cesse d'être vide dès ce départ : l'accueil doit laisser place au fil.
              setBlankId((current) => (current === session.id ? undefined : current))
              /**
               * Le fil s'ouvre **avant** l'envoi, et l'envoi n'est pas attendu (correctif du 2026-11-10).
               *
               * `POST /session/{id}/message` ne rend la main qu'une fois le tour de l'assistant
               * terminé : mesuré à **4 349 ms** sur une instance réelle. L'accueil attendait cette
               * réponse avant de naviguer, donc après « Send » il ne se passait rien de visible pendant
               * plusieurs secondes — texte encore dans la zone de saisie, bouton d'envoi désactivé, et
               * un second clic créait une seconde session. La session existe dès `createSession` : le
               * fil s'ouvre tout de suite, le message part derrière, et la réponse arrive par le flux.
               *
               * L'échec d'envoi n'est pas avalé : il remonte dans la bande d'erreur de la coque.
               */
              go({ name: "thread", sessionId: session.id })
              // Une session reprise de « Scope to » a déjà sa ligne : la relire réordonnerait les dossiers.
              if (!pending) void refetch()
              void sendPrompt(session.id, messageParts(payload.text, payload.attachments), {
                agent: payload.agent,
                model: payload.model,
                variant: payload.variant,
              }).catch((cause) => setFailure(`Could not send — ${cause instanceof Error ? cause.message : String(cause)}`))
            }}
          />
        }
      >
        {/*
          Pas de `keyed` (correctif du 2026-11-07, deuxième passe) : il démontait le fil à chaque
          changement de session, donc le contenu disparaissait avant de réapparaître — c'est ce qui
          clignotait. `Thread` est désormais réactif à son `sessionId` (`createEffect` interne), donc il
          se contente de réabonner et recharger : l'ancien contenu reste à l'écran jusqu'à l'arrivée du
          nouveau. Le transtypage reste nécessaire parce que `Show` non-keyed ne déballe pas la valeur.
        */}
        <Thread
          sessionId={activeSessionId() as string}
          title={activeTitle()}
          events={events()}
          onBack={() => go({ name: "home" })}
          onActivity={(active) => setSendingId(active ? activeSessionId() : undefined)}
        />
      </Show>
    </Shell>
  )
}
