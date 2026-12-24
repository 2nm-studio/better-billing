/** Les documents dans un dossier du disque : pour un seul serveur. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import type { DocumentStorage } from '../internal/documents/types.js'

export const folderStorage = (folder: string): DocumentStorage => {
  const root = resolve(folder)
  const pathOf = (key: string): string => {
    const path = resolve(root, key)
    if (!path.startsWith(`${root}${sep}`)) {
      throw new Error(`document key outside the folder: ${key}`)
    }
    return path
  }
  return {
    get: async (key) => {
      try {
        return await readFile(pathOf(key))
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
          return
        }
        throw error
      }
    },
    put: async (key, bytes) => {
      const path = pathOf(key)
      await mkdir(dirname(path), { recursive: true })
      // Écrit à côté puis renommé : jamais un fichier à moitié écrit.
      await writeFile(`${path}.tmp`, bytes)
      await rename(`${path}.tmp`, path)
    },
  }
}
