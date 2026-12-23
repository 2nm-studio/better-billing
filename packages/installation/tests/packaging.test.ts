import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const FIXTURES = fileURLToPath(new URL('consumer/', import.meta.url))
const PACKAGES = ['core', 'better-billing', 'notes', 'digest'] as const
const LOCAL_REGISTRY = 'http://127.0.0.1:7677/npm/'

const CODE_OF_A_PLUGIN = /better-billing-(?:notes|digest)\/dist\/(?:index|internal|repository)/u
const CONTRACT_OF_NOTES = /better-billing-notes\/dist\/contract\//u
const SHIPPED_SOURCE = /^package\/(?:src|tests)\//u

const run = (command: string, args: readonly string[], cwd: string): string =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

const work = mkdtempSync(join(tmpdir(), 'better-billing-consumer-'))
const tarballs = join(work, 'tarballs')
const drizzleApp = join(work, 'drizzle-app')
const prismaApp = join(work, 'prisma-app')

// Le même pnpm que le dépôt : hors de lui, une autre version globale répondrait.
const { packageManager } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

const tarball = (name: string): string => {
  const file = name === 'better-billing' ? name : `better-billing-${name}`
  return join(tarballs, `2nm-studio-${file}-0.0.0.tgz`)
}

const install = (app: string, registry: string, more: Record<string, string>): void => {
  mkdirSync(app)
  const local = (name: string) => `file:${tarball(name)}`
  const dependencies = {
    '@2nm-studio/better-billing': local('better-billing'),
    '@2nm-studio/better-billing-digest': local('digest'),
    '@2nm-studio/better-billing-notes': local('notes'),
    ...more,
  }
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({
      dependencies,
      name: 'consumer',
      packageManager,
      private: true,
      type: 'module',
    }),
  )
  writeFileSync(
    join(app, 'pnpm-workspace.yaml'),
    `overrides:\n  '@2nm-studio/better-billing-core': '${local('core')}'\n  '@2nm-studio/better-billing-notes': '${local('notes')}'\n`,
  )
  writeFileSync(join(app, '.npmrc'), `registry=${registry}\n`)
  run('pnpm', ['install', '--prefer-offline', '--ignore-scripts'], app)
}

beforeAll(() => {
  for (const name of PACKAGES) {
    run('pnpm', ['pack', '--pack-destination', tarballs], join(ROOT, 'packages', name))
  }
  const registry = run('pnpm', ['config', 'get', 'registry'], ROOT).trim()
  install(drizzleApp, registry, {
    '@electric-sql/pglite': '0.6.3',
    'drizzle-orm': '0.45.4',
  })
  install(prismaApp, registry, { '@prisma/client': '7.10.1' })
  for (const file of ['drizzle.mjs', 'contracts.mjs']) {
    copyFileSync(join(FIXTURES, file), join(drizzleApp, file))
  }
  copyFileSync(join(FIXTURES, 'prisma.mjs'), join(prismaApp, 'prisma.mjs'))
  copyFileSync(join(FIXTURES, 'register.ts.txt'), join(prismaApp, 'register.ts'))
})

afterAll(() => {
  rmSync(work, { force: true, recursive: true })
})

describe('les paquets installés dans un projet à part', () => {
  test('composent les deux témoins et répondent', () => {
    expect(JSON.parse(run('node', ['drizzle.mjs'], drizzleApp))).toStrictEqual({
      mostNoted: { note: 'appeler Awa', times: 2 },
      summary: '3 notes : appeler Awa · relancer Paul · appeler Awa',
    })
  })

  test('partagent une seule copie du cœur', () => {
    const scope = join(drizzleApp, 'node_modules', '@2nm-studio')
    const coreSeenBy = (name: string) =>
      realpathSync(join(dirname(realpathSync(join(scope, name))), 'better-billing-core'))
    const seen = ['better-billing', 'better-billing-digest', 'better-billing-notes'].map(coreSeenBy)

    expect(new Set(seen).size).toBe(1)
  })

  test('ne demandent pas Drizzle à une application Prisma', () => {
    expect(readdirSync(join(prismaApp, 'node_modules'))).not.toContain('drizzle-orm')
    expect(run('node', ['prisma.mjs'], prismaApp)).toBe(
      'function function function function function',
    )
  })

  test('chargent un contrat sans le code du plugin', () => {
    const loaded: string[] = JSON.parse(run('node', ['contracts.mjs'], drizzleApp))

    expect(loaded.filter((url) => CONTRACT_OF_NOTES.test(url))).not.toHaveLength(0)
    expect(loaded.filter((url) => CODE_OF_A_PLUGIN.test(url))).toStrictEqual([])
  })

  test("refusent l'import d'un fichier interne", () => {
    // Un import interdit à dessein : écrit ici, il n'existe que le temps du test.
    const probe = [
      "const found = () => 'accepted'",
      'const refused = (error) => error.code',
      "const answer = await import('@2nm-studio/better-billing-notes/dist/index.js').then(found, refused)",
      'process.stdout.write(answer)',
    ]
    writeFileSync(join(drizzleApp, 'internal.mjs'), probe.join('\n'))

    expect(run('node', ['internal.mjs'], drizzleApp)).toBe('ERR_PACKAGE_PATH_NOT_EXPORTED')
  })

  test('typent le code Prisma par la déclaration faite sur le paquet principal', () => {
    const tsc = join(ROOT, 'node_modules', '.bin', 'tsc')
    const args = ['--noEmit', '--strict', '--skipLibCheck', '--module', 'nodenext']
    const result = spawnSync(
      tsc,
      [...args, '--target', 'es2023', '--lib', 'es2023,dom', '--ignoreConfig', 'register.ts'],
      { cwd: prismaApp, encoding: 'utf8' },
    )

    expect(result.stdout).toBe('')
    expect(result.status).toBe(0)
  })

  test.each(PACKAGES)('verrouillent %s sur le registre local, sans effet au chargement', (name) => {
    const manifest = JSON.parse(run('tar', ['-xzOf', tarball(name), 'package/package.json'], work))

    expect(manifest.publishConfig).toStrictEqual({ registry: LOCAL_REGISTRY })
    expect(manifest.sideEffects).toBe(false)
  })

  test.each(PACKAGES)('ne livrent que le code construit de %s', (name) => {
    const files = run('tar', ['-tzf', tarball(name)], work).split('\n')

    expect(files).toContain('package/package.json')
    expect(files.filter((file) => file.endsWith('.js'))).not.toHaveLength(0)
    expect(files.filter((file) => SHIPPED_SOURCE.test(file))).toStrictEqual([])
  })
})
