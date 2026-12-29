/** Remet un document au navigateur, comme un fichier. */
import type { DocumentFile } from './client.js'

/** Le temps que le navigateur lise le fichier avant qu'on libère son adresse. */
const KEPT_MS = 60_000

export const save = ({ base64, contentType, fileName }: DocumentFile): void => {
  if (!base64) {
    // Pas encore produit : la page le dit et propose « Régénérer », sans fichier vide.
    throw new Error('the document is not ready')
  }
  // Pas d'adresse `data:` : au-delà de 2 Mo le navigateur la refuse, et perd le nom du fichier.
  const bytes = Uint8Array.from(atob(base64), (letter) => letter.codePointAt(0) ?? 0)
  const url = URL.createObjectURL(new Blob([bytes], { type: contentType ?? 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName ?? 'document.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), KEPT_MS)
}
