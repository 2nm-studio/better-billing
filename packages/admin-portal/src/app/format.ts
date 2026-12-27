const PREFERRED = 'fr-FR'

export const money = (minor: number, currency: string): string => {
  const format = new Intl.NumberFormat(PREFERRED, { currency, style: 'currency' })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 0
  return format.format(minor / 10 ** digits)
}

/** En temps universel : le serveur et le navigateur doivent écrire la même date. */
export const day = (iso: string): string =>
  new Intl.DateTimeFormat(PREFERRED, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso))

const STATUS: Readonly<Record<string, string>> = {
  active: 'Actif',
  archived: 'Archivé',
  cancelled: 'Annulé',
  converted: 'Converti',
  discarded: 'Abandonné',
  done: 'Terminé',
  refused: 'Refusé',
  running: 'En cours',
  sent: 'Envoyé',
  stopped: 'Arrêté',
  draft: 'Brouillon',
  pending: 'En attente',
  processed: 'Traité',
  published: 'Publié',
  replaced: 'Remplacée',
  trialing: 'En essai',
  void: 'Annulée',
  expired: 'Expiré',
  failed: 'Échoué',
  initiated: 'Ouvert',
  issued: 'Émise',
  open: 'À payer',
  paid: 'Payée',
  processing: 'En vérification',
  settled: 'Réglée',
  succeeded: 'Reçu',
}

export const statusLabel = (status: string): string => STATUS[status] ?? status
