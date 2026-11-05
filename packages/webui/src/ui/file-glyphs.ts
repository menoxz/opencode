import FileText from "lucide-solid/icons/file-text"
import FileImage from "lucide-solid/icons/file-image"
import FileCode from "lucide-solid/icons/file-code"
import FileSpreadsheet from "lucide-solid/icons/file-spreadsheet"
import FileArchive from "lucide-solid/icons/file-archive"
import FileMusic from "lucide-solid/icons/file-music"
import FileVideoCamera from "lucide-solid/icons/file-video-camera"
import FileBraces from "lucide-solid/icons/file-braces"
import FileCodeCorner from "lucide-solid/icons/file-code-corner"
import FileTerminal from "lucide-solid/icons/file-terminal"
import FileDigit from "lucide-solid/icons/file-digit"
import FileLock from "lucide-solid/icons/file-lock"
import FileType from "lucide-solid/icons/file-type"
import FileChartLine from "lucide-solid/icons/file-chart-line"
import FileSliders from "lucide-solid/icons/file-sliders"
import FileCog from "lucide-solid/icons/file-cog"
import FileAxis3d from "lucide-solid/icons/file-axis-3d"
import Workflow from "lucide-solid/icons/workflow"
import Database from "lucide-solid/icons/database"

/**
 * Les tracés de **fichiers** — la famille qui grandit à chaque format rencontré.
 *
 * Extraite de `icons.tsx` le 2026-11-05 : le fichier dépassait le plafond de 250 lignes du contrat de
 * structure, et cette famille est celle qui s'étend (elle est déjà passée de 6 à 19 tracés). La séparer
 * évite que chaque nouveau format pousse `icons.tsx` un peu plus loin au-dessus de la limite.
 *
 * Aucun de ces tracés n'est une marque : lucide ne fournit pas de logo de langage (pas de Python, JS ou
 * Go). Ce sont des **natures** — accolades pour du JSON, coin de code pour du balisage, diagramme de
 * flux pour du BPMN. Un dessin par langage demanderait une bibliothèque de marques.
 */
export const FILE_GLYPHS = {
  "file-text": FileText,
  "file-image": FileImage,
  "file-code": FileCode,
  "file-spreadsheet": FileSpreadsheet,
  "file-archive": FileArchive,
  "file-audio": FileMusic,
  "file-video": FileVideoCamera,
  "file-braces": FileBraces,
  "file-code-corner": FileCodeCorner,
  "file-terminal": FileTerminal,
  "file-digit": FileDigit,
  "file-lock": FileLock,
  "file-type": FileType,
  "file-chart-line": FileChartLine,
  "file-sliders": FileSliders,
  "file-cog": FileCog,
  "file-axis-3d": FileAxis3d,
  workflow: Workflow,
  database: Database,
} as const
