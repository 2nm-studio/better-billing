/** Trouver le `billing.ts` d'un projet : un fichier qui crée Billing avec cette bibliothèque. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const USUAL = ['', 'src', 'src/lib', 'src/server', 'lib', 'app', 'server']
const SKIPPED: ReadonlySet<string> = new Set(['node_modules', 'dist', 'build', 'coverage'])
const IMPORTED = /from\s+['"]@2nm-studio\/better-billing(?:\/[^'"]*)?['"]/u
const CREATES = /\bcreateBilling\s*\(/u

const isBilling = (file: string): boolean => {
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
    return false
  }
  const source = readFileSync(file, 'utf8')
  return IMPORTED.test(source) && CREATES.test(source)
}

const everywhere = (folder: string): readonly string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      const skipped = entry.name.startsWith('.') || SKIPPED.has(entry.name)
      return skipped ? [] : everywhere(join(folder, entry.name))
    }
    return entry.name === 'billing.ts' ? [join(folder, entry.name)] : []
  })

export const findBillingFiles = (root: string): readonly string[] => {
  const usual = USUAL.map((folder) => join(root, folder, 'billing.ts')).filter(isBilling)
  return usual.length > 0 ? usual : everywhere(root).filter(isBilling)
}
