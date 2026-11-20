/**
 * `audit-id` — les identifiants **stables** d'une ligne du fil (`AC-10`a, ADR-017 §H L1).
 *
 * Une ligne d'action ou de raisonnement vit dans trois registres qui ne portent pas le même nom : le
 * message du serveur (`messageID`), la partie de ce message (`partID`), et — pour un appel d'outil —
 * l'appel lui-même (`callID`). Sans eux, une capture d'écran ne se rattache à rien : on ne peut ni
 * relire l'événement d'origine, ni recouper une ligne avec la vue `Logs`.
 *
 * Trois décisions :
 *  - **rien ne s'affiche** : les identifiants vivent dans des attributs `data-*` et dans une infobulle,
 *    jamais dans le texte de la ligne — la densité du fil prime (`AC-1`) ;
 *  - **un identifiant incomplet est refusé** : une partie sans `messageID` ou sans `partID` ne rend
 *    rien. Écrire `data-part=""` ferait croire à un identifiant qui n'existe pas ;
 *  - **la ligne reste rendue** : une action réelle ne disparaît pas parce qu'elle n'est pas auditable.
 */

export type AuditID = {
  readonly messageID: string
  readonly partID: string
  /** L'appel d'outil : présent pour un pas, absent pour un raisonnement. */
  readonly callID?: string
}

/** Ce dont `auditId` a besoin : toute partie du fil porte un `id`, et un message peut la nommer. */
export type AuditablePart = {
  readonly id: string
  readonly messageID?: string
  readonly callID?: string
}

/** Une valeur vide ou faite d'espaces n'est pas un identifiant : elle se comporte comme absente. */
function filled(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? ""
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Les identifiants d'une partie, ou `undefined` quand la partie n'est pas rattachable.
 *
 * `partID` est le `id` de la partie côté serveur : c'est le même champ qui sert déjà de clé de rendu
 * (`TraceList`), donc les deux ne peuvent pas diverger.
 */
export function auditId(part: AuditablePart): AuditID | undefined {
  const messageID = filled(part.messageID)
  const partID = filled(part.id)
  if (!messageID || !partID) return undefined
  const callID = filled(part.callID)
  return callID ? { messageID, partID, callID } : { messageID, partID }
}

/**
 * Le texte de l'infobulle : les identifiants séparés par `·`, jamais du JSON.
 *
 * Les valeurs ne sont **pas** raccourcies : un identifiant tronqué ne se recopie pas, et c'est
 * précisément ce qu'on vient chercher dans cette bulle. `auditId` garantit les deux premiers champs
 * non vides ; le repli couvre un appel direct, et il dit qu'il n'y a rien à montrer plutôt que de
 * produire une bulle vide.
 */
export function auditLabel(id: AuditID): string {
  const parts = [id.messageID, id.partID, id.callID ? `call ${id.callID}` : undefined].flatMap((value) =>
    value !== undefined && value.length > 0 ? [value] : [],
  )
  return parts.length > 0 ? parts.join(" · ") : "no identifier"
}
