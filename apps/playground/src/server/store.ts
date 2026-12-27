// Ce que l'application garde sur le disque : la base, les PDF et les e-mails partis.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { DocumentStorage } from '@2nm-studio/better-billing/invoicing'
import { PGlite } from '@electric-sql/pglite'
import { ddl } from '../admin/ddl.js'

const ROOT = fileURLToPath(new URL('../../.pglite/', import.meta.url))
const FILES = `${ROOT}files/`
mkdirSync(FILES, { recursive: true })

export const readJson = <Value>(name: string, fallback: Value): Value => {
  try {
    return JSON.parse(readFileSync(`${ROOT}${name}`, 'utf8')) as Value
  } catch {
    return fallback
  }
}

export const writeJson = (name: string, value: unknown): void => {
  writeFileSync(`${ROOT}${name}`, JSON.stringify(value))
}

const pathOf = (name: string) => `${FILES}${encodeURIComponent(name)}`

export const diskStorage: DocumentStorage = {
  get: (name) => {
    try {
      return Promise.resolve(new Uint8Array(readFileSync(pathOf(name))))
    } catch {
      return Promise.resolve(undefined)
    }
  },
  put: (name, bytes) => {
    writeFileSync(pathOf(name), bytes)
    return Promise.resolve()
  },
}

const open = async (): Promise<PGlite> => {
  const client = new PGlite(`${ROOT}db`)
  const { rows } = await client.query(
    "select 1 from information_schema.tables where table_schema = 'public' limit 1",
  )
  if (rows.length === 0) {
    await client.exec(ddl)
  }
  return client
}

// Une seule connexion par processus : Vite peut recharger ce module.
const shared = globalThis as { playgroundDatabase?: Promise<PGlite> }
shared.playgroundDatabase ??= open()
export const database = await shared.playgroundDatabase

/** Comme au premier démarrage : tables recréées, avec les lignes que leur SQL pose. */
export const erase = async (): Promise<void> => {
  await database.exec(`drop schema public cascade; create schema public; ${ddl}`)
  rmSync(FILES, { force: true, recursive: true })
  mkdirSync(FILES, { recursive: true })
  for (const name of [
    'clock.json',
    'hooks.json',
    'receiver.json',
    'mailer.json',
    'organizations.json',
    'outbox.json',
    'people.json',
    'seeded.json',
    'studio.json',
  ]) {
    rmSync(`${ROOT}${name}`, { force: true })
  }
}
