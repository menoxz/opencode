import { createEffect, createMemo, createSignal, For, Show, onCleanup, onMount, untrack } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import {
  buildFilePart,
  filePartLabel,
  fileSizeLabel,
  isImageMime,
  validateAttachment,
  type Attachment,
} from "./attachments"
import { authHeaders } from "./auth"
import { client, credentials, fetchHealth, rememberCredentials, serverUrl, type Health } from "./client"
import {
  DETAILS_DEFAULT,
  SIDEBAR_DEFAULT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  clampWidth,
  computeColumns,
  effectiveSidebarPreference,
} from "./columns"
import {
  Boundary,
  ComposerMarkup,
  ComposerStats,
  TaskContract,
  TodoList,
  ContextInjections,
  ModifiedFiles,
  FileChip,
  Media,
  PatchLine,
  PermissionSheet,
  Prose,
  QuestionSheet,
  Reasoning,
  ShowMore,
  SessionRow,
  SubtaskLine,
  Subagents,
  ToolLine,
  Turn,
  UserPrompt,
  WorkspaceGroup,
} from "./components"
import {
  AgentsSection,
  GeneralSection,
  McpSection,
  PluginsSection,
  SettingsSheet,
} from "./settings-sheet"
import { ProvidersSection } from "./providers"
import {
  SETTINGS_SECTIONS,
  SETTING_SPECS,
  agentChoices,
  agentDisabled,
  agentModel,
  agentPatch,
  authBody,
  authMethods,
  modelCatalog,
  modelContextLimits,
  catalogSummaries,
  providerModelChoices,
  providerSummaries,
  scopeKey,
  scopedValues,  type ProviderSummary,
  settingDisplay,
  settingGroups,
  settingValue,
  shellChoices,
  type AuthMethod,
  type Choice,
  type ProviderAuth,
  type SettingSpec,
  type SettingsSectionKey,
  blacklistPatch,
  discoverPatch,
  mergeDeclared,
  modelPatch,
  newProviderDraft,
  parseModelChoice,
  providerId,
  providerPatch,
  toggleModel,
} from "./settings"
import { FolderPicker, Picker } from "./picker"
import { FolderBrowser } from "./folder-browser"
import {
  ChevronIcon,
  CrossIcon,
  EllipsisIcon,
  FolderPlusIcon,
  GearIcon,
  PanelLeftIcon,
  PluginIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  StopIcon,
} from "./icons"
import { TrajectoryView } from "./trajectory-view"
import {
  commandChoices,
  commandInsert,
  fileInsert,
  filterCommands,
  historyStep,
  isDoubleEscape,
  mentionQuery,
  nextChoice,
  promptHistory,
  replaceRange,
  slashQuery,
  type CommandChoice,
} from "./composer-keys"
import { contractFrom, contractPayload, todosFrom, type ContractDraft, type ContractView, type TodoView } from "./plan"
import {
  agentCounts,
  agentRows,
  agentSummary,
  filterAgents,
  mcpConnectedCount,
  mcpProblems,
  type Agent,
  type McpState,
} from "./config"
import { injectionPhase, parseInjections, relativeTo } from "./injections"
import { pluginEntries, type PluginList } from "./nav"
import { SESSION_LIMIT, groupByWorkspace, sessionDetails, splitSessions, type ProjectRef, type SessionSummary, type WorkspaceGroup as WorkspaceGrouping } from "./sessions"
import { subscribeEvents, type EventStreamState } from "./events"
import {
  activitiesFromStatus,
  activityOf,
  applyStatus,
  blockedSessions,
  isActive,
  isRunning,
  type ServerActivity,
} from "./activity"
import {
  createReloadGate,
  createTicketGuard,
  createLatestGate,
  resyncPlan,
  threadEventOutcome,
} from "./stream-sync"
import { sessionTimestamp } from "./time"
import {
  answerDocuments,
  dropPermission,
  dropQuestion,
  emptyAnswers,
  groupTurns,
  lastWorkingTurn,
  liveActivity,
  servedTurn,
  partMedia,
  reducePermissions,
  reasoningLive,
  reduceQuestions,
  sessionStats,
  setCustomAnswer,
  toggleAnswer,
  turnError,
  type Message,
  type TurnCache,
  type Part,
  type PermissionReply,
  type PermissionRequest,
  type QuestionAnswers,
  type QuestionRequest,
  type StepView,
  type ToolState,
  type TurnView,
} from "./view-model"

const DIR_KEY = "oc.webui.directory"

/**
 * L'écran, en cinq zones : rail des sessions, fil, saisie, et un tiroir droit qui n'apparaît que
 * lorsqu'une décision est attendue. Tout le reste a été retiré — un agent généraliste produit des
 * choses très diverses, et c'est la **conversation** qui absorbe cette variété, pas le mobilier.
 */
export default function App() {
  const [health, setHealth] = createSignal<Health | undefined>()
  const [sessions, setSessions] = createSignal<SessionSummary[]>([])
  const [active, setActive] = createSignal<string | undefined>()
  const [messages, setMessages] = createSignal<Message[]>([])
  const [stream, setStream] = createSignal<EventStreamState>({ connected: false, reconnects: 0 })
  /**
   * L'état de **toutes** les sessions, pas seulement de celle qui est ouverte (ADR-012).
   *
   * Ce qui existait : un booléen unique, mis à jour uniquement quand l'événement citait la session
   * active. Le rail ne pouvait donc rien dire, alors que `GET /session/status` rend déjà l'état de
   * toutes les sessions en un appel — la donnée arrivait et neuf dixièmes étaient jetés.
   *
   * `working` reste en dessous comme **dérivé** de cette carte : il ne porte plus de vérité propre,
   * donc il ne peut plus diverger. Deux sources pour la même information étaient le défaut.
   */
  const [activities, setActivities] = createSignal<Record<string, ServerActivity>>({})
  /** Les sous-agents connus, par session parente — rempli à l'ouverture, jamais en boucle. */
  const [childrenOf, setChildrenOf] = createSignal<Record<string, SessionSummary[]>>({})
  /** D'où vient une session enfant : la seule source du fil d'Ariane (voir `loadChildren`). */
  const [parentOf, setParentOf] = createSignal<Record<string, string>>({})
  /**
   * L'identité des tours, gardée **entre deux rendus** : un tour dont les messages n'ont pas bougé
   * est rendu tel quel, et Solid garde donc ses nœuds (mesuré : sans ce cache, l'animation d'entrée
   * des injections démarrait 610 fois par tour pour 2 lignes). Vidé quand on change de session —
   * les identifiants de messages d'une autre session n'ont rien à y faire.
   */
  const turnCache: TurnCache = new Map()
  /**
   * Le fil, **dans un store réconcilié** — et c'est ce qui rend le rendu fin possible.
   *
   * `groupTurns` rend des objets neufs à chaque changement ; `For` de Solid recrée alors le nœud de
   * l'élément dont la référence a changé. Mesuré sur un tour réel : la ligne d'injections a été
   * recréée **482 fois** et l'icône de raisonnement **238 fois**, à chaque image du flux — d'où une
   * animation d'entrée qui rejouait sans fin, et un coût de rendu qui suivait la taille du fil
   * plutôt que ce qui change.
   *
   * `reconcile` **diffe** au lieu de remplacer : les objets inchangés gardent leur identité, et un
   * champ modifié (`part.text`) est écrit **en place**. Les nœuds du fil survivent donc au flux, ce
   * qui est la condition d'une animation d'entrée qui ne joue qu'une fois.
   */
  const [turnsStore, setTurnsStore] = createStore<{ list: TurnView[] }>({ list: [] })
  createEffect(() => {
    // `messages()` est la seule dépendance : `reconcile` **lit** le store pour le différencier, et
    // cette lecture, faite dans le même effet, le rendrait dépendant de ce qu'il écrit — boucle.
    const next = groupTurns(messages(), turnCache)
    untrack(() => setTurnsStore("list", reconcile(next, { key: "id" })))
  })
  const turns = () => turnsStore.list
  /** Les statistiques de la session : agrégées **une fois**, pour la section — jamais pour le fil. */
  const stats = createMemo(() => sessionStats(turns()))
  /**
   * La **vue** du panneau principal : la conversation, ou le journal.
   *
   * Deux vues, pas deux panneaux : elles occupent la même place et se remplacent, comme les dialogues
   * du TUI. Le journal n'est donc pas un tiroir qu'on ouvre à côté du chat — c'est l'écran qui change,
   * et c'est la barre au-dessus du chat qui le commute.
   */
  const [view, setView] = createSignal<"chat" | "logs">("chat")
  /**
   * Le journal de l'écran — les derniers événements reçus du serveur.
   *
   * C'est le seul journal qu'on puisse montrer **honnêtement** : le serveur n'expose pas de route qui
   * *lise* ses logs (`POST /log` ne fait qu'en écrire un), et les fichiers vivent hors du projet, donc
   * hors de portée de `/file/content`. Ce qu'on voit ici est donc ce que la page a réellement reçu —
   * et c'est précisément ce qui sert à diagnostiquer « il ne se passe rien à l'écran ».
   *
   * Borné : un journal qui grossit sans fin est une fuite, pas un journal.
   */
  const [logEntries, setLogEntries] = createSignal<Array<{ at: number; type: string; note?: string }>>([])
  const LOG_LIMIT = 200
  /**
   * Le **schéma déclaré** de chaque outil (`GET /experimental/tool`), pour le panneau de détail.
   *
   * `GET /experimental/tool` pesait 61 ko sur l'instance de développement : c'est le prix d'un onglet
   * `Schema` utile, et il ne se paie qu'à l'ouverture de la vue `Trajectory`. La route exige un couple
   * `provider`/`model`, donc on prend celui de la saisie — le même que celui des messages.
   */
  const [toolSchemas, setToolSchemas] = createSignal<
    Record<string, { description?: string; parameters?: unknown }>
  >({})
  /**
   * La question de l'agent : la **seule** écriture du fil. Elle est bloquante — tant qu'elle n'a pas
   * de réponse, la conversation est arrêtée — donc elle n'est pas rangée dans un panneau : elle
   * s'affiche dans le fil, là où l'on regarde.
   */
  const [questions, setQuestions] = createSignal<QuestionRequest[]>([])
  /** Brouillons de réponse, par identifiant de question : la réponse est positionnelle. */
  const [answers, setAnswers] = createSignal<Record<string, QuestionAnswers>>({})
  const [draft, setDraft] = createSignal("")
  const [error, setError] = createSignal<string | undefined>()
  const [permissions, setPermissions] = createSignal<PermissionRequest[]>([])
  /**
   * L'état par session (ADR-012) — **déclaré ici**, après les listes qu'il lit.
   *
   * Solid évalue un `createMemo` immédiatement : placé plus haut, il touchait `permissions()` avant
   * sa déclaration, et la page ne rendait plus rien (`Uncaught ReferenceError: Cannot access
   * 'permissions' before initialization` — relevé à l'écran, pas en théorie). L'ordre des
   * déclarations est donc une contrainte, pas une préférence de lecture.
   */
  const blocked = createMemo(() => blockedSessions(permissions(), questions()))
  const activityOfSession = (sessionID: string | undefined) => activityOf(activities(), blocked(), sessionID)
  const working = createMemo(() => isRunning(activityOfSession(active())))
  /**
   * Une session **quelconque** travaille-t-elle ? Distinct de `working()`, qui ne décrit que la
   * session ouverte. C'est ce que demande le rail : il affiche l'état et la durée de sessions qu'on
   * n'a pas ouvertes, donc l'horloge doit battre pour elles aussi.
   */
  const anyRunning = createMemo(() => sessions().some((session) => isActive(activityOfSession(session.id))))
  /**
   * Ce qui tourne **maintenant**, sous le composeur (ADR-012).
   *
   * Le fil rend déjà le détail de chaque partie ; ce qui manquait est le cas où **rien** ne
   * streame — un `bash` long, un sous-agent — et où l'écran devient une image fixe dont on ne peut
   * pas dire si elle travaille ou si elle attend. Une ligne, et rien au repos.
   *
   * Déclarée **ici** et non plus haut : elle lit `working()`, et un `createMemo` s'évalue
   * immédiatement — placé avant, il tombait en zone morte (`Cannot access 'working' before
   * initialization`, relevé à l'écran).
   */
  const live = createMemo(() => liveActivity(turns(), working(), activityOfSession(active()) === "blocked"))
  const [expanded, setExpanded] = createSignal<Record<string, boolean>>({})

  const [directory, setDirectory] = createSignal(localStorage.getItem(DIR_KEY) ?? "")
  const [serverPath, setServerPath] = createSignal<string | undefined>()
  /** La racine du projet — la base sous laquelle `/file/content` résout un chemin. */
  const [worktree, setWorktree] = createSignal<string | undefined>()
  /** Le dossier de configuration du serveur — c'est là que les réglages sont réellement écrits. */
  const [configPath, setConfigPath] = createSignal<string | undefined>()
  /**
   * Les workspaces que le serveur connaît déjà — la complétion du champ de dossier du **rail**.
   *
   * Elle vit sur le champ, pas dans la feuille de réglages : la complétion accompagne l'action, et
   * l'action est au premier plan. `GET /project` pèse 962 octets, donc elle se lit au montage.
   */
  const [projects, setProjects] = createSignal<ProjectRef[]>([])
  /**
   * Les choix que le serveur publie, déjà projetés. **Jamais les charges brutes** : celle des
   * modèles porte les clés des fournisseurs, et elle est abandonnée dès la projection.
   */
  const [modelOptions, setModelOptions] = createSignal<Choice[]>([])
  /**
   * Le modèle et l'agent du **prochain message**.
   *
   * Ce ne sont pas des réglages de session persistés : ils partent avec chaque envoi — `promptAsync`
   * les accepte, et c'est ce qui rend le changement effectif dès le message suivant. Vides, ils
   * valent « défaut du serveur » et l'envoi n'ajoute alors aucune contrainte.
   */
  const [composerModel, setComposerModel] = createSignal("")
  const [composerAgent, setComposerAgent] = createSignal("")
  /**
   * Le plan de la session — ses todos et son contrat — affiché juste au-dessus du compositeur.
   *
   * Il vit **hors du fil** : ce sont des informations d'état courant, pas un moment passé. Le fil
   * raconte ce qui a eu lieu ; ceci dit où l'on en est maintenant.
   */
  const [todos, setTodos] = createSignal<TodoView[]>([])
  const [contract, setContract] = createSignal<ContractView | undefined>()
  /**
   * Le `goalState` **brut**, tel que le serveur le rend.
   *
   * L'écran n'en affiche qu'une projection, mais l'écriture repart de l'état brut : le serveur
   * **remplace** l'objet reçu, donc renvoyer la projection effacerait `findings` et `completion` —
   * une perte de données silencieuse.
   */
  const [rawGoal, setRawGoal] = createSignal<Record<string, unknown> | undefined>(undefined)
  /** La fenêtre de contexte de chaque modèle — la seule donnée dont le remplissage du contexte a besoin. */
  const [modelLimits, setModelLimits] = createSignal<Record<string, number>>({})
  /** Les agents proposables — chargés à la première ouverture du choix, jamais au montage (1,5 Mo). */
  const [agentOptions, setAgentOptions] = createSignal<Choice[]>([])
  /**
   * Le modèle et l'agent de la saisie suivent **ce que la session a réellement utilisé**.
   *
   * C'est la seule source qui décrive l'état courant : la configuration ne donne qu'un défaut global,
   * et la session dit ce qui a servi. On ne remplace jamais un choix explicite — la valeur n'est posée
   * que si rien n'a encore été choisi — et elle est lue sous `untrack`, sinon l'écriture relancerait
   * l'effet qui vient de la faire.
   */
  createEffect(() => {
    const list = messages()
    for (let index = list.length - 1; index >= 0; index -= 1) {
      const info = list[index]?.info
      if (!info || info.role !== "assistant") continue
      untrack(() => {
        if (!composerModel() && info.providerID && info.modelID) setComposerModel(`${info.providerID}/${info.modelID}`)
        if (!composerAgent() && typeof info.agent === "string" && info.agent) setComposerAgent(info.agent)
      })
      return
    }
  })
  const [shellOptions, setShellOptions] = createSignal<Choice[]>([])
  /**
   * Le menu de suggestions de la saisie : les commandes (`/`) ou les fichiers (`@`).
   *
   * Il vit **au-dessus du champ**, dans la même boîte : c'est le clavier qui le pilote, donc il doit
   * être à portée de regard sans faire quitter le champ des yeux.
   */
  const [menu, setMenu] = createSignal<"commands" | "files" | undefined>()
  const [menuIndex, setMenuIndex] = createSignal(0)
  /**
   * Les commandes, lues à la **première** frappe de `/` seulement — `GET /command` pèse 1,95 Mo de
   * gabarits dont la liste n'affiche que le nom et la description.
   */
  const [commandOptions, setCommandOptions] = createSignal<CommandChoice[]>([])
  const [fileOptions, setFileOptions] = createSignal<string[]>([])
  /** La mention en cours : son intervalle, pour remplacer le **mot entier** et pas le seul curseur. */
  const [mentionRange, setMentionRange] = createSignal<{ start: number; end: number } | undefined>()
  /** La position dans l'historique des prompts ; `-1` = un brouillon neuf. */
  const [historyIndex, setHistoryIndex] = createSignal(-1)
  /** Le champ, pour reposer le curseur après un remplacement. */
  let input: HTMLTextAreaElement | undefined
  /** L'instant du dernier `Échap` — un `let`, pas un signal : rien ne l'affiche. */
  let lastEscape: number | undefined
  let fileTimer: ReturnType<typeof setTimeout> | undefined
  const [query, setQuery] = createSignal("")
  /**
   * Le tiroir droit : « Session » (les statistiques) et « Decisions » (une permission en attente).
   * Sa porte vit dans la **tête du fil**, pas dans le rail : c'est le contenu du chat qu'il longe.
   */
  const [renaming, setRenaming] = createSignal<string | undefined>()
  const [renameDraft, setRenameDraft] = createSignal("")
  // Confirmation en ligne : un `window.confirm` natif ne se style pas et bloque tout pilotage.
  const [confirming, setConfirming] = createSignal<string | undefined>()
  /**
   * Le menu « … » d'une ligne de session : quelle ligne l'a ouvert. **Une seule à la fois** — c'est
   * ce qui distingue un menu d'une rangée de boutons : le menu se ferme en s'ouvrant ailleurs.
   *
   * Reproduit de DSH : ses lignes portent un « … » qui ouvre `Rename` / `Delete`. Les nôtres
   * posaient **deux glyphes** (✎ et ✕) sur la ligne — une affordance qui prend la place du titre et
   * qu'il faut viser à la souris, là où un menu se découvre d'un clic et se range aussitôt.
   */
  const [menuOpen, setMenuOpen] = createSignal<string | undefined>()
  /** Le menu « … » d'une **ligne de dossier** — même principe, clé de groupe. */
  const [wsMenu, setWsMenu] = createSignal<string | undefined>()
  /** Le dossier en cours de renommage, et ce qu'on tape. `PATCH /project/{id}` porte le `name`. */
  const [renamingProject, setRenamingProject] = createSignal<string | undefined>()
  const [projectDraft, setProjectDraft] = createSignal("")

  const startRenameProject = (group: WorkspaceGrouping) => {
    setWsMenu(undefined)
    setRenamingProject(group.key)
    setProjectDraft(group.label)
  }

  /**
   * Renommer un dossier — **une action réelle**, et c'est ce qui autorise le menu.
   *
   * `PATCH /project/{id}` accepte un `name` : le serveur le retient, `GET /project` le rend, et la
   * ligne du rail affiche donc le nouveau nom. Le serveur n'offre **aucune** suppression de projet :
   * un « Delete » sur une ligne de dossier serait un bouton sans effet, exactement le défaut qu'on
   * vient de corriger ailleurs.
   */
  const commitProjectRename = async () => {
    const key = renamingProject()
    if (!key) return
    const group = groupByWorkspace(sessions(), projects(), directory()).find((candidate) => candidate.key === key)
    const title = projectDraft().trim()
    setRenamingProject(undefined)
    if (!group?.projectID || !title || title === group.label) return
    await client.project
      .update({ projectID: group.projectID, name: title, ...scope() })
      .catch((cause: unknown) => setError(String(cause)))
    void loadProjects()
  }
  // Deux replis indépendants : un dossier entier, et une ligne de session (son détail).
  const [groupsOpen, setGroupsOpen] = createSignal<Record<string, boolean>>({})
  /**
   * La ligne « Workspaces » porte ses **deux gestes de premier niveau** — chercher, ajouter — et se
   * change en champ quand on en déclenche un. Le champ n'existe donc pas au repos : la ligne reste
   * un libellé, et les deux fonctions se trouvent là où on les cherche, sans coûter une ligne de plus.
   */
  const [headMode, setHeadMode] = createSignal<"none" | "search" | "add">("none")
  const [headDraft, setHeadDraft] = createSignal("")
  // Configuration : lue seulement quand la feuille s'ouvre. Rien de tout cela ne s'affiche au repos.
  const [configOpen, setConfigOpen] = createSignal(false)
  const [config, setConfig] = createSignal<{
    model?: unknown
    small_model?: unknown
    username?: unknown
    instructions?: unknown
    /** La carte `Record<nom, AgentConfig>` — lue pour **configurer** les agents, pas seulement les lister. */
    agent?: Record<string, unknown>
    /** Les réglages déclarés (`SETTING_SPECS`) lisent leur clé ici : la signature d'index est
     *  nécessaire, sinon chaque clé devrait être nommée dans ce type — et un réglage ajouté aux
     *  données cesserait de compiler. */
    [key: string]: unknown
  }>({})
  const [agents, setAgents] = createSignal<Agent[]>([])
  const [mcp, setMcp] = createSignal<Record<string, McpState>>({})

  // Réglages : une section ne charge ses données **qu'à sa sélection**. `GET /provider` (6,7 Mo)
  // n'est jamais appelé ; `/provider/auth` suffit et ne pèse que quelques kilo-octets.
  const [settingsSection, setSettingsSection] = createSignal<SettingsSectionKey>("general")
  const [providerAuth, setProviderAuth] = createSignal<ProviderAuth | undefined>()
  const [providerValues, setProviderValues] = createSignal<Record<string, string>>({})
  /**
   * Les fournisseurs **résumés**, et leurs modèles.
   *
   * Ce sont les deux seules choses qui sortent de la charge de `/config/providers`, laquelle porte les
   * clés **en clair** (7 champs `key`/`apiKey` mesurés). Le résumé retient `ready: boolean` — le fait
   * qu'un identifiant existe, jamais sa valeur. La projection se fait au chargement, et la charge
   * n'entre dans aucun signal.
   */
  const [providerRows, setProviderRows] = createSignal<ProviderSummary[]>([])
  const [providerModels, setProviderModels] = createSignal<Record<string, Choice[]>>({})
  /** Le catalogue (228 fournisseurs, 6,7 Mo) — vide tant qu'on n'a pas cherché. */
  const [providerCatalog, setProviderCatalog] = createSignal<ProviderSummary[]>([])
  const [catalogPending, setCatalogPending] = createSignal(false)
  const [providerQuery, setProviderQuery] = createSignal("")
  const [pluginSpec, setPluginSpec] = createSignal("")
  /** Les valeurs saisies, par clé de réglage — avant enregistrement. */
  const [specDrafts, setSpecDrafts] = createSignal<Record<string, string>>({})
  const [settingsNotice, setSettingsNotice] = createSignal<string | undefined>()
  const [settingsError, setSettingsError] = createSignal<string | undefined>()
  const [settingsBusy, setSettingsBusy] = createSignal<string | undefined>()
  /** Les modèles saisis par agent, avant enregistrement. */
  const [agentDrafts, setAgentDrafts] = createSignal<Record<string, string>>({})
  /** La recherche d'agents : 34 lignes ne se parcourent pas, l'utilisateur sait ce qu'il cherche. */
  const [agentQuery, setAgentQuery] = createSignal("")
  /** Un seul fournisseur ouvert à la fois : huit formulaires concurrents, c'est huit décisions. */
  const [providerSelected, setProviderSelected] = createSignal<string | undefined>()
  /**
   * Déclarer un fournisseur que le catalogue ignore — un serveur maison, un revendeur.
   *
   * Replié au repos, parce que c'est **rare** : l'immense majorité des ajouts consiste à écrire une
   * clé sur un fournisseur qui existe déjà. Un formulaire ouvert en permanence occuperait la place
   * d'un geste qui se fait une fois.
   */
  const [providerNewOpen, setProviderNewOpen] = createSignal(false)
  const [providerDraft, setProviderDraft] = createSignal<Record<string, string>>({})

  // Plugins : les seuls accès hors session. Lus au montage — 708 octets, donc sans coût.
  const [plugins, setPlugins] = createSignal<PluginList | undefined>()
  // « voir plus » par dossier : replier est l'état par défaut, déplier est un geste explicite.
  const [moreOpen, setMoreOpen] = createSignal<Record<string, boolean>>({})

  /**
   * Les identifiants du serveur — **lus** ici, écrits par le bloc `Server` de `General`.
   *
   * Ils vivent dans `localStorage` (`oc.webui.auth`), pas dans `Config` : c'est un réglage de **ce
   * navigateur**, pas du serveur. Le formulaire n'a plus de popover : il n'a pas d'état d'ouverture.
   */
  const [authUser, setAuthUser] = createSignal(credentials?.username ?? "")
  const [authPass, setAuthPass] = createSignal(credentials?.password ?? "")

  const [attachments, setAttachments] = createSignal<Attachment[]>([])
  const [attachError, setAttachError] = createSignal<string | undefined>()

  /** Horloge figée par rendu : évite que chaque ligne recalcule un temps différent. */
  const now = () => Date.now()
  /**
   * L'horloge de ce qui **dure** : un battement d'une seconde, et seulement pendant qu'une session
   * travaille. Un raisonnement en cours affiche donc un temps qui avance au lieu d'un temps figé —
   * et rien ne bat au repos (aucun minuteur ne tourne).
   *
   * **Toutes** les sessions, pas seulement celle qui est ouverte : le rail affiche la durée écoulée
   * d'une session qu'on n'a pas ouverte, donc l'horloge doit battre pour elle aussi. La condition
   * portait sur `working()`, qui ne décrit que la session active — la durée du rail se serait figée.
   */
  const [tick, setTick] = createSignal(Date.now())
  createEffect(() => {
    if (!anyRunning()) return
    const timer = setInterval(() => setTick(Date.now()), 1000)
    onCleanup(() => clearInterval(timer))
  })

  // ---- Charpente : solveur de concession de DSH (`columns.ts`) ----
  // Les préférences sont l'état ; les largeurs rendues sont **dérivées**. C'est ce qui rend la
  // restauration au ré-élargissement automatique : rien n'est réécrit pendant une concession.
  const [viewport, setViewport] = createSignal(typeof window === "undefined" ? 1440 : window.innerWidth)
  const [sidebarPref, setSidebarPref] = createSignal(SIDEBAR_DEFAULT)
  const [narrowExpanded, setNarrowExpanded] = createSignal(false)

  const columns = () =>
    computeColumns(viewport(), effectiveSidebarPreference(viewport(), sidebarPref(), narrowExpanded()), DETAILS_DEFAULT)

  /**
   * Deux colonnes : le rail et la conversation. Le tiroir droit a **disparu** le 2026-11-02 —
   * une décision à prendre se pose au-dessus du champ (comme le contrat), donc il ne restait plus
   * rien à y mettre : une colonne pour rien est un endroit de plus où l'écran peut mentir.
   */
  const layoutStyle = () => ({
    "grid-template-columns": `${columns().sidebar}px minmax(0, 1fr)`,
  })

  /**
   * Glissement de la frontière rail/conversation. DSH précise que cette frontière est une **bande
   * de préhension invisible**, là où celle des détails garde une pilule visible.
   */
  const startSidebarDrag = (event: PointerEvent) => {
    event.preventDefault()
    const depart = event.clientX
    const largeurDepart = columns().sidebar
    const onMove = (move: PointerEvent) => {
      setSidebarPref(clampWidth(largeurDepart + (move.clientX - depart), SIDEBAR_MIN, SIDEBAR_MAX))
      // Un glissement manuel sous le seuil vaut ré-expansion explicite (`narrowExpanded` chez DSH).
      if (viewport() < 1024) setNarrowExpanded(true)
    }
    const onUp = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  /** Repli/dépli manuel : sous le seuil, un dépli explicite pose `narrowExpanded`. */
  const toggleSidebar = () => {
    if (sidebarPref() === 0) {
      setSidebarPref(SIDEBAR_DEFAULT)
      setNarrowExpanded(true)
      return
    }
    setSidebarPref(0)
    setNarrowExpanded(false)
  }

  /**
   * Every SDK method takes `directory` as a query parameter, so switching the working directory
   * needs no client rebuild — the value is threaded into each call instead.
   */
  const scope = () => (directory().trim() ? { directory: directory().trim() } : {})

  const loadPath = async () => {
    const result = await client.path.get(scope()).catch(() => undefined)
    // Observed shape: { home, state, config, worktree, directory } — not `cwd`/`root`.
    const data = (result as { data?: { directory?: string; worktree?: string; config?: string } } | undefined)?.data
    setServerPath(data?.directory ?? data?.worktree)
    // La racine du **projet**, gardée à part : c'est la base sous laquelle `/file/content` résout un
    // chemin. L'instance, elle, est le dossier courant (`packages/opencode`), qui ne contient pas
    // tous les fichiers du projet — s'en servir comme base rendrait illisibles la moitié des sources.
    setWorktree(data?.worktree)
    setConfigPath(data?.config)
  }

  /**
   * Les workspaces connus — la complétion du champ de dossier du rail.
   *
   * `/` est un projet maison du serveur, pas un lieu de travail : il n'aide pas la saisie.
   */
  const loadProjects = async () => {
    const result = await client.project.list({}).catch(() => undefined)
    const data = (result as { data?: Array<{ id?: string; worktree?: string; name?: string }> } | undefined)?.data
    if (!Array.isArray(data)) return
    /*
     * On garde l'**identifiant** et le **nom** avec le chemin, et pas seulement le chemin :
     * `PATCH /project/{id}` ne prend pas un chemin mais un identifiant, et c'est le **nom** qui
     * permet à un renommage de se voir sur la ligne du rail. Ne garder que le chemin rendait le
     * renommage impossible sans un second appel.
     */
    setProjects(
      data
        .filter((project) => Boolean(project.worktree) && project.worktree !== "/")
        .map((project) => ({ path: project.worktree as string, id: project.id, name: project.name })),
    )
  }

  /**
   * Les interpréteurs installés. `GET /pty/shells` pèse **353 octets** et n'est **pas dans le SDK**
   * — mesuré : « Request is not supported by this version of OpenCode Server ». On l'appelle donc
   * directement, par le même chemin que le reste : `/pty` est proxifié vers le serveur, et en
   * production l'UI est servie par lui (même origine).
   */
  const fetchShells = async () => {
    const response = await fetch(`${serverUrl}/pty/shells`).catch(() => undefined)
    if (!response?.ok) return undefined
    return (await response.json().catch(() => undefined)) as unknown
  }

  /**
   * Le catalogue des modèles, pour la **saisie**.
   *
   * `GET /config/providers` pèse 531 ko et 49 ms : c'est le prix d'un changement de modèle facile
   * depuis le champ, et il se paie une fois. La charge porte les clés des fournisseurs **en clair**,
   * donc elle est projetée dans les deux lignes suivantes et n'entre dans aucun signal — on ne garde
   * que les `{ value, label }` et les fenêtres de contexte.
   *
   * C'est aussi ce qui donne au remplissage du contexte sa **limite** : sans elle, la barre se tairait
   * au lieu d'afficher un « 0% » qui ferait croire à une fenêtre vide.
   */
  const loadModelCatalog = async () => {
    if (modelOptions().length > 0) return
    const result = await client.config.providers().catch(() => undefined)
    const payload = (result as { data?: unknown } | undefined)?.data
    setModelOptions(modelCatalog(payload))
    setModelLimits(modelContextLimits(payload))
  }

  /** Les agents proposables — payés à la première ouverture du choix, pas au montage. */
  const loadAgentOptions = async (): Promise<Choice[]> => {
    if (agentOptions().length > 0) return agentOptions()
    const result = await client.app.agents(scope()).catch(() => undefined)
    const data = (result as { data?: Agent[] } | undefined)?.data
    const choices = agentChoices(data)
    setAgentOptions(choices)
    return choices
  }

  /**
   * Le **schéma déclaré** de chaque outil, pour l'onglet `Schema` du panneau de détail.
   *
   * La route exige un couple `provider`/`model` : on prend celui de la saisie, qui est aussi celui des
   * messages. Elle pesait **61 ko** sur l'instance de développement — c'est le prix d'un onglet utile,
   * et il ne se paie qu'à l'ouverture de la vue `Trajectory`, jamais au montage.
   */
  const loadToolSchemas = async () => {
    if (Object.keys(toolSchemas()).length > 0) return
    const model = parseModelChoice(composerModel())
    if (!model) return
    const result = await client.tool
      .list({ provider: model.providerID, model: model.modelID, ...scope() })
      .catch(() => undefined)
    const data = (result as { data?: unknown } | undefined)?.data
    if (!Array.isArray(data)) return
    const map: Record<string, { description?: string; parameters?: unknown }> = {}
    for (const entry of data) {
      const tool = entry as { id?: unknown; description?: unknown; parameters?: unknown }
      if (typeof tool.id !== "string") continue
      map[tool.id] = {
        description: typeof tool.description === "string" ? tool.description : undefined,
        parameters: tool.parameters,
      }
    }
    setToolSchemas(map)
  }

  /** Les commandes du serveur — lues une fois, à la première frappe de `/`. */
  const loadCommands = async () => {
    if (commandOptions().length > 0) return
    const result = await client.command.list(scope()).catch(() => undefined)
    setCommandOptions(commandChoices((result as { data?: unknown } | undefined)?.data))
  }

  /** Les fichiers qui correspondent à une mention. Borné à 20 : une liste plus longue ne se lit pas. */
  const loadFiles = async (query: string) => {
    const result = await client.find.files({ query, limit: 20, ...scope() }).catch(() => undefined)
    const data = (result as { data?: unknown } | undefined)?.data
    setFileOptions(Array.isArray(data) ? data.filter((path): path is string => typeof path === "string") : [])
  }

  /**
   * Le contenu d'un fichier d'instructions injecté, quand il est **lisible d'ici**.
   *
   * `/file/content` résout `path` **sous la racine du projet** et rien d'autre : mesuré sur l'instance
   * de développement, un chemin absolu rend une chaîne vide, un chemin relatif sous la racine rend le
   * fichier, et un fichier **hors** du projet rend une erreur 500. Or les injections portent justement
   * des chemins absolus, dont `~/.config/opencodev2/AGENTS.md` — hors projet par nature. On ne tente
   * donc la lecture que pour ce qui est sous la racine, et `undefined` pour le reste : l'écran dit
   * « not readable from here » plutôt que d'afficher une boîte vide, ce qui serait un mensonge.
   */
  const loadInstructionSource = async (path: string): Promise<string | undefined> => {
    const base = worktree()
    const relative = base ? relativeTo(path, base) : undefined
    if (!relative) return undefined
    const result = await client.file.read({ path: relative, directory: base }).catch(() => undefined)
    const content = (result as { data?: { content?: string } } | undefined)?.data?.content
    return typeof content === "string" && content ? content : undefined
  }

  /**
   * Recale le menu sur ce qui est écrit et sur la position du curseur.
   *
   * Appelé à la frappe et après un déplacement du curseur, plutôt que depuis un `createEffect` : la
   * position du curseur n'est pas un signal, et en fabriquer un pour ça obligerait à le tenir à jour
   * sur chaque `clic`, `sélection` et `Tab` — c'est-à-dire à reproduire ce que le champ sait déjà.
   *
   * La recherche de fichiers est **temporisée** : une requête par frappe serait une requête par
   * caractère, alors que la réponse ne sert qu'à la liste qu'on regarde.
   */
  const refreshMenu = (text: string, caret: number) => {
    const slash = slashQuery(text)
    if (slash !== undefined) {
      clearTimeout(fileTimer)
      setMenu("commands")
      setMenuIndex(0)
      void loadCommands()
      return
    }
    const mention = mentionQuery(text, caret)
    if (mention) {
      setMentionRange({ start: mention.start, end: mention.end })
      setMenu("files")
      setMenuIndex(0)
      clearTimeout(fileTimer)
      fileTimer = setTimeout(() => void loadFiles(mention.query), 150)
      return
    }
    clearTimeout(fileTimer)
    setMentionRange(undefined)
    setMenu(undefined)
  }

  /** Ce que la liste ouverte propose, déjà réduit à deux colonnes : le nom, et le détail s'il y en a. */
  const suggestions = createMemo(() => {
    if (menu() === "commands") {
      return filterCommands(commandOptions(), slashQuery(draft()) ?? "").map((command) => ({
        name: `/${command.name}`,
        detail: command.description ?? command.source,
      }))
    }
    return fileOptions().map((path) => ({ name: path, detail: undefined as string | undefined }))
  })

  /**
   * Choisir une suggestion.
   *
   * Une commande **remplace tout le texte** : elle s'écrit en tête, et il n'y a donc rien à conserver
   * avant elle. Une mention, elle, remplace **son mot** — `lis @src/a.ts et compare` garde sa phrase.
   */
  const acceptSuggestion = (index: number) => {
    if (menu() === "commands") {
      const command = suggestions()[index]
      if (!command) return
      setDraft(commandInsert(command.name.replace(/^\//, "")))
      setMenu(undefined)
      input?.focus()
      return
    }
    const path = fileOptions()[index]
    const range = mentionRange()
    if (!path || !range) return
    const edit = replaceRange(draft(), range.start, range.end, fileInsert(path))
    setDraft(edit.text)
    setMenu(undefined)
    setMentionRange(undefined)
    // Le curseur se repose **après** le rendu : `setSelectionRange` s'applique au texte déjà posé.
    queueMicrotask(() => {
      input?.focus()
      input?.setSelectionRange(edit.caret, edit.caret)
    })
  }

  /**
   * Arrêter le travail en cours.
   *
   * L'agent est bloqué sur sa boucle, et c'est le serveur qui le dit (`session.status` → `busy`) : on
   * ne devine pas qu'il travaille, donc on ne devine pas non plus qu'il faut l'arrêter.
   */
  const abortRun = async () => {
    const sessionID = active()
    if (!sessionID) return
    await client.session.abort({ sessionID, ...scope() }).catch((cause: unknown) => setError(String(cause)))
  }

  /**
   * Le clavier du champ — dans l'ordre où les touches se disputent.
   *
   * Le menu **consomme** les flèches, `Entrée` et `Échap` tant qu'il est ouvert : sinon on déplacerait
   * le curseur sous la liste, et `Entrée` enverrait le message au lieu de choisir la ligne.
   */
  const onComposerKey = (event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) => {
    const element = event.currentTarget
    const rows = suggestions()
    if (menu() && rows.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault()
        setMenuIndex((index) => Math.min(index + 1, rows.length - 1))
        return
      }
      if (event.key === "ArrowUp") {
        event.preventDefault()
        setMenuIndex((index) => Math.max(index - 1, 0))
        return
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault()
        acceptSuggestion(menuIndex())
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        setMenu(undefined)
        return
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      void send()
      return
    }
    if (event.key === "Tab") {
      // `Tab` change l'agent. La liste se charge au premier appui et le changement suit **ce même
      // appui** : sans cela, la première pression ne ferait que charger la liste et il faudrait
      // appuyer deux fois pour voir un changement — ce qui se lit comme une panne.
      event.preventDefault()
      void loadAgentOptions().then((choices) => setComposerAgent((current) => nextChoice(choices, current)))
      return
    }
    if (event.key === "Escape") {
      // Deux `Échap` rapprochés arrêtent le travail ; un seul n'a rien fait de plus (le menu est
      // déjà fermé ci-dessus, ou il n'était pas ouvert).
      const now = Date.now()
      if (working() && isDoubleEscape(lastEscape, now)) {
        lastEscape = undefined
        void abortRun()
        return
      }
      lastEscape = now
      return
    }
    if (event.key === "ArrowUp" && element.selectionStart === 0 && element.selectionEnd === 0) {
      event.preventDefault()
      const step = historyStep(promptHistory(messages()), historyIndex(), "up")
      setHistoryIndex(step.index)
      setDraft(step.text)
      return
    }
    if (event.key === "ArrowDown" && historyIndex() >= 0) {
      event.preventDefault()
      const step = historyStep(promptHistory(messages()), historyIndex(), "down")
      setHistoryIndex(step.index)
      setDraft(step.text)
      return
    }
  }

  const loadSessions = async () => {
    const search = query().trim()
    /**
     * **Sans** `scope()` : le rail liste des *workspaces*, il lui faut donc les sessions de tous —
     * pas seulement celles du dossier courant. C'est la seule lecture qui réponde à « où ai-je
     * travaillé ? ». Le rattachement de chaque session à son workspace ne coûte aucun appel de plus :
     * `GET /session` porte déjà `directory`, et `GET /project` porte les workspaces.
     */
    const result = await client.session
      .list({ ...(search ? { search } : {}) })
      .catch((cause: unknown) => {
        setError(String(cause))
        return undefined
      })
    const data = (result as { data?: SessionSummary[] } | undefined)?.data
    if (Array.isArray(data)) setSessions(data)
  }

  /**
   * Le **plan** de la session : ses todos et son contrat de tâche.
   *
   * Deux routes pour une seule question — « où en est-on ? ». Les todos bougent souvent (l'agent les
   * réécrit à chaque étape), le contrat presque jamais ; les deux se relisent au même moment, quand
   * on ouvre une session ou quand le fil avance.
   *
   * Chacune échoue **pour son compte** : une session sans contrat n'a pas de `goalState`, et cela ne
   * doit pas empêcher ses todos de s'afficher.
   */
  const loadPlan = async (sessionID: string) => {
    const [todoResult, sessionResult] = await Promise.all([
      client.session.todo({ sessionID, ...scope() }).catch(() => undefined),
      client.session.get({ sessionID, ...scope() }).catch(() => undefined),
    ])
    setTodos(todosFrom(todoResult?.data))
    setContract(contractFrom(sessionResult?.data))
    // Conservé à part : c'est **lui** que l'écriture renvoie, complété de ce que l'écran a décidé.
    setRawGoal((sessionResult?.data as { goalState?: Record<string, unknown> } | undefined)?.goalState)
  }

  /**
   * Écrit le contrat de la session ouverte. Rend `true` si le serveur a accepté — le composant le
   * **dit** alors à l'écran, au lieu de le supposer.
   *
   * `PATCH /session/{id}` **remplace** le `goalState` : on repart de l'état brut et l'on n'y change
   * que ce que l'écran a décidé (`findings`, `completion`, `compaction` traversent tels quels). Le
   * vrai est ensuite relu : l'affichage doit être la réponse du serveur, jamais l'espoir de l'avoir
   * écrit.
   */
  const saveContract = async (draft: ContractDraft): Promise<boolean> => {
    const sessionID = active()
    const payload = contractPayload(rawGoal(), draft)
    if (!sessionID || !payload) return false
    const result = await client.session
      // Le SDK type `goalState` finement ; l'écran, lui, transporte l'objet du serveur tel quel et
      // n'en réécrit que trois champs. Ce cast dit exactement cela — et rien de plus.
      .update({
        sessionID,
        goalState: payload as Parameters<typeof client.session.update>[0]["goalState"],
        ...scope(),
      })
      .catch((cause: unknown) => {
        setError(String(cause))
        return undefined
      })
    if (!result) return false
    await loadPlan(sessionID)
    return true
  }

  const loadMessages = async (sessionID: string) => {
    // Le plan se relit avec le fil : c'est au même moment qu'on en a besoin, et l'agent réécrit ses
    // todos à chaque étape — un plan lu une seule fois à l'ouverture serait périmé en une minute.
    void loadPlan(sessionID)
    const result = await client.session.messages({ sessionID, ...scope() }).catch(() => undefined)
    const data = (result as { data?: Message[] } | undefined)?.data
    setThread(Array.isArray(data) ? data : [])
  }

  /**
   * La resynchronisation du fil porte **son propre garde-fou** : une relecture en vol au plus, une en
   * attente au plus (la dernière demande gagne), et un jeton monotone pour qu'une réponse ancienne
   * n'écrase pas un état plus récent.
   *
   * Sans cela, chaque événement non applicable lançait une lecture complète — une session en cours de
   * réponse en produit plusieurs par seconde — et deux réponses concurrentes écrivaient dans le même
   * signal : la plus lente gagnait, donc le fil reculait sous les yeux de l'utilisateur, sans erreur.
   */
  const reloadGate = createReloadGate()
  const threadTickets = createTicketGuard()

  /**
   * Le fil s'applique **au plus une fois par image**.
   *
   * Mesuré le 2026-10-17 pendant une longue tâche : le serveur émettait 75 `message.part.delta` par
   * seconde. Chaque delta appliqué écrit le signal des messages, donc recalcule les tours et rend le
   * fil : l'onglet a bloqué **12 388 ms** sur une image et n'a plus répondu à `Runtime.evaluate`
   * pendant plus de 10 s. Le débit vient du serveur et la tâche est légitime ; c'est la page qui
   * doit absorber le flot. Une image ne rend donc que **le dernier** état, les deltas intermédiaires
   * étant fusionnés — exactement ce que `createReloadGate` fait pour les relectures.
   */
  const threadGate = createLatestGate<Message[]>()
  let threadFrame: number | undefined
  const scheduleThread = () => {
    if (threadFrame !== undefined) return
    threadFrame = requestAnimationFrame(() => {
      threadFrame = undefined
      const next = threadGate.flush()
      if (next) setMessages(next)
    })
  }
  const applyThread = (next: Message[]) => {
    threadGate.push(next)
    scheduleThread()
  }
  /**
   * Écriture du fil **hors flot** : une relecture REST, une session vidée. La porte est vidée avant,
   * car une valeur différée plus ancienne écraserait l'état autoritaire qu'on vient d'obtenir.
   */
  const setThread = (next: Message[]) => {
    threadGate.reset()
    setMessages(next)
  }

  const reloadThread = (sessionID: string) => {
    reloadGate.request(sessionID, async (key) => {
      const ticket = threadTickets.issue()
      // Le plan se relit avec le fil, comme dans `loadMessages`.
      void loadPlan(key)
      const result = await client.session.messages({ sessionID: key, ...scope() }).catch(() => undefined)
      // Le jeton se vérifie **après** l'attente : c'est la réponse la plus récente qui écrit.
      if (!threadTickets.accept(ticket)) return
      const data = (result as { data?: Message[] } | undefined)?.data
      if (Array.isArray(data)) setThread(data)
    })
  }

  /**
   * L'état d'activité, relu par REST (`GET /session/status`).
   *
   * Il ne venait que du flux : un `session.idle` manqué pendant une coupure laissait l'écran sur
   * « travail en cours » indéfiniment alors que l'agent avait fini depuis longtemps. La route
   * **existe** (groupe `session`, identifiant `session.status`, valeurs `idle` / `busy` / `retry`) et
   * le CLI s'en sert déjà quand l'événement manque (`cli/cmd/run/stream.transport.ts:10`). L'appel
   * passe par `fetch` direct, comme `/pty/shells` : c'est le chemin dont la preuve est faite ici
   * (`200` et un corps JSON **par le proxy Vite** — un `200` qui rendrait `index.html` serait un échec
   * muet, cf. `API_PREFIXES`), et la forme rendue est celle du serveur, pas celle qu'un wrapper
   * suppose.
   *
   * Lue **à la reconnexion seulement** — jamais en boucle : les événements restent la voie normale.
   */
  const loadActivity = async () => {
    const query = new URLSearchParams(scope() as Record<string, string>).toString()
    const response = await fetch(`${serverUrl}/session/status${query ? `?${query}` : ""}`, {
      headers: authHeaders(credentials),
    }).catch(() => undefined)
    if (!response?.ok) return
    const data = (await response.json().catch(() => undefined)) as unknown
    // Toute la carte, pas une seule clé : c'est ce qui permet au rail de dire quelle session tourne
    // sans qu'on l'ouvre. La réponse a déjà la bonne forme (`{ [sessionID]: { type } }`).
    setActivities(activitiesFromStatus(data))
  }

  /**
   * Les **sous-agents** d'une session (ADR-012).
   *
   * Le SDK n'expose pas `children` (`client.session` n'a que abort/create/delete/get/messages/todo/
   * update) alors que la route existe côté serveur (`handlers/session.ts:109`, `GET
   * /session/{id}/children`). On l'appelle donc en `fetch` direct, comme `/session/status` : même
   * chemin prouvé, même forme rendue par le serveur.
   *
   * Lu **à l'ouverture d'une session**, pas en boucle : une session enfant ne se crée pas sans
   * qu'un tour soit en cours, et la relire à chaque rendu coûterait un appel par frappe.
   *
   * `parentOf` est retenu au passage : c'est la seule source qui dise d'où vient un enfant, et elle
   * sert au fil d'Ariane. `SessionSummary` ne porte pas `parentID`, donc l'information n'existe
   * qu'ici — la perdre rendrait un sous-agent impossible à refermer.
   */
  const loadChildren = async (sessionID: string) => {
    const query = new URLSearchParams(scope() as Record<string, string>).toString()
    const response = await fetch(`${serverUrl}/session/${sessionID}/children${query ? `?${query}` : ""}`, {
      headers: authHeaders(credentials),
    }).catch(() => undefined)
    if (!response?.ok) return
    const data = (await response.json().catch(() => undefined)) as unknown
    if (!Array.isArray(data)) return
    const children = data as SessionSummary[]
    setChildrenOf((current) => ({ ...current, [sessionID]: children }))
    setParentOf((current) => {
      const next = { ...current }
      for (const child of children) if (child?.id) next[child.id] = sessionID
      return next
    })
  }

  const loadPermissions = async () => {
    const result = await client.permission.list(scope()).catch(() => undefined)
    const data = (result as { data?: PermissionRequest[] } | undefined)?.data
    if (Array.isArray(data)) setPermissions(data)
  }

  /** La question qui bloque la session ouverte : c'est elle, et elle seule, qui s'affiche dans le fil. */
  const activeQuestion = () => questions().find((item) => item.sessionID === active())
  const answersFor = (request: QuestionRequest) => answers()[request.id] ?? emptyAnswers(request)

  /**
   * Les questions en attente — lues au montage et à la reconnexion, comme les permissions.
   *
   * Un `question.asked` manqué pendant une coupure laisserait l'agent **bloqué** sans que rien ne
   * l'indique à l'écran : c'est le même défaut que celui trouvé en P5 sur les permissions, et il se
   * traite de la même façon.
   */
  const loadQuestions = async () => {
    const result = await client.question.list(scope()).catch(() => undefined)
    const data = (result as { data?: QuestionRequest[] } | undefined)?.data
    if (Array.isArray(data)) setQuestions(data)
  }

  /**
   * Répondre — la seule écriture du fil.
   *
   * La question est retirée **avant** l'appel : c'est l'état que l'utilisateur vient de produire. Si
   * l'appel échoue, `loadQuestions` la fait revenir — une réponse perdue ne doit pas ressembler à une
   * réponse envoyée, sinon l'agent attend sans que rien ne le montre.
   */
  const answerQuestion = async (request: QuestionRequest) => {
    const payload = answersFor(request)
    setQuestions((current) => dropQuestion(current, request.id))
    const result = await client.question
      .reply({ requestID: request.id, answers: payload, ...scope() })
      .catch(() => undefined)
    if (!result) {
      setError("The answer could not be sent.")
      void loadQuestions()
    }
  }

  const rejectQuestion = async (request: QuestionRequest) => {
    setQuestions((current) => dropQuestion(current, request.id))
    const result = await client.question.reject({ requestID: request.id, ...scope() }).catch(() => undefined)
    if (!result) {
      setError("The question could not be dismissed.")
      void loadQuestions()
    }
  }

  /**
   * Configuration : trois appels, tous facultatifs. Un serveur qui n'expose pas l'un d'eux ne
   * casse pas la feuille — la section correspondante reste vide, ce qui est exact.
   *
   * `GET /provider` n'est **pas** appelé : il rend 6,7 Mo (228 fournisseurs, 8 775 modèles) pour
   * deux nombres qui ne changent aucune décision. Mesuré : c'est lui qui gelait l'ouverture.
   */
  /**
   * Les réglages — une section à la fois.
   *
   * C'est ce qui répond à « éviter de charger la page de settings » : chaque section ne lit que ce
   * qu'elle montre. `GET /agent` (1,27 Mo) n'est lu que si l'on ouvre « agents » ; `GET /provider`
   * (6,7 Mo) n'est **jamais** lu, `/provider/auth` donne les méthodes pour quelques kilo-octets.
   */
  const loadSettings = async (section: SettingsSectionKey) => {
    setSettingsNotice(undefined)
    setSettingsError(undefined)

    /**
     * Les sections déclarées — `general`, `behavior`, `tools`. Elles ne lisent que la configuration.
     *
     * `general` lit **en plus** les trois listes de choix, parce que quatre de ses cinq réglages sont
     * des `select` : modèles, agents, interpréteurs. Le prix est mesuré et assumé :
     *
     *   config           19 ko     4 ms
     *   config/providers 531 ko   49 ms   → 7 fournisseurs, 696 modèles
     *   agent           1,27 Mo   37 ms   → 34 agents, six primaires
     *   pty/shells       353 o   110 ms   → 4 interpréteurs
     *
     * soit ~1,8 Mo, **une fois**, à l'ouverture de la page. `GET /provider` (6,7 Mo, 1 198 ms) n'est
     * jamais appelé : il fait le même travail pour douze fois le prix.
     *
     * `models` a disparu de cette liste avec la section : ses trois clés vivent dans `general`.
     */
    if (section === "general" || section === "behavior" || section === "tools") {
      const general = section === "general"
      /**
       * **Cache de session.** La page relisait 531 ko de modèles **et** 1,27 Mo d'agents à chaque
       * ouverture — 1,8 Mo pour deux listes qui ne changent que si l'on écrit quelque chose. On ne
       * les redemande donc que si on ne les a pas.
       *
       * L'invalidation est faite par le **writer** qui peut les changer, et par lui seul :
       * `saveProvider` (authentifier un fournisseur change les modèles qu'il propose) et `saveAgent`.
       * C'est ce qui rend le cache sûr : sans un point d'invalidation nommé, il montrerait une liste
       * incomplète jusqu'au redémarrage — le piège qu'on cherche à ne pas poser.
       *
       * Les interpréteurs ne sont **pas** cachés : 353 octets, il n'y a rien à économiser.
       */
      const needModels = general && modelOptions().length === 0
      const needAgents = general && agents().length === 0
      const [configResult, providersResult, shellsResult, agentResult] = await Promise.all([
        client.global.config.get().catch(() => undefined),
        needModels ? client.config.providers().catch(() => undefined) : Promise.resolve(undefined),
        general ? fetchShells() : Promise.resolve(undefined),
        needAgents ? client.app.agents(scope()).catch(() => undefined) : Promise.resolve(undefined),
      ])
      const data = (configResult as { data?: Record<string, unknown> } | undefined)?.data
      if (data) {
        setConfig(data)
        // Les saisies en cours sont abandonnées : la config relue est la vérité.
        setSpecDrafts({})
      }
      if (general) {
        // **Projection immédiate.** La charge de `/config/providers` porte les clés des fournisseurs
        // en clair ; elle ne survit pas à cette ligne et n'entre dans aucun signal.
        if (needModels) setModelOptions(modelCatalog((providersResult as { data?: unknown } | undefined)?.data))
        setShellOptions(shellChoices(shellsResult))
        const agentData = (agentResult as { data?: Agent[] } | undefined)?.data
        if (Array.isArray(agentData)) setAgents(agentData)
      }
      return
    }

    if (section === "providers") {
      // La grille a besoin des **noms**, du compte de modèles et de l'état de chaque fournisseur :
      // `/provider/auth` ne les porte pas. On lit donc `/config/providers` (531 ko, 49 ms) — le même
      // appel que `General` — et on projette aussitôt, parce que la charge porte les clés en clair.
      const need = providerRows().length === 0
      const [authResult, providersResult, configResult] = await Promise.all([
        client.provider.auth(scope()).catch(() => undefined),
        need ? client.config.providers().catch(() => undefined) : Promise.resolve(undefined),
        // La config est lue **ici aussi** : c'est elle qui porte `provider.<id>` — l'adresse, le
        // paquet npm, `discover`, la liste d'exclusions et les modèles écrits à la main. Sans elle,
        // le détail ne saurait ni ce qui est déjà réglé, ni quoi réécrire.
        client.global.config.get().catch(() => undefined),
      ])
      setProviderAuth((authResult as { data?: ProviderAuth } | undefined)?.data)
      const configData = (configResult as { data?: Record<string, unknown> } | undefined)?.data
      if (configData) setConfig(configData)
      const payload = (providersResult as { data?: unknown } | undefined)?.data
      if (payload) {
        // **Projection immédiate** : rien de ce qui suit ne garde la charge. `ready` est un booléen,
        // jamais la clé qui le rend vrai.
        const rows = providerSummaries(payload)
        setProviderRows(rows)
        const index: Record<string, Choice[]> = {}
        for (const row of rows) index[row.id] = providerModelChoices(payload, row.id)
        setProviderModels(index)
      }
      return
    }

    if (section === "agents") {
      // La config est relue **ici aussi** : la carte `agent` vit dedans, et configurer un agent sans
      // l'avoir lue écraserait les entrées existantes au lieu de les modifier.
      const [configResult, agentResult] = await Promise.all([
        client.global.config.get().catch(() => undefined),
        client.app.agents(scope()).catch(() => undefined),
      ])
      const configData = (configResult as { data?: Record<string, unknown> } | undefined)?.data
      if (configData) setConfig(configData)
      const agentData = (agentResult as { data?: Agent[] } | undefined)?.data
      if (Array.isArray(agentData)) setAgents(agentData)
      return
    }

    if (section === "mcp") {
      const result = await client.mcp.status(scope()).catch(() => undefined)
      const data = (result as { data?: Record<string, McpState> } | undefined)?.data
      if (data) setMcp(data)
      return
    }

    await loadPlugins()
  }

  /** Le modèle déclaré pour un agent, lu dans la carte de configuration. */
  const agentModelOf = (name: string) => agentModel(config().agent?.[name])

  /** Un agent est-il désactivé ? */
  const agentDisabledOf = (name: string) => agentDisabled(config().agent?.[name])

  /**
   * Configurer un agent — `PATCH /global/config` avec la carte `agent` **entière**.
   *
   * Envoyer seulement l'agent modifié écraserait les 33 autres si le serveur **remplace** la carte
   * au lieu de la fusionner. On ne connaît pas cette sémantique, donc on n'en dépend pas : la carte
   * complète donne le même résultat dans les deux cas.
   */
  const saveAgent = async (name: string, changes: Record<string, unknown>, label: string) => {
    setSettingsBusy(`agent:${name}`)
    setSettingsError(undefined)
    setSettingsNotice(undefined)
    const result = await client.global.config
      .update({
        // Le schéma généré nomme les 21 champs d'`AgentConfig` ; notre carte reste délibérément
        // `Record<string, unknown>` — on ne recopie pas le schéma à la main, il divergerait au
        // premier changement. Le cast est étroit : il ne porte que sur cette carte.
        config: { agent: agentPatch(config().agent, name, changes) as Record<string, never> },
      })
      .catch((cause: unknown) => {
        setSettingsError(String(cause))
        return undefined
      })
    setSettingsBusy(undefined)
    if (result) {
      setAgentDrafts((current) => ({ ...current, [name]: "" }))
      // Le modèle ou l'état d'un agent vient de changer : le cache d'agents devient faux.
      setAgents([])
      await loadSettings("agents")
      setSettingsNotice(`${label} saved`)
    }
  }

  const toggleAgent = (name: string, disabled: boolean) =>
    void saveAgent(name, { disable: disabled }, `agent ${name}`)

  const openConfig = () => {
    setConfigOpen(true)
    void loadSettings(settingsSection())
  }

  /** L'entrée `plugins` du rail **ouvre** la section où ils s'ajoutent et se retirent. */
  const openPlugins = () => {
    selectSection("plugins")
    setConfigOpen(true)
  }

  const selectSection = (key: SettingsSectionKey) => {
    setSettingsSection(key)
    void loadSettings(key)
  }

  /**
   * Les réglages **déclarés** (modèles, général, comportement, outils) se rendent d'un seul bloc :
   * le composant ne fait que rendre, la donnée dit quoi montrer. Ajouter un réglage, c'est ajouter
   * une entrée dans `SETTING_SPECS` — pas une ligne de JSX.
   */
  const specDraft = (spec: SettingSpec) => specDrafts()[spec.key] ?? settingDisplay(spec, config()[spec.key])
  const setSpecDraft = (key: string, value: string) =>
    setSpecDrafts((current) => ({ ...current, [key]: value }))

  /**
   * Les choix d'un réglage déclaré — l'aiguillage par **source**, une seule fois.
   *
   * Un réglage ne sait pas d'où vient sa liste, et le contrôle non plus : les deux reçoivent des
   * `Choice`. C'est ici, et seulement ici, que « models » veut dire `/config/providers`.
   */
  const optionsOf = (spec: SettingSpec): Choice[] => {
    if (spec.source === "models") return modelOptions()
    if (spec.source === "shells") return shellOptions()
    if (spec.source === "agents") return agentChoices(agents())
    return []
  }
  const commitSpec = (spec: SettingSpec, raw: string | boolean) =>
    void saveConfig({ [spec.key]: settingValue(spec, raw) }, spec.label)

  /** Les identifiants du fournisseur ouvert, extraits de la carte plate et préfixée. */
  const providerValuesFor = (id: string) => scopedValues(providerValues(), id)

  /**
   * Chercher un fournisseur — le **seul** moment où le catalogue se paie.
   *
   * `GET /provider` rend 6,7 Mo en 1 198 ms (228 fournisseurs, 8 775 modèles). La grille au repos
   * montre les sept qu'on a ; on ne cherche dans le catalogue que pour ajouter ce qu'on n'a pas, donc
   * le poids suit l'intention au lieu de précéder l'écran. Une fois par session : le catalogue ne
   * change pas sous nos pieds, et un rechargement le vide.
   */
  const searchProviders = (value: string) => {
    setProviderQuery(value)
    if (!value.trim() || providerCatalog().length > 0 || catalogPending()) return
    setCatalogPending(true)
    void client.provider
      .list(scope())
      .then((result) => setProviderCatalog(catalogSummaries((result as { data?: unknown } | undefined)?.data)))
      .catch(() => setProviderCatalog([]))
      .finally(() => setCatalogPending(false))
  }

  /** Le réglage `model` — le contrôle « default for new sessions » du détail d'un fournisseur. */
  const modelSpec = () => (SETTING_SPECS.general ?? []).find((spec) => spec.key === "model")

  /**
   * Le pied de la page General — **deux faits** qu'aucun autre écran ne donne : où les réglages sont
   * réellement écrits, et quelle version du serveur les sert.
   *
   * Le fichier est `opencode.jsonc` et non `config.json` : mesuré, c'est le `.jsonc` qui gagne sur le
   * `.json`, quel que soit le mtime (`config.ts:578-580`), et c'est là que le TUI écrit. Dire
   * « enregistré » sans dire où est exactement le défaut qui coûte une heure de recherche.
   */
  const generalFootnote = () => {
    const facts: string[] = []
    const dir = configPath()
    const version = health()?.version
    if (dir) facts.push(`written to ${dir}\\opencode.jsonc`)
    if (version) facts.push(`server ${version}`)
    return facts.length > 0 ? facts.join(" · ") : undefined
  }

  /**
   * Écrire la configuration — **globale**, et en forme **imbriquée**.
   *
   * Deux défauts corrigés ici, tous deux silencieux :
   *
   *   1. **La forme.** Le SDK attend `{ config: { … } }` (`{ key: "config", map: "body" }`) et non
   *      un patch à plat. Envoyer `{ model: "…" }` faisait chercher `parameters.config`, ne rien
   *      trouver, et envoyer un **corps vide** — donc un `200` pour une écriture nulle.
   *   2. **La cible.** `PATCH /config` écrit la config **du projet** : mesuré, il **matérialise un
   *      `config.json` à la racine du dépôt** là où il n'y en avait aucun. Un panneau de réglages
   *      configure l'outil, pas un dépôt — c'est `/global/config` qui convient, et il ne dépose
   *      rien dans l'arbre de travail.
   */
  const saveConfig = async (patch: Record<string, unknown>, label: string, reload: SettingsSectionKey = "general") => {
    setSettingsBusy(label)
    setSettingsError(undefined)
    setSettingsNotice(undefined)
    const result = await client.global.config
      .update({ config: patch })
      .catch((cause: unknown) => {
        setSettingsError(String(cause))
        return undefined
      })
    setSettingsBusy(undefined)
    if (result) {
      // Le rechargement **avant** la notice : `loadSettings` commence par effacer les messages, donc
      // poser la notice d'abord la faisait disparaître aussitôt — un succès qui ne se voyait jamais.
      await loadSettings(reload)
      setSettingsNotice(`${label} saved`)
    }
  }

  /**
   * Enregistrer une clé : `PUT /auth/{providerID}`, corps `ApiAuth`.
   *
   * `authBody` rend `undefined` sur un champ vide — et on n'écrit alors **rien** : écrire une clé
   * vide écraserait une clé valide.
   */
  const saveProvider = async (providerID: string, method: AuthMethod) => {
    const body = authBody(method, providerValuesFor(providerID))
    if (!body) {
      setSettingsError("empty field — nothing was written")
      return
    }
    setSettingsBusy(`provider:${providerID}`)
    setSettingsError(undefined)
    setSettingsNotice(undefined)
    const result = await client.auth.set({ providerID, ...body }).catch((cause: unknown) => {
      setSettingsError(String(cause))
      return undefined
    })
    setSettingsBusy(undefined)
    if (result) {
      // Une clé ajoutée change les modèles que ce fournisseur propose : le cache devient faux.
      setModelOptions([])
      setSettingsNotice(`${providerID} saved`)
      setProviderValues({})
    }
  }

  /**
   * L'entrée de configuration d'un fournisseur, telle que le **fichier** la porte.
   *
   * C'est la seule source pour ce qui n'est pas un identifiant : `baseURL`, `npm`, `discover`,
   * `blacklist`. La clé, elle, n'est jamais lue — `/config/providers` la rend en clair, et rien ici
   * n'en retient la valeur.
   */
  const providerEntry = (id: string): Record<string, unknown> => {
    const providers = config()?.provider
    if (!providers || typeof providers !== "object") return {}
    const entry = (providers as Record<string, unknown>)[id]
    return entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {}
  }

  /**
   * La grille : ce que le serveur a **chargé**, plus ce que la configuration **déclare**.
   *
   * Sans cette fusion, un fournisseur qu'on vient de créer disparaîtrait de l'écran aussitôt : la
   * liste du serveur ne bouge pas parce qu'un fichier a changé. L'écran dirait « créé » puis ne
   * montrerait rien — le pire des deux mensonges.
   */
  const providerGrid = createMemo(() => mergeDeclared(providerRows(), config()))

  /** La connexion affichée : ce que le fichier porte, recouvert par ce qui est en cours de saisie. */
  const connectionFor = (id: string): Record<string, string> => {
    const entry = providerEntry(id)
    const options =
      entry.options && typeof entry.options === "object" ? (entry.options as Record<string, unknown>) : {}
    const fromFile: Record<string, string> = {}
    if (typeof options.baseURL === "string") fromFile.baseURL = options.baseURL
    if (typeof entry.npm === "string") fromFile.npm = entry.npm
    return { ...fromFile, ...providerValuesFor(id) }
  }

  /** Les modèles exclus — le seul levier d'exclusion du serveur, et il remplace la liste entière. */
  const excludedFor = (id: string): string[] => {
    const list = providerEntry(id).blacklist
    return Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === "string") : []
  }

  /**
   * Les modèles affichés : ceux du serveur, plus ceux **écrits à la main**.
   *
   * Un modèle déclaré dans `provider.<id>.models` n'apparaît pas dans `/config/providers` tant que le
   * serveur n'a pas rechargé ses fournisseurs : sans cette fusion, « add model » semblerait n'avoir
   * rien fait — et on le referait.
   */
  const modelsFor = (id: string): Choice[] => {
    const fromServer = providerModels()[id] ?? []
    const declared = providerEntry(id).models
    if (!declared || typeof declared !== "object") return fromServer
    const known = new Set(fromServer.map((entry) => entry.value))
    const extra: Choice[] = []
    for (const [modelID, raw] of Object.entries(declared as Record<string, unknown>)) {
      if (known.has(modelID)) continue
      const name = raw && typeof raw === "object" ? (raw as { name?: unknown }).name : undefined
      extra.push({ value: modelID, label: typeof name === "string" && name.trim() ? name.trim() : modelID })
    }
    return [...fromServer, ...extra]
  }

  /**
   * Déclarer un fournisseur que le catalogue ignore : `provider.<id>` dans `/global/config`.
   *
   * L'ajout est **sans retour** par l'API — il n'existe ni `PUT` ni `DELETE` sur `/config` ni sur
   * `/global/config`, seulement un `PATCH` qui fusionne. C'est écrit à l'écran, à côté du bouton :
   * un geste qu'on ne peut pas défaire se dit avant le clic, pas après.
   */
  const createProvider = async () => {
    const draft = providerDraft()
    const patch = providerPatch(draft.id ?? "", { npm: draft.npm, baseURL: draft.baseURL })
    if (!patch) {
      setSettingsError("a provider needs an id, and something to speak with")
      return
    }
    const id = providerId(draft.id ?? "")
    await saveConfig(patch, `provider ${id}`, "providers")
    setProviderNewOpen(false)
    setProviderDraft(newProviderDraft())
    setProviderSelected(id)
  }

  /** L'adresse : `provider.<id>.options.baseURL` — le **second** magasin, distinct de la clé. */
  const saveConnection = async (id: string) => {
    const values = providerValuesFor(id)
    const patch = providerPatch(id, { baseURL: values.baseURL, npm: values.npm })
    if (!patch) {
      setSettingsError("empty field — nothing was written")
      return
    }
    await saveConfig(patch, `${id} connection`, "providers")
  }

  /** La découverte : le serveur ira lire `GET {baseURL}/models` lui-même, au prochain chargement. */
  const setDiscover = async (id: string, on: boolean) => {
    const patch = discoverPatch(id, on)
    if (patch) await saveConfig(patch, `${id} discovery`, "providers")
  }

  /** Un modèle à la main — précisément ce que la découverte ne sait pas décrire. */
  const addModel = async (id: string, modelID: string) => {
    const patch = modelPatch(id, modelID)
    if (patch) await saveConfig(patch, `${id} model`, "providers")
  }

  /**
   * Exclure un modèle — ou le remettre.
   *
   * Ce n'est pas un état du modèle : `ModelStatus` vaut `alpha|beta|deprecated|active` et il n'existe
   * pas de « désactivé ». Le levier du serveur est la liste `blacklist`, et un tableau est **remplacé**
   * par la fusion de configuration : on écrit donc la liste entière, recalculée depuis celle qu'on vient
   * de lire.
   */
  const excludeModel = async (id: string, modelID: string, excluded: boolean) => {
    const patch = blacklistPatch(id, toggleModel(excludedFor(id), modelID, excluded))
    if (patch) await saveConfig(patch, `${id} models`, "providers")
  }

  /** Ajouter un plugin : `POST /plugin`, corps `{ spec }`. */
  const addPlugin = async () => {
    const spec = pluginSpec().trim()
    if (!spec) return
    setSettingsBusy("plugin")
    setSettingsError(undefined)
    setSettingsNotice(undefined)
    const result = await client.plugin.add({ spec, ...scope() }).catch((cause: unknown) => {
      setSettingsError(String(cause))
      return undefined
    })
    setSettingsBusy(undefined)
    if (result) {
      setSettingsNotice("plugin added")
      setPluginSpec("")
      await loadPlugins()
    }
  }

  /** Retirer un plugin : `DELETE /plugin/{spec}`. */
  const removePlugin = async (spec: string) => {
    setSettingsBusy("plugin")
    setSettingsError(undefined)
    setSettingsNotice(undefined)
    const result = await client.plugin.remove({ spec, ...scope() }).catch((cause: unknown) => {
      setSettingsError(String(cause))
      return undefined
    })
    setSettingsBusy(undefined)
    if (result) {
      setSettingsNotice("plugin removed")
      await loadPlugins()
    }
  }

  const selectSession = async (sessionID: string) => {
    setActive(sessionID)
    setError(undefined)
    // Autre session : les identifiants de messages qui y sont gardés n'ont rien à faire ici.
    turnCache.clear()
    await loadMessages(sessionID)
    // Les sous-agents de cette session (ADR-012) : lus à l'ouverture, pas à chaque rendu.
    void loadChildren(sessionID)
  }

  const createSession = async (directory?: string) => {
    /**
     * Le dossier est un **paramètre**, pas le contexte courant : le bouton porté par une ligne de
     * workspace ouvre une session *chez ce dossier*, sans exiger de l'avoir d'abord choisi.
     */
    const target = directory?.trim() ? { directory: directory.trim() } : scope()
    const result = await client.session.create(target).catch((cause: unknown) => {
      setError(String(cause))
      return undefined
    })
    const created = (result as { data?: SessionSummary } | undefined)?.data
    await loadSessions()
    if (created?.id) await selectSession(created.id)
  }

  const startRename = (session: SessionSummary) => {
    setRenaming(session.id)
    setRenameDraft(session.title ?? "")
  }

  const commitRename = async () => {
    const sessionID = renaming()
    if (!sessionID) return
    const title = renameDraft().trim()
    setRenaming(undefined)
    if (!title) return
    await client.session.update({ sessionID, title, ...scope() }).catch((cause: unknown) => setError(String(cause)))
    await loadSessions()
  }

  const removeSession = async (session: SessionSummary) => {
    setConfirming(undefined)
    await client.session.delete({ sessionID: session.id, ...scope() }).catch((cause: unknown) => {
      setError(String(cause))
      return undefined
    })
    if (active() === session.id) {
      setActive(undefined)
      setThread([])
    }
    await loadSessions()
  }

  const replyPermission = async (request: PermissionRequest, reply: PermissionReply) => {
    // Optimistic removal: the server also emits `permission.replied`, which is authoritative.
    setPermissions((current) => dropPermission(current, request.id))
    const result = await client.permission
      .reply({ requestID: request.id, reply, ...scope() })
      .catch((cause: unknown) => {
        setError(String(cause))
        return undefined
      })
    if (!result) await loadPermissions()
    const sessionID = active()
    if (sessionID) await loadMessages(sessionID)
  }

  /**
   * Lit un fichier en data URL — la forme que `FilePartInput.url` attend, relevée dans le SDK et
   * confirmée par l'usage de l'app existante (`build-request-parts.ts:190`, `url: attachment.dataUrl`).
   */
  const readAsDataUrl = (file: File, mime: string) =>
    new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.addEventListener("error", () => resolve(""))
      reader.addEventListener("load", () => {
        const value = typeof reader.result === "string" ? reader.result : ""
        const separator = value.indexOf(",")
        resolve(separator === -1 ? "" : `data:${mime};base64,${value.slice(separator + 1)}`)
      })
      reader.readAsDataURL(file)
    })

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setAttachError(undefined)
    const accepted: Attachment[] = []
    for (const file of Array.from(files)) {
      const mime = file.type || "application/octet-stream"
      const problem = validateAttachment({ size: file.size, mime, filename: file.name })
      if (problem) {
        setAttachError(problem)
        continue
      }
      const dataUrl = await readAsDataUrl(file, mime)
      if (!dataUrl) {
        setAttachError(`Lecture impossible : « ${file.name} »`)
        continue
      }
      accepted.push({
        id: `${file.name}:${file.size}:${accepted.length}`,
        mime,
        filename: file.name,
        dataUrl,
        size: file.size,
      })
    }
    if (accepted.length) setAttachments((current) => [...current, ...accepted])
  }

  const removeAttachment = (id: string) => setAttachments((current) => current.filter((item) => item.id !== id))

  const send = async (event?: { preventDefault: () => void }) => {
    event?.preventDefault()
    const sessionID = active()
    const text = draft().trim()
    const files = attachments()
    if (!sessionID || (!text && files.length === 0)) return
    setDraft("")
    setAttachments([])
    setAttachError(undefined)
    const parts = [...(text ? [{ type: "text" as const, text }] : []), ...files.map(buildFilePart)]
    // Le modèle et l'agent partent avec le message : c'est ce qui rend le changement effectif ici et
    // maintenant, sans toucher à la configuration. Absents, le serveur applique son défaut.
    const model = parseModelChoice(composerModel())
    const result = await client.session
      .promptAsync({
        sessionID,
        parts,
        ...(model ? { model } : {}),
        ...(composerAgent() ? { agent: composerAgent() } : {}),
        ...scope(),
      })
      .catch((cause: unknown) => {
        setError(String(cause))
        return undefined
      })
    if (result) await loadMessages(sessionID)
  }

  const applyDirectory = (value: string) => {
    setDirectory(value)
    const trimmed = value.trim()
    if (trimmed) localStorage.setItem(DIR_KEY, trimmed)
    else localStorage.removeItem(DIR_KEY)
    setActive(undefined)
    setThread([])
    turnCache.clear()
    void loadPath()
    void loadSessions()
    void loadPermissions()
  }

  /**
   * « Nouvelle session dans ce dossier » — le geste porté par une ligne de workspace.
   *
   * Le dossier devient le lieu de travail **avant** la création : le client envoie `directory` à
   * chaque appel, donc créer ailleurs sans le dire laisserait la page dans un contexte qui ne
   * correspond plus à la session affichée.
   */
  const newSessionIn = (folder: string) => {
    applyDirectory(folder)
    void createSession(folder)
  }

  const toggle = (id: string) => setExpanded((current) => ({ ...current, [id]: !current[id] }))

  /**
   * Un dossier est **replié** par défaut, sauf celui où l'on travaille.
   *
   * Relevé sur la référence (2026-11-02) : sa liste est une suite de dossiers, sans les sessions
   * dessous — et c'est ce qui la rend lisible avec sept workspaces. La nôtre dépliait tout le monde :
   * un seul dossier mangeait quatre lignes de sessions plus un « show 96 more sessions », donc la
   * liste des *lieux* disparaissait derrière les *titres* d'un seul. Le dossier courant, lui, reste
   * ouvert : on doit voir la session où l'on est sans cliquer.
   */
  const groupOpen = (key: string, current?: boolean) => groupsOpen()[key] ?? Boolean(current)
  const toggleGroup = (key: string, current?: boolean) =>
    setGroupsOpen((state) => ({ ...state, [key]: !groupOpen(key, current) }))

  /**
   * Les plugins seulement — les seuls accès hors session.
   *
   * Ils se lisent au montage : `GET /plugin` pèse **708 octets**. Les commandes ne sont plus lues :
   * la section qui les listait a été retirée, parce qu'une route qui existe n'est pas une raison
   * d'afficher — `GET /command` pesait 736 669 octets compressés pour un catalogue qu'on ne
   * consulte pas (un skill s'injecte, il ne se parcourt pas).
   */
  const loadPlugins = async () => {
    const result = await client.plugin.list(scope()).catch(() => undefined)
    setPlugins((result as { data?: PluginList } | undefined)?.data)
  }

  /** Déplier les sessions cachées d'un dossier. */
  const toggleMore = (key: string) => setMoreOpen((current) => ({ ...current, [key]: !current[key] }))

  /**
   * Le fil ne se déplace que si l'on est **déjà en bas**.
   *
   * Le suivi inconditionnel rendait la lecture impossible : remonter dans le fil pendant que l'agent
   * écrit ramenait de force en bas. On retient la position au défilement, et on ne descend que si l'on
   * y était — sinon on ne bouge pas ce qu'on est en train de lire.
   */
  let scroller: HTMLDivElement | undefined
  let following = true
  const onScroll = () => {
    if (!scroller) return
    following = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40
  }
  createEffect(() => {
    messages()
    if (scroller && following) scroller.scrollTop = scroller.scrollHeight
  })

  onMount(async () => {
    setHealth(await fetchHealth())
    await loadPath()
    await loadProjects()
    await loadSessions()
    await loadPermissions()
    await loadQuestions()
    /**
     * L'état des sessions **au montage**, pas seulement à la reconnexion.
     *
     * Mesuré à l'écran : le serveur rendait une session `busy`, la page s'ouvrait, et le rail
     * n'affichait rien — parce que `loadActivity` n'était appelée que par `resyncPlan`, donc jamais
     * au premier chargement. Une session déjà en cours restait invisible jusqu'à la prochaine
     * transition, ce qui est exactement le cas où l'indicateur sert.
     */
    await loadActivity()
    await loadPlugins()
    // Le catalogue des modèles est payé au montage : le choix du modèle est dans la saisie, donc il
    // doit être prêt avant qu'on écrive. Les agents, eux, attendent la première ouverture (1,5 Mo).
    void loadModelCatalog()

    const healthTimer = setInterval(async () => {
      setHealth(await fetchHealth())
      // Le même battement de 10 s sert de chien de garde : le serveur bat toutes les 10 s, donc un
      // flux ouvert mais muet depuis trois battements est mort — et `EventSource` ne le verra jamais.
      eventStream.watchdog(Date.now())
    }, 10_000)
    // La charpente suit la largeur de fenêtre : le solveur est pur, donc rien à mémoriser ici.
    const onResize = () => setViewport(window.innerWidth)
    window.addEventListener("resize", onResize)
    // Échap ferme la feuille de configuration — un panneau modal qui ne se ferme qu'à la souris
    // piège celui qui l'a ouvert au clavier.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfigOpen(false)
    }
    window.addEventListener("keydown", onKey)
    // Debounced search: the list endpoint takes `search`, so the server does the filtering.
    let searchTimer: ReturnType<typeof setTimeout> | undefined
    createEffect(() => {
      query()
      clearTimeout(searchTimer)
      searchTimer = setTimeout(() => void loadSessions(), 250)
    })

    const eventStream = subscribeEvents({
      onEvent: (event) => {
        /**
         * Le fil se décide **ici**, avant l'aiguillage, pour que le journal porte la **raison** : un
         * événement qui arrive et ne change rien est exactement ce qu'on cherche quand l'écran semble
         * mort. La décision est pure (`stream-sync.ts`), donc c'est la même que celle testée hors DOM.
         */
        const sessionID = active()
        const outcome = event.type.startsWith("message.")
          ? threadEventOutcome(messages(), sessionID, event)
          : undefined
        // Le journal se remplit **avant** l'aiguillage : ce qui n'est traité nulle part doit rester
        // visible, sinon on ne peut pas voir qu'un événement arrive et n'est pas pris en charge.
        setLogEntries((current) => {
          const next = [
            ...current,
            { at: Date.now(), type: event.type, note: outcome && outcome.kind !== "applied" ? outcome.reason : undefined },
          ]
          return next.length > LOG_LIMIT ? next.slice(next.length - LOG_LIMIT) : next
        })
        if (event.type === "permission.asked" || event.type === "permission.replied") {
          setPermissions((current) => reducePermissions(current, event))
          // La décision n'a **rien à ouvrir** : elle se pose au-dessus du champ, là où l'on écrit.
          // Rien à faire ici — le fil la rend par `permissions()`.
        }
        // La question arrive par le même canal, mais elle vit dans le fil : c'est une écriture là où
        // les permissions sont une décision de côté.
        if (
          event.type === "question.asked" ||
          event.type === "question.replied" ||
          event.type === "question.rejected"
        ) {
          setQuestions((current) => reduceQuestions(current, event))
        }
        if (event.type === "session.created" || event.type === "session.deleted") void loadSessions()

        /**
         * Le fil s'entretient **en place**.
         *
         * La page relisait auparavant tout le fil par REST dès qu'un événement citait l'identifiant de
         * session — 7 782 parts relues à chaque delta : c'est ce qui faisait sauter le défilement et
         * clignoter le texte. `reduceThread` applique l'événement, et le rechargement ne subsiste que
         * pour un cas nommé : un message encore inconnu de la page (le début d'un tour).
         */
        if (outcome?.kind === "applied") applyThread(outcome.messages)
        else if (outcome?.kind === "resync" && sessionID) reloadThread(sessionID)
        if (event.type === "session.status" || event.type === "session.idle") {
          const properties = (event.properties ?? {}) as { sessionID?: string; status?: { type?: string } }
          /**
           * **Toutes** les sessions, pas seulement celle qui est ouverte : c'est la ligne qui a
           * produit le défaut d'origine (`if (properties.sessionID === active())`). Un rail qui dit
           * « celle-ci tourne » ne peut pas ignorer les événements des autres.
           *
           * `session.idle` est l'ancien nom du même fait (déprécié côté serveur) : il vaut `idle`.
           */
          setActivities((current) =>
            applyStatus(current, properties.sessionID, event.type === "session.idle" ? "idle" : properties.status?.type),
          )
        }
      },
      onState: (state) => {
        const previous = stream()
        setStream(state)
        /**
         * Ce qu'une (re)connexion demande de relire est décidé par une fonction pure (`resyncPlan`) :
         * le premier branchement ne relit pas le fil — il vient d'être chargé et le relire doublerait
         * la requête la plus lourde —, une **coupure** le relit, ainsi que l'état d'activité.
         *
         * Sans cela, un `session.idle` manqué pendant la coupure laissait l'écran sur « travail en
         * cours » indéfiniment, et les deltas émis pendant l'interruption étaient perdus pour de bon :
         * le flux ne rejoue rien (aucun `Last-Event-ID` côté serveur), donc la page ne peut pas
         * espérer les rattraper par le flux — elle doit relire.
         */
        for (const target of resyncPlan(previous, state)) {
          if (target === "permissions") void loadPermissions()
          else if (target === "questions") void loadQuestions()
          else if (target === "sessions") void loadSessions()
          else if (target === "messages") {
            const sessionID = active()
            if (sessionID) reloadThread(sessionID)
          } else void loadActivity()
        }
      },
    })

    onCleanup(() => {
      clearInterval(healthTimer)
      clearTimeout(searchTimer)
      if (threadFrame !== undefined) cancelAnimationFrame(threadFrame)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("keydown", onKey)
      eventStream.stop()
    })
  })

  /**
   * Le fil — l'unité de lecture est **l'étape**, pas le message.
   *
   * `groupTurns` (voir `view-model.ts`) découpe chaque réponse en étapes, chacune portant son prix. Le
   * prompt de l'utilisateur garde sa surface et son texte tel quel ; la prose de l'agent est au grand
   * corps ; le travail (outils, raisonnement, patches) tient **une ligne** chacun et se déplie sur place.
   */
  const renderItem = (part: Part) => {
    const id = part.id ?? ""
    if (part.type === "text") {
      return <Prose text={part.text ?? ""} synthetic={part.synthetic} ignored={part.ignored} />
    }
    /**
     * Une **délégation** (ADR-012). Elle était filtrée comme du bruit de protocole ; c'est pourtant
     * la seule chose qui annonce un sous-agent avant que rien ne revienne. Le pli garde le prompt
     * complet : utile pour vérifier ce qu'on lui a demandé, inutile pour suivre le fil.
     */
    if (part.type === "subtask") {
      return (
        <SubtaskLine
          agent={part.agent ?? "subagent"}
          description={part.description ?? ""}
          prompt={part.prompt}
          open={Boolean(expanded()[id])}
          onToggle={() => toggle(id)}
        />
      )
    }
    if (part.type === "reasoning") {
      // La durée, pas le volume : `reasoning.time` est renseigné 1 511 fois sur 1 511. Tant que le
      // serveur ne l'a pas bornée, la durée est **vivante** — elle avance au battement de `tick` —
      // et la ligne porte le spinner (« thinking »). Bornée, elle affiche sa durée (« Thinking »).
      const start = part.time?.start
      const end = part.time?.end
      // **La borne de la partie est nécessaire, pas suffisante** (ADR-013). Un tour interrompu, ou
      // une part que le serveur n'a jamais refermée, garde `end` indéfini pour toujours — le spinner
      // tournait alors sur une session au repos, indéfiniment. La session est la garantie : si elle
      // n'est pas en train de travailler, rien n'anime, quoi que dise la partie.
      const live = reasoningLive(part) && working()
      const duration =
        typeof start !== "number"
          ? undefined
          : typeof end === "number"
            ? end - start
            : live
              ? tick() - start
              : undefined
      return (
        <Reasoning
          text={part.text ?? ""}
          live={live}
          durationMs={duration}
          open={Boolean(expanded()[id])}
          onToggle={() => toggle(id)}
        />
      )
    }
    if (part.type === "tool") {
      // Ce qu'un outil a joint est un **média réel** : `state.attachments` porte des data URLs
      // (25 parties mesurées). On le montre sous la ligne d'action, jamais un chemin nu.
      const media = partMedia(part)
      return (
        <>
          <ToolLine
            tool={part.tool ?? ""}
            state={part.state as ToolState}
            open={Boolean(expanded()[id])}
            onToggle={() => toggle(id)}
          />
          <For each={media}>{(item) => <Media kind={item.kind} url={item.url} name={item.name} />}</For>
        </>
      )
    }
    if (part.type === "patch") {
      return <PatchLine files={part.files ?? []} open={Boolean(expanded()[id])} onToggle={() => toggle(id)} />
    }
    if (part.type === "compaction") {
      // Une coupe franche dans l'historique : ce qui suit ne s'appuie plus sur ce qui précède.
      return <Boundary label={part.auto ? "context compacted" : "context compacted on request"} />
    }
    if (part.type === "retry") {
      return <Boundary label={typeof part.attempt === "number" ? `retry attempt ${part.attempt + 1}` : "retry"} />
    }
    if (part.type === "file") {
      // `Part` est le miroir **permissif** de l'union du serveur, où `type` est une chaîne ouverte :
      // `Extract<Part, { type: "file" }>` se réduit donc à `never`. On garde les champs à la lecture.
      const mime = typeof part.mime === "string" ? part.mime : ""
      const filename = typeof part.filename === "string" ? part.filename : undefined
      const url = typeof part.url === "string" ? part.url : undefined
      // Une image s'affiche — c'est la pièce jointe qu'on veut voir. Tout autre fichier reste une
      // pastille nommée : un `.zip` n'a rien à montrer.
      const media = partMedia(part)
      if (media.length > 0) {
        return <For each={media}>{(item) => <Media kind={item.kind} url={item.url} name={item.name} />}</For>
      }
      return <FileChip label={filePartLabel({ filename, mime })} thumb={isImageMime(mime) ? url : undefined} />
    }
    // Type inconnu : un nom de type interne n'est pas une information — mieux vaut ne rien montrer.
    return null
  }

  /** Le prompt de l'utilisateur : le seul texte qu'il a écrit lui-même, donc la seule surface mise en forme. */
  const renderPrompt = (part: Part) => {
    if (part.type !== "text") return renderItem(part)
    const text = part.text ?? ""
    // Le bloc d'injections arrive en texte brut, dans le même message que le prompt. On le lit comme
    // une structure et il ne s'affiche **pas** comme si l'utilisateur l'avait écrit.
    const injections = parseInjections(text)
    if (!injections) return <UserPrompt text={text} />
    // Les tirs de garde-fous ont leur propre forme : une ligne par tir, avec l'origine en clair.
    // Les passer à `ContextInjections` afficherait « 0 section » — le bloc n'a pas de volumes.
    if (injections.kind === "firings") {
      // Replié par défaut : c'est du diagnostic, pas une décision à prendre ; déplié, il poussait le
      // fil de plusieurs lignes à chaque tour sans qu'on l'ait demandé.
      const id = part.id ?? "firings"
      const open = () => Boolean(expanded()[id])
      return (
        <div class="injections">
          <button class="injections-head" onClick={() => toggle(id)}>
            <span class="injections-title">
              {/* **Une phrase, pas un compteur technique** (ADR-013). « 3 tir(s) de garde-fou »
                  était le nom interne d'un mécanisme ; ce qui se lit, c'est ce qui s'est passé. */}
              {injections.count === 1 ? "1 guard rule fired" : `${injections.count} guard rules fired`}
            </span>
            <span class="tool-chev"><ChevronIcon size={16} open={open()} /></span>
          </button>
          <Show when={open()}>
            <ul class="injections-list firings">
              {injections.firings.map((firing) => (
                <li>
                  <span class="inj-path">{`${firing.origin}/${firing.name}`}</span>
                  <Show when={firing.reason}>{(reason) => <span class="inj-detail">{reason()}</span>}</Show>
                </li>
              ))}
            </ul>
          </Show>
        </div>
      )
    }
    const id = part.id ?? "injections"
    return <ContextInjections injections={injections} open={Boolean(expanded()[id])} onToggle={() => toggle(id)} loadSource={loadInstructionSource} />
  }

  /**
   * Envoyer depuis l'accueil **crée la session d'abord**.
   *
   * C'est le premier message qui fait naître la session, sans qu'on ait à cliquer « New session »
   * avant d'écrire. L'ordre compte : `send()` écrit dans la session **ouverte**, donc elle doit
   * exister avant l'envoi.
   */
  const sendFromHome = async (event?: { preventDefault: () => void }) => {
    event?.preventDefault()
    if (!draft().trim() && attachments().length === 0) return
    await createSession()
    if (!active()) return
    await send()
  }

  /**
   * L'accueil, quand **aucune session n'est ouverte**.
   *
   * Avant, une phrase — « Pick a session, or start one. » — c'est-à-dire du vide avec une consigne.
   * Or c'est le premier écran qu'on voit, et l'endroit où l'on écrit son premier message : il doit
   * porter ce qu'il faut pour **commencer**, pas dire où cliquer.
   *
   * Le champ **réutilise les classes du compositeur** (`.composer-field`, `.composer-input`,
   * `.composer-bar`) : le calque du markdown n'est aligné avec le curseur que parce que les deux
   * partagent leurs métriques. Les redéclarer ici les ferait dériver dès la première retouche d'un
   * seul côté.
   */
  const renderHome = () => (
    <div class="home">
      <div class="home-inner">
        <div class="home-head">
          <h1 class="home-title">Into the Unknown</h1>
          <p class="home-sub">Describe what you want done. The folder decides which project it joins.</p>
        </div>

        {/* Le dossier **avant** le champ : c'est lui qui décide à quel projet la session appartiendra,
            et il ne se change plus sans rouvrir une session. */}
        <div class="home-picks">
          <FolderPicker
            folders={projects().map((project) => (typeof project === "string" ? project : project.path))}
            value={directory()}
            placeholder={serverPath()}
            label="Working directory — the new session joins this project"
            onChange={applyDirectory}
          />
        </div>

        <form class="home-composer" onSubmit={(event) => void sendFromHome(event)}>
          <div class="composer-field">
            <ComposerMarkup text={draft()} />
            <textarea
              class="composer-input"
              rows="3"
              placeholder="Describe what you want to build, / commands, @ files"
              value={draft()}
              onInput={(event) => setDraft(event.currentTarget.value)}
            />
          </div>
          <Show when={attachError()}>{(message) => <p class="error">{message()}</p>}</Show>
          <div class="composer-bar">
            <label class="attach" title="Attach files">
              <PlusIcon size={16} />
              <input
                class="hidden-input"
                type="file"
                multiple
                onChange={(event) => {
                  void addFiles(event.currentTarget.files)
                  // Remis à zéro pour qu'attacher deux fois le même fichier soit possible.
                  event.currentTarget.value = ""
                }}
              />
            </label>
            {/* Le modèle et l'agent se choisissent **ici** : ils partent avec le premier message, donc
                les choisir après coup serait les choisir trop tard. */}
            <div class="composer-picks">
              <Picker
                choices={modelOptions()}
                value={composerModel()}
                placeholder="Default model"
                label="model"
                onOpen={() => void loadModelCatalog()}
                onChange={setComposerModel}
              />
              <Picker
                choices={agentOptions()}
                value={composerAgent()}
                placeholder="Default agent"
                label="agent"
                onOpen={() => void loadAgentOptions()}
                onChange={setComposerAgent}
              />
            </div>
            <span class="spacer" />
            {/* Même règle que dans le composeur de session (ADR-013) : un seul contrôle, deux
                gestes selon l'état. L'écran d'accueil peut aussi être affiché pendant qu'un run
                tourne, donc il doit pouvoir l'arrêter. */}
            <Show
              when={working()}
              fallback={
                <button
                  class="send"
                  type="submit"
                  title="Send"
                  aria-label="Send"
                  disabled={!draft().trim() && attachments().length === 0}
                >
                  <SendIcon />
                </button>
              }
            >
              <button class="send stop" type="button" title="Stop" aria-label="Stop" onClick={() => void abortRun()}>
                <StopIcon />
              </button>
            </Show>
          </div>
        </form>
      </div>
    </div>
  )

  const renderTurn = (turn: TurnView) => (
    <>
      <Show when={turn.prompt.length > 0}>
        <Turn role="user">
          <For each={turn.prompt}>{(part) => renderPrompt(part)}</For>
          {/*
            Ce qui **travaille** le dit : une ligne d'attente, avec le spinner, à la place de la ligne
            qui n'est pas encore écrite. Deux phases, dans l'ordre du serveur — « loaded … » tant que
            les fichiers d'instructions ne sont pas écrits, « Injecting… » tant que le contexte ne
            l'est pas. Chaque phase finie devient sa ligne posée, avec son losange.
          */}
          {/*
            Seul le tour que le run **sert** annonce une injection. Un prompt envoyé pendant
            qu'un autre tourne attend en file : sa ligne d'injection ne doit pas apparaître,
            sinon elle s'affiche avant même l'injection et reste animée après, ce tour-là ne
            recevant ses parts qu'une fois servi.
          */}
          <Show when={turn.id === servedTurn(turns())?.id && injectionPhase(turn.prompt, working()) !== "done"}>
            {/* **Plus de spinner ici** (ADR-013). Il tournait tant que la session était occupée et
                qu'une part manquait — or cette part peut ne jamais arriver, et le mouvement
                survivait alors à sa raison. La ligne elle-même dit l'état : sa présence suffit, et
                elle disparaît quand la phase est finie. Le texte nomme l'action, pas la phase
                interne. */}
            <div class="injections injecting">
              <span class="injections-head">
                <span class="injections-title">
                  {injectionPhase(turn.prompt, working()) === "loading" ? "Reading instruction files" : "Adding context"}
                </span>
              </span>
            </div>
          </Show>
        </Turn>
      </Show>
      <Show when={turn.steps.length > 0 || turnError(turn)}>
        <Turn role="assistant">
          {/* Le **flux**, dans l'ordre des faits : la prose au corps de lecture, le travail en une
              ligne chacune, sans repli. Un repli qui cache tout ne montrait plus rien (§9.2 révisé) ;
              le détail reste accessible en dépliant **l'entrée elle-même**. */}
          <For each={turn.steps}>
            {(step: StepView) => <For each={step.items}>{(part) => renderItem(part)}</For>}
          </For>

          {/* Une réponse qui a échoué **n'a aucune partie** : le tour ne disait donc rien du tout.
              L'erreur vit dans `info.error`, la page la lisait déjà (`errorText`) et la rangeait dans
              `turn.error` — mais personne ne l'affichait. Mesuré le 2026-10-17 : un tour muet alors
              que le serveur portait `getaddrinfo ENOTFOUND opencode.ai`. C'est ce silence qui fait
              croire à une panne de l'interface. */}
          <Show when={turnError(turn)}>{(message) => <p class="error">The turn failed: {message()}</p>}</Show>

          {/* Le bilan de la dernière réponse : ses documents, à la fin de son dernier step (§12.3). */}
          <Show when={turn.id === lastWorkingTurn(turns())?.id}>
            <ModifiedFiles docs={answerDocuments(turn)} />
          </Show>
        </Turn>
      </Show>
    </>
  )

  /**
   * Ce qui est sain ne s'affiche pas. Le bandeau n'existe que si quelque chose est cassé, et
   * disparaît dès que c'est réparé — l'absence est le meilleur indicateur.
   */
  const notice = () => {
    if (!health()?.healthy) return { text: "server unreachable", bad: true }
    if (!stream().connected) return { text: "stream interrupted", bad: false }
    // L'agent travaille : le serveur le dit, on ne le devine pas. Transitoire, donc pas un « badge au
    // repos » — il disparaît de lui-même dès que la session repasse au repos.
    if (working()) return { text: "working…", bad: false }
    return undefined
  }

  /** Le titre d'une session, par son identifiant — pour le fil d'Ariane d'un sous-agent. */
  const sessionTitle = (sessionID: string) =>
    sessions().find((session) => session.id === sessionID)?.title || "parent session"

  return (
    <div class="layout" style={layoutStyle()}>
      <aside class="rail">
        <div class="grip" onPointerDown={startSidebarDrag} />

        {/* Le nom du produit. Le nom est en discussion — « opencodev2 » évoque un agent de codage,
            pas un généraliste : on garde la place, sans inventer de marque. */}
        <div class="rail-head">
          <span class="wordmark">opencodev2</span>
          <span class="wordmark-badge">HARNESS</span>
        </div>

        {/* 1 — Le geste le plus fréquent, donc en premier et sans clic. */}
        <div class="rail-new">
          {/* Reproduit de DSH : un bouton **plein, pleine largeur, libellé centré**, avec l'icône
              **avant** le texte. Le nôtre portait le signe à gauche et le mot collé à gauche sous un
              filet — trois écarts pour un même bouton. */}
          <button class="new-session" title="Start an empty conversation" onClick={() => void createSession()}>
            <PlusIcon size={16} />
            <span>New Session</span>
          </button>
        </div>

        {/* Les plugins, en **une** entrée qui ouvre. Mesuré le 2026-10-14 : les lignes par plugin
            portaient toutes la même icône générique et n'ouvraient rien (`onRun` jamais fourni) —
            une liste de noms sans action. L'entrée mène donc là où ils se configurent.
            Elle est **toujours** là : la condition « au moins un plugin installé » la faisait
            disparaître sur une installation neuve, donc l'écran d'où on en ajoute un était celui
            qu'on ne pouvait pas atteindre quand on n'en avait aucun. */}
        <div class="rail-plugins">
          <button class="rail-entry" title="Plugins: add or remove one" onClick={openPlugins}>
            <PluginIcon size={16} />
            <span class="rail-entry-label">Plugins</span>
          </button>
        </div>

        {/* B — Workspaces : la seule partie qui défile. Le libellé **nomme** le groupe, comme dans
            la référence : sans lui, la recherche flottait au-dessus d'une liste de dossiers dont
            rien ne disait ce qu'ils étaient. */}
        <div class="rail-workspaces">
          {/* La ligne du libellé porte les **deux gestes de premier niveau** — chercher, ajouter —
              et devient le champ correspondant. Au repos elle n'est qu'un libellé : ce qui est rare
              ne s'affiche pas (§8), et ces deux fonctions se trouvent là où on les cherche. */}
          <div class="ws-head">
            <Show when={headMode() === "none"} fallback={<input
              class="ws-input"
              autofocus
              placeholder={headMode() === "search" ? "Search sessions" : "path to a project folder"}
              aria-label={headMode() === "search" ? "Search sessions" : "path to a project folder"}
              value={headMode() === "search" ? query() : headDraft()}
              onInput={(event) =>
                headMode() === "search" ? setQuery(event.currentTarget.value) : setHeadDraft(event.currentTarget.value)
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  const path = headMode() === "add" ? headDraft().trim() : ""
                  setHeadMode("none")
                  setHeadDraft("")
                  if (path) applyDirectory(path)
                }
                if (event.key === "Escape") {
                  // Fermer un filtre le retire aussi : une liste filtrée sans champ visible ne
                  // dirait plus pourquoi elle est courte.
                  setHeadMode("none")
                  setHeadDraft("")
                  setQuery("")
                }
              }}
            />}>
              <span class="rail-label">Workspaces</span>
            </Show>
            {/* Les deux boutons **restent visibles quand le champ est ouvert**, et celui qui a ouvert
                le champ le referme : la première version les cachait derrière l'input, donc la
                recherche ouverte n'avait plus aucun moyen d'être fermée à la souris (défaut relevé
                le 2026-10-15). Un geste qui ouvre doit être le même qui ferme. */}
            <span class="ws-actions">
              <button
                class="icon-btn"
                classList={{ active: headMode() === "search" }}
                title={headMode() === "search" ? "Close search" : "Search sessions"}
                aria-label={headMode() === "search" ? "Close search" : "Search sessions"}
                onClick={() => {
                  setHeadDraft("")
                  if (headMode() === "search") {
                    setHeadMode("none")
                    setQuery("")
                  } else setHeadMode("search")
                }}
              >
                <Show when={headMode() === "search"} fallback={<SearchIcon size={16} />}>
                  <CrossIcon size={16} />
                </Show>
              </button>
              <button
                class="icon-btn"
                classList={{ active: headMode() === "add" }}
                title={headMode() === "add" ? "Cancel" : "Add a workspace folder"}
                aria-label={headMode() === "add" ? "Cancel" : "Add a workspace folder"}
                onClick={() => {
                  setQuery("")
                  setHeadDraft("")
                  setHeadMode(headMode() === "add" ? "none" : "add")
                }}
              >
                <Show when={headMode() === "add"} fallback={<FolderPlusIcon size={16} />}>
                  <CrossIcon size={16} />
                </Show>
              </button>
            </span>
          </div>

          {/* Le mode « ajouter » **est** la demande de choisir un dossier : le parcours s'affiche
              donc ici, et il n'y a pas de troisième bouton à ajouter à la ligne du libellé. On
              regarde les dossiers au lieu de taper leur chemin — et le chemin tapé reste possible
              par le champ au-dessus, pour qui le connaît déjà. */}
          <Show when={headMode() === "add"}>
            <FolderBrowser
              start={directory() || serverPath() || ""}
              onChoose={(path) => {
                applyDirectory(path)
                setHeadMode("none")
              }}
            />
          </Show>

          <div class="rows">
          <For each={groupByWorkspace(sessions(), projects(), directory())}>
              {(group) => {
                const split = () => splitSessions(group.sessions, Boolean(moreOpen()[group.key]))
                return (
                <>
                  <WorkspaceGroup
                  label={group.label}
                  hint={group.hint}
                  current={group.current}
                  onToggle={() => toggleGroup(group.key, group.current)}
                  open={groupOpen(group.key, group.current)}
                  onNew={() => newSessionIn(group.hint)}
                  menuOpen={wsMenu() === group.key}
                  onMenu={() => setWsMenu(wsMenu() === group.key ? undefined : group.key)}
                  onRename={() => startRenameProject(group)}
                  renaming={renamingProject() === group.key}
                >
                  <input
                    class="rename"
                    autofocus
                    value={projectDraft()}
                    onInput={(event) => setProjectDraft(event.currentTarget.value)}
                    onBlur={() => void commitProjectRename()}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void commitProjectRename()
                      if (event.key === "Escape") setRenamingProject(undefined)
                    }}
                  />
                </WorkspaceGroup>
                <Show when={groupOpen(group.key, group.current)}>
                    <For each={split().shown}>
                    {(session) => (
                      <Show
                        when={renaming() === session.id}
                        fallback={
                          <SessionRow
                            title={session.title || "(untitled)"}
                            hint={{
                              title: session.title || "(untitled)",
                              detail: sessionDetails(session).map((line) => `${line.label} : ${line.value}`),
                            }}
                            time={sessionTimestamp(session)}
                            /* Pendant qu'une session travaille, l'horloge qui bat (`tick`) : c'est
                               elle qui fait avancer la durée écoulée. Au repos, l'heure se relit à
                               chaque rendu — un battement permanent ne servirait à rien. */
                            now={anyRunning() ? tick() : now()}
                            active={session.id === active()}
                            /**
                             * L'état vient de la **carte de toutes les sessions**, donc une session
                             * non ouverte se signale aussi — c'est tout l'intérêt du rail.
                             */
                            activity={activityOfSession(session.id)}
                            onSelect={() => {
                              setMenuOpen(undefined)
                              void selectSession(session.id)
                            }}
                          >
                            <span class="row-actions">
                              <Show
                                when={menuOpen() === session.id}
                                fallback={
                                  <button
                                    class="ghost row-menu-trigger"
                                    title="Actions"
                                    aria-label="Session actions"
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      setMenuOpen(session.id)
                                    }}
                                  >
                                    <EllipsisIcon size={16} />
                                  </button>
                                }
                              >
                                <span class="row-menu">
                                  <button
                                    class="row-menu-item"
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      setMenuOpen(undefined)
                                      startRename(session)
                                    }}
                                  >
                                    Rename
                                  </button>
                                  <Show
                                    when={confirming() === session.id}
                                    fallback={
                                      <button
                                        class="row-menu-item danger"
                                        onClick={(event) => {
                                          event.stopPropagation()
                                          setConfirming(session.id)
                                        }}
                                      >
                                        Delete
                                      </button>
                                    }
                                  >
                                    <button
                                      class="row-menu-item danger"
                                      onClick={(event) => {
                                        event.stopPropagation()
                                        setMenuOpen(undefined)
                                        void removeSession(session)
                                      }}
                                    >
                                      Confirm delete
                                    </button>
                                    <button
                                      class="row-menu-item"
                                      onClick={(event) => {
                                        event.stopPropagation()
                                        setConfirming(undefined)
                                        setMenuOpen(undefined)
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  </Show>
                                </span>
                              </Show>
                            </span>
                          </SessionRow>
                        }
                      >
                        <input
                          class="rename"
                          autofocus
                          value={renameDraft()}
                          onInput={(event) => setRenameDraft(event.currentTarget.value)}
                          onBlur={commitRename}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") void commitRename()
                            if (event.key === "Escape") setRenaming(undefined)
                          }}
                        />
                      </Show>
                    )}
                  </For>
                  <Show when={split().hidden > 0}>
                    <ShowMore hidden={split().hidden} expanded={false} onToggle={() => toggleMore(group.key)} />
                  </Show>
                  <Show when={Boolean(moreOpen()[group.key]) && group.sessions.length > SESSION_LIMIT}>
                    <ShowMore hidden={0} expanded={true} onToggle={() => toggleMore(group.key)} />
                  </Show>
                </Show>
              </>
                )
              }}
          </For>
          </div>
        </div>

        {/* 4 — Le pied : les **deux accès**, et rien d'autre.
            Le sélecteur de dossier est retiré — la ligne « Workspaces » ajoute déjà n'importe quel
            dossier, et deux contrôles pour un même geste font douter de celui qui agit ; le dossier
            de travail reste **dit** par le workspace coché, au-dessus.
            Les deux boutons portent une icône **et** le patron de bouton du rail : sans fond ni
            filet un mot ne se lit pas comme un bouton, et un mot seul ne dit pas ce qu'il ouvre. */}
        <div class="rail-foot">
          <span class="foot-row">
            <button
              class="rail-button"
              classList={{ active: configOpen() }}
              title="Settings: defaults, providers, agents, MCP"
              onClick={openConfig}
            >
              <GearIcon size={16} />
              <span>settings</span>
            </button>
          </span>
        </div>
      </aside>

      {/* `busy` nomme l'état pour le CSS : c'est lui qui autorise un mouvement dans le fil (le
          curseur de la prose en cours), et rien au repos. */}
      <main class="thread" classList={{ busy: working() }}>
        <Show when={columns().sidebar === 0 || notice()}>
          <div class="thread-head">
            <Show when={columns().sidebar === 0}>
              <button class="ghost" title="Show sessions" onClick={toggleSidebar}>
                <PanelLeftIcon size={16} />
              </button>
            </Show>
            <Show when={notice()}>
              {(state) => (
                <span class="notice" classList={{ bad: state().bad }}>
                  {state().text}
                </span>
              )}
            </Show>
          </div>
        </Show>

        {/* Le **fil d'Ariane** (ADR-012) : une session enfant ne se confond pas avec sa mère.
            Sans lui, on répondrait à un sous-agent en croyant répondre au parent — et l'erreur ne se
            verrait qu'au tour suivant, quand la réponse n'aurait rien à voir. */}
        <Show when={parentOf()[active() ?? ""]}>
          {(parentID) => (
            <button class="breadcrumb" title="Back to the parent session" onClick={() => void selectSession(parentID())}>
              <ChevronIcon size={16} open={false} />
              <span class="breadcrumb-label">{sessionTitle(parentID())}</span>
            </button>
          )}
        </Show>

        {/* Les sous-agents de la session ouverte : **une** ligne repliée, et seulement s'il y en a.
            C'est le troisième mécanisme qui les rendait invisibles — la route existait, personne ne
            l'appelait. */}
        <Show when={childrenOf()[active() ?? ""]}>
          {(children) => (
            <Subagents
              children={children()}
              open={Boolean(expanded()["subagents"])}
              onToggle={() => toggle("subagents")}
              onOpen={(id) => void selectSession(id)}
            />
          )}
        </Show>

        <Show when={active()} fallback={renderHome()}>
          {/* La barre des **vues**, au-dessus du chat. Elle commute le contenu du panneau principal
              — la conversation ou le journal — comme les dialogues du TUI. Elle est ici, et non dans
              le rail, parce que c'est le contenu du chat qu'elle remplace : on la cherche là où l'on
              regarde. */}
          <nav class="view-nav">
            <button class="view-item" classList={{ active: view() === "chat" }} onClick={() => setView("chat")}>
              Chat
            </button>
            <button
              class="view-item"
              classList={{ active: view() === "logs" }}
              onClick={() => {
                setView("logs")
                // Le schéma des outils se lit **ici** : 61 ko ne se paient pas au montage.
                void loadToolSchemas()
              }}
            >
              Trajectory
            </button>
          </nav>
          <Show when={view() === "logs"}>
            {/* La vue **Trajectory**, reprise de la capture de DSH : barre d'outils, diagramme en
                pistes, puis la liste des événements — badge, contenu, résultat. */}
            <div class="scroll tj-scroll">
              <TrajectoryView turns={turns()} toolSchema={(id) => toolSchemas()[id]} />
            </div>
            {/* Le **journal brut** — ce que la page a réellement reçu. Il vivait dans le tiroir avec
                les statistiques, retirées le 2026-10-15 ; sa place est ici, où la cible §4 le met :
                la vue Logs est le seul endroit qu'on ouvre en se demandant « il ne se passe rien ? ». */}
            <details class="log-events">
              <summary>Raw events ({logEntries().length})</summary>
              <Show when={logEntries().length > 0} fallback={<p class="log-empty">No events received yet.</p>}>
                <ul class="log-list">
                  <For each={[...logEntries()].reverse()}>
                    {(entry) => (
                      <li class="log-row">
                        <span class="log-time">{new Date(entry.at).toLocaleTimeString()}</span>
                        <span class="log-type">{entry.type}{entry.note ? ` → ${entry.note}` : ""}</span>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </details>
          </Show>
          <Show when={view() === "chat"}>
          <div class="scroll" ref={scroller} onScroll={onScroll}>
            <div class="transcript">
              <Show when={error()}>
                <p class="error">{error()}</p>
              </Show>
              <For each={turns()}>{(turn) => renderTurn(turn)}</For>

              {/* La seule écriture du fil : l'agent est bloqué tant qu'il n'a pas sa réponse. */}
              <Show when={activeQuestion()}>
                {(request) => (
                  <QuestionSheet
                    request={request()}
                    answers={answersFor(request())}
                    onToggle={(index, label, multiple) =>
                      setAnswers((current) => ({
                        ...current,
                        [request().id]: toggleAnswer(answersFor(request()), index, label, multiple),
                      }))
                    }
                    onCustom={(index, value) =>
                      setAnswers((current) => ({
                        ...current,
                        [request().id]: setCustomAnswer(answersFor(request()), index, value),
                      }))
                    }
                    onSubmit={() => void answerQuestion(request())}
                    onReject={() => void rejectQuestion(request())}
                  />
                )}
              </Show>
            </div>
          </div>

          {/* Le plan de la session, collé au-dessus du champ : le contrat dit ce qui a été
              **demandé**, les todos ce qui est **fait**. Les deux répondent à « où en est-on ? »,
              et c'est au moment d'écrire qu'on se le demande — pas en relisant le fil. */}
          <Show when={contract()}>
            {(current) => <TaskContract contract={current()} onSave={saveContract} />}
          </Show>
          <Show when={todos().length > 0}>
            <TodoList todos={todos()} />
          </Show>

          {/* Les décisions en attente, **ici** et non dans un tiroir : une permission bloque l'agent,
              et l'endroit où l'on s'en aperçoit est celui où l'on écrit. Le tiroir droit la tenait à
              l'écart, à 320 px du champ, hors du regard pendant qu'on rédige — alors qu'elle est la
              seule chose de l'écran qui attende une réponse. Même place, donc, que le contrat : ce
              qui concerne la session est collé au champ. */}
          <For each={permissions()}>
            {(request) => (
              <PermissionSheet request={request} onReply={(reply) => void replyPermission(request, reply)} />
            )}
          </For>

          <form class="composer" onSubmit={send}>
            <div class="composer-inner">
              {/* **Le trait de bord** (ADR-013) : l'animation qui dit « ça tourne », placée à la
                  périphérie du texte qu'on lit plutôt que dedans. Elle est toujours en vue, jamais
                  lue, et elle s'arrête net quand la session s'arrête — c'est `working()` qui la
                  monte et la démonte, donc elle ne peut pas survivre à son état. */}
              <Show when={working()}>
                <span class="composer-busy" aria-hidden="true" />
              </Show>
              <Show when={attachments().length > 0}>
                <ul class="pending">
                  <For each={attachments()}>
                    {(item) => (
                      <li>
                        <FileChip
                          label={item.filename}
                          thumb={isImageMime(item.mime) ? item.dataUrl : undefined}
                          size={fileSizeLabel(item.size)}
                          onRemove={() => removeAttachment(item.id)}
                        />
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
              <Show when={attachError()}>{(message) => <p class="error">{message()}</p>}</Show>
              {/* Le champ et son calque, dans une même boîte : le calque est **dessous**, à métriques
                  identiques, et le texte du champ est transparent. Le champ reste un `textarea` — le
                  seul contrôle qui garde un curseur, une sélection et le copier-coller du système. */}
              {/* La liste des suggestions, **au-dessus** du champ : c'est le clavier qui la pilote,
                  donc elle reste dans la même boîte et ne fait pas quitter le champ des yeux. */}
              <Show when={menu() && suggestions().length > 0}>
                <div class="suggest" role="listbox" aria-label={menu() === "commands" ? "commands" : "files"}>
                  <For each={suggestions()}>
                    {(entry, index) => (
                      <button
                        type="button"
                        class="suggest-row"
                        classList={{ "is-active": menuIndex() === index() }}
                        role="option"
                        aria-selected={menuIndex() === index()}
                        onMouseEnter={() => setMenuIndex(index())}
                        onClick={() => acceptSuggestion(index())}
                      >
                        <span class="suggest-name">{entry.name}</span>
                        <Show when={entry.detail}>
                          {(detail) => <span class="suggest-detail">{detail()}</span>}
                        </Show>
                      </button>
                    )}
                  </For>
                </div>
              </Show>
              <div class="composer-field">
                <ComposerMarkup text={draft()} />
                <textarea
                  class="composer-input"
                  rows="2"
                  /* **Le champ dit ce qui se passe** (ADR-013) : pendant un travail, l'invite
                     générique est remplacée par l'activité en cours, dans les mots de l'agent.
                     L'information est là où le regard est déjà posé, et elle ne prend aucune
                     place supplémentaire. */
                  placeholder={working() ? (live()?.label ?? "working…") : "Message, / commands, @ files"}
                  value={draft()}
                  ref={(element: HTMLTextAreaElement) => (input = element)}
                  onInput={(event) => {
                    const value = event.currentTarget.value
                    setDraft(value)
                    // Toute frappe sort de l'historique : on écrit du neuf.
                    setHistoryIndex(-1)
                    refreshMenu(value, event.currentTarget.selectionStart)
                  }}
                  onKeyDown={onComposerKey}
                  /* Le curseur qui se déplace sans frappe (flèches, `Home`, `End`) change aussi ce
                     qu'une mention recouvre — mais seulement ces touches-là, pas toutes. */
                  onKeyUp={(event) => {
                    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                      refreshMenu(draft(), event.currentTarget.selectionStart)
                    }
                  }}
                  onClick={(event) => refreshMenu(draft(), event.currentTarget.selectionStart)}
                />
              </div>
              <div class="composer-bar">
                <label class="attach" title="Attach files">
                  <PlusIcon size={16} />
                  <input
                    class="hidden-input"
                    type="file"
                    multiple
                    onChange={(event) => {
                      void addFiles(event.currentTarget.files)
                      // Remis à zéro pour qu'attacher deux fois le même fichier soit possible.
                      event.currentTarget.value = ""
                    }}
                  />
                </label>
                {/* Les deux choix du prochain message. Le modèle est déjà là ; les agents arrivent à
                    la première ouverture — 1,5 Mo ne se paient pas au repos. */}
                <div class="composer-picks">
                  <Picker
                    choices={modelOptions()}
                    value={composerModel()}
                    placeholder="Default model"
                    label="model"
                    onOpen={() => void loadModelCatalog()}
                    onChange={setComposerModel}
                  />
                  <Picker
                    choices={agentOptions()}
                    value={composerAgent()}
                    placeholder="Default agent"
                    label="agent"
                    onOpen={() => void loadAgentOptions()}
                    onChange={setComposerAgent}
                  />
                </div>
                <span class="spacer" />
                {/* **Le bouton devient arrêt** (ADR-013). Même place, même taille : la cible ne
                    bouge pas, donc le geste qui a envoyé est le geste qui interrompt. Un arrêt
                    affiché au repos, ou absent pendant un travail, serait pire que rien — c'est
                    `working()` qui décide, la même source que le reste de l'écran. */}
                <Show
                  when={working()}
                  fallback={
                    <button
                      class="send"
                      type="submit"
                      title="Send"
                      aria-label="Send"
                      disabled={!draft().trim() && attachments().length === 0}
                    >
                      <SendIcon />
                    </button>
                  }
                >
                  <button class="send stop" type="button" title="Stop" aria-label="Stop" onClick={() => void abortRun()}>
                    <StopIcon />
                  </button>
                </Show>
              </div>
            </div>
            <ComposerStats stats={stats()} contextLimit={modelLimits()[composerModel()]} working={working()} />
          </form>
          </Show>
        </Show>
      </main>

      <Show when={configOpen()}>
        <SettingsSheet
          sections={SETTINGS_SECTIONS}
          active={settingsSection()}
          onSelect={selectSection}
          onClose={() => setConfigOpen(false)}
          notice={settingsNotice()}
          error={settingsError()}
          busy={settingsBusy()}
        >
          {/* Les réglages **déclarés** — general, behavior, tools — d'un seul bloc.
              Ajouter un réglage, c'est ajouter une entrée dans `SETTING_SPECS`, pas une ligne ici.
              `general` reçoit en plus le dossier de travail et le pied de page : c'est la seule page
              qui porte autre chose que des clés de `Config`. */}
          <Show when={SETTING_SPECS[settingsSection()]}>
            <GeneralSection
              blocks={settingGroups(SETTING_SPECS[settingsSection()] ?? [])}
              choicesOf={optionsOf}
              draftOf={specDraft}
              checkedOf={(spec) => config()[spec.key] === true}
              busy={settingsBusy()}
              onInput={(spec, value) => setSpecDraft(spec.key, value)}
              onCommit={commitSpec}
              footnote={settingsSection() === "general" ? generalFootnote() : undefined}
              server={
                settingsSection() === "general"
                  ? {
                      address: serverUrl || undefined,
                      username: authUser(),
                      password: authPass(),
                      stored: Boolean(credentials),
                      onChange: (field, value) => (field === "username" ? setAuthUser(value) : setAuthPass(value)),
                      // `rememberCredentials` réécrit le stockage puis recharge la page : le client
                      // SDK et le flux SSE sont bâtis au démarrage, donc rien moins qu'un
                      // redémarrage ne peut prendre les nouveaux en-têtes.
                      onSave: () => rememberCredentials({ username: authUser(), password: authPass() }),
                      onForget: () => rememberCredentials(undefined),
                    }
                  : undefined
              }
            />
          </Show>

          <Show when={settingsSection() === "providers"}>
            {/* La section choisit elle-même entre la grille et le détail : une page qui décide de sa
                mise en page se teste sans monter la moitié de l'application. */}
            <Show
              when={providerRows().length > 0 || providerSelected()}
              fallback={<p class="set-note">loading providers…</p>}
            >
              <ProvidersSection
                providers={providerGrid()}
                catalog={providerCatalog()}
                query={providerQuery()}
                onQuery={searchProviders}
                catalogPending={catalogPending()}
                addOpen={providerNewOpen()}
                draft={providerDraft()}
                onDraft={(key, value) => setProviderDraft((current) => ({ ...current, [key]: value }))}
                onCreate={() => void createProvider()}
                onCancelAdd={() => {
                  setProviderNewOpen((open) => !open)
                  // Le draft part avec son adaptateur : le champ le montre, donc il doit partir.
                  setProviderDraft(newProviderDraft())
                }}
                selected={providerSelected()}
                onSelect={setProviderSelected}
                methods={authMethods(providerAuth(), providerSelected() ?? "")}
                values={providerValuesFor(providerSelected() ?? "")}
                busy={settingsBusy() === `provider:${providerSelected()}`}
                onInput={(key, value) =>
                  setProviderValues((current) => ({ ...current, [scopeKey(providerSelected() ?? "", key)]: value }))
                }
                onSubmit={(method) => void saveProvider(providerSelected() ?? "", method)}
                connection={connectionFor(providerSelected() ?? "")}
                onConnection={(key, value) =>
                  setProviderValues((current) => ({ ...current, [scopeKey(providerSelected() ?? "", key)]: value }))
                }
                onConnectionSave={() => void saveConnection(providerSelected() ?? "")}
                discover={providerEntry(providerSelected() ?? "").discover === true}
                onDiscover={(on) => void setDiscover(providerSelected() ?? "", on)}
                excluded={excludedFor(providerSelected() ?? "")}
                models={modelsFor(providerSelected() ?? "")}
                onAddModel={(modelID) => void addModel(providerSelected() ?? "", modelID)}
                onExclude={(modelID, excluded) => void excludeModel(providerSelected() ?? "", modelID, excluded)}
                defaultModel={modelSpec() ? specDraft(modelSpec() as SettingSpec) : ""}
                defaultModelChoices={modelOptions()}
                onDefaultModel={(value) => {
                  const spec = modelSpec()
                  if (spec) commitSpec(spec, value)
                }}
              />
            </Show>
          </Show>

          <Show when={settingsSection() === "agents"}>
            <AgentsSection
              agents={filterAgents(agentRows(agents()), agentQuery())}
              total={agentRows(agents()).length}
              summary={agentSummary(agentCounts(agentRows(agents())))}
              query={agentQuery()}
              onQuery={setAgentQuery}
              modelOf={agentModelOf}
              disabledOf={agentDisabledOf}
              drafts={agentDrafts()}
              busy={settingsBusy()}
              onDraft={(name, value) => setAgentDrafts((current) => ({ ...current, [name]: value }))}
              onSave={(name) => void saveAgent(name, { model: agentDrafts()[name] ?? "" }, `agent ${name}`)}
              onToggle={toggleAgent}
            />
          </Show>

          <Show when={settingsSection() === "mcp"}>
            <McpSection
              total={Object.keys(mcp()).length}
              connected={mcpConnectedCount(mcp())}
              problems={mcpProblems(mcp())}
            />
          </Show>

          <Show when={settingsSection() === "plugins"}>
            <PluginsSection
              plugins={pluginEntries(plugins())}
              spec={pluginSpec()}
              busy={settingsBusy() === "plugin"}
              onSpec={setPluginSpec}
              onAdd={() => void addPlugin()}
              onRemove={(spec) => void removePlugin(spec)}
            />
          </Show>
        </SettingsSheet>
      </Show>
    </div>
  )
}
