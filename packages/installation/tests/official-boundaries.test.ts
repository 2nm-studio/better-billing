import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

// Dans un seul paquet, ni `exports` ni `rootDir` ne séparent les plugins : on lit leurs imports.
const SOURCES = fileURLToPath(new URL('../../better-billing/src/', import.meta.url))

const IMPORTED = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"](?<specifier>[^'"]+)['"]/gu
const ITSELF = /^@2nm-studio\/better-billing(?:\/|$)/u
const PLUGIN = /^plugins\/[^/]+\//u
// La ligne de commande compose comme une application : elle emploie ce plugin-là.
const COMMAND = /^cli\//u
const COMPOSED = 'plugins/api-reference/openapi.js'
const PUBLIC = /^(?:core\/index|plugins\/[^/]+\/contract\/index)\.js$/u
// Un repository a besoin des types de son adaptateur.
const ADAPTER = /^adapters\/(?:drizzle|prisma)\.js$/u
const REPOSITORY = /^plugins\/[^/]+\/repository\//u

/** Un plugin n'atteint que ses fichiers, l'entrée du cœur et les contrats. */
const allows = (file: string, specifier: string): boolean => {
  if (!specifier.startsWith('.')) {
    return !ITSELF.test(specifier)
  }
  const target = posix.join(posix.dirname(file), specifier)
  const own = PLUGIN.exec(file)?.[0]
  if (COMMAND.test(file) && target === COMPOSED) {
    return true
  }
  if (own === undefined) {
    // Le reste du paquet n'importe aucun plugin.
    return !target.startsWith('plugins/')
  }
  const typed = REPOSITORY.test(file) && ADAPTER.test(target)
  return typed || target.startsWith(own) || PUBLIC.test(target)
}

/** Les imports interdits d'un dossier `src`, écrits `fichier → import`. */
const forbidden = (sources: string): string[] =>
  readdirSync(sources, { encoding: 'utf8', recursive: true })
    .filter((path) => path.endsWith('.ts'))
    .flatMap((path) => {
      const file = path.split(sep).join(posix.sep)
      const code = readFileSync(join(sources, path), 'utf8')
      return [...code.matchAll(IMPORTED)]
        .map((found) => found.groups?.specifier ?? '')
        .filter((specifier) => !allows(file, specifier))
        .map((specifier) => `${file} → ${specifier}`)
    })

const work = mkdtempSync(join(tmpdir(), 'better-billing-boundaries-'))
let probes = 0

/** Un dossier `src` qui ne contient que ce fichier. */
const sourcesWith = (file: string, specifier: string): string => {
  probes += 1
  const sources = join(work, String(probes))
  mkdirSync(join(sources, dirname(file)), { recursive: true })
  writeFileSync(join(sources, file), `export * from '${specifier}'\n`)
  return sources
}

beforeAll(() => {
  mkdirSync(work, { recursive: true })
})

afterAll(() => {
  rmSync(work, { force: true, recursive: true })
})

describe('les frontières des plugins du paquet principal', () => {
  const file = 'plugins/invoicing/repository/drizzle/index.ts'

  test('seule la ligne de commande compose avec le plugin OpenAPI', () => {
    const specifier = '../plugins/api-reference/openapi.js'
    expect(forbidden(sourcesWith('cli/client.ts', specifier))).toStrictEqual([])
    expect(forbidden(sourcesWith('core/index.ts', specifier))).toHaveLength(1)
    expect(forbidden(sourcesWith('cli/client.ts', '../plugins/payments/index.js'))).toHaveLength(1)
  })

  test.each([
    '../../../../core/index.js',
    '../../../payments/contract/index.js',
    '../../internal/money.js',
    '../../../../adapters/drizzle.js',
    'drizzle-orm',
  ])('un plugin peut importer %s', (specifier) => {
    expect(forbidden(sourcesWith(file, specifier))).toStrictEqual([])
  })

  test.each([
    '../../../payments/index.js',
    '../../../payments/internal/money.js',
    '../../../../core/plugin.js',
    '../../../../adapters/engine.js',
    '@2nm-studio/better-billing/core',
  ])('un plugin ne peut pas importer %s', (specifier) => {
    expect(forbidden(sourcesWith(file, specifier))).toStrictEqual([`${file} → ${specifier}`])
  })

  test("hors de son repository, un plugin n'atteint pas les adaptateurs", () => {
    const outside = sourcesWith('plugins/invoicing/index.ts', '../../adapters/drizzle.js')

    expect(forbidden(outside)).toHaveLength(1)
  })

  test("le cœur n'importe aucun plugin", () => {
    const specifier = '../plugins/invoicing/contract/index.js'

    expect(forbidden(sourcesWith('core/index.ts', specifier))).toHaveLength(1)
  })

  test('le code du paquet les respecte', () => {
    expect(readdirSync(SOURCES)).toContain('core')
    expect(forbidden(SOURCES)).toStrictEqual([])
  })
})

// Un plugin lit l'heure avec `ctx.now()` : l'application et ses tests la règlent.
const WALL_CLOCK = /\bnew\s+Date\(\s*\)|\bDate\.now\(\)/u

const PLUGIN_SOURCES = [
  '../../better-billing/src/plugins/',
  '../../notes/src/',
  '../../digest/src/',
].map((path) => fileURLToPath(new URL(path, import.meta.url)))

describe("l'heure dans les plugins", () => {
  test.each(['new Date()', 'new Date( )', 'Date.now()'])('%s est refusé', (code) => {
    expect(WALL_CLOCK.test(code)).toBe(true)
  })

  test.each(['new Date(invoice.dueOn)', 'ctx.now()', 'Date.parse(value)'])(
    '%s est permis',
    (code) => {
      expect(WALL_CLOCK.test(code)).toBe(false)
    },
  )

  test('aucun plugin du dépôt ne lit celle de la machine', () => {
    const offending = PLUGIN_SOURCES.filter((folder) => existsSync(folder)).flatMap((folder) =>
      readdirSync(folder, { encoding: 'utf8', recursive: true })
        .filter((path) => path.endsWith('.ts'))
        .filter((path) => WALL_CLOCK.test(readFileSync(join(folder, path), 'utf8'))),
    )

    expect(offending).toStrictEqual([])
  })
})
