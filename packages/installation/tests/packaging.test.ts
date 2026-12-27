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
const PACKAGES = ['better-billing', 'notes', 'digest'] as const
const WITNESSES = ['notes', 'digest'] as const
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
  const manifest = join(ROOT, 'packages', name, 'package.json')
  const { version } = JSON.parse(readFileSync(manifest, 'utf8'))
  return join(tarballs, `2nm-studio-${file}-${version}.tgz`)
}

const packed = (name: string) =>
  JSON.parse(run('tar', ['-xzOf', tarball(name), 'package/package.json'], work))

/** Écrit un fichier dans l'application, puis renvoie ce qu'il affiche. */
const probe = (name: string, lines: readonly string[]): string => {
  writeFileSync(join(drizzleApp, name), lines.join('\n'))
  return run('node', [name], drizzleApp)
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
    `overrides:\n  '@2nm-studio/better-billing-notes': '${local('notes')}'\n`,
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

  test('partagent une seule copie du paquet principal', () => {
    const scope = join(drizzleApp, 'node_modules', '@2nm-studio')
    const seenBy = (name: string) =>
      realpathSync(join(dirname(realpathSync(join(scope, name))), 'better-billing'))
    const app = realpathSync(join(scope, 'better-billing'))

    expect(['better-billing-digest', 'better-billing-notes'].map(seenBy)).toStrictEqual([app, app])
  })

  test("donnent à un plugin, par `/core`, les mêmes classes qu'à l'application", () => {
    const answer = probe('core.mjs', [
      "import * as root from '@2nm-studio/better-billing'",
      "import { BillingError, definePlugin } from '@2nm-studio/better-billing/core'",
      'process.stdout.write(String(root.BillingError === BillingError && typeof definePlugin))',
    ])

    expect(answer).toBe('function')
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

  test.each([
    '@2nm-studio/better-billing/dist/core/plugin.js',
    '@2nm-studio/better-billing-notes/dist/index.js',
  ])("refusent l'import du fichier interne %s", (file) => {
    // Un import interdit à dessein : écrit ici, il n'existe que le temps du test.
    const answer = probe('internal.mjs', [
      "const found = () => 'accepted'",
      'const refused = (error) => error.code',
      `process.stdout.write(await import('${file}').then(found, refused))`,
    ])

    expect(answer).toBe('ERR_PACKAGE_PATH_NOT_EXPORTED')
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

  test('ne publient que le paquet principal, sur le registre local, sans effet au chargement', () => {
    const manifest = packed('better-billing')

    expect(manifest.publishConfig).toStrictEqual({ registry: LOCAL_REGISTRY })
    expect(manifest.sideEffects).toBe(false)
    expect(Object.keys(manifest.dependencies)).toStrictEqual([
      '@clack/prompts',
      '@mrleebo/prisma-ast',
      'commander',
      'jiti',
    ])
    // L'application et la bibliothèque doivent partager le même Zod.
    expect(manifest.peerDependencies.zod).toBe('^4.6.7')
    expect(Object.keys(manifest.exports)).toStrictEqual([
      '.',
      './core',
      './client',
      './node',
      './adapters/drizzle',
      './adapters/prisma',
      './invoicing',
      './invoicing/storage/folder',
      './invoicing/reminders',
      './invoicing/contract',
      './invoicing/drizzle',
      './invoicing/prisma',
      './payments',
      './payments/contract',
      './payments/manual',
      './notifications',
      './notifications/contract',
      './workflows',
      './workflows/contract',
      './auditor',
      './auditor/contract',
      './checkout-portal',
      './checkout-portal/contract',
      './openapi',
      './asyncapi',
      './reference',
      './catalog',
      './catalog/contract',
      './directory',
      './directory/contract',
      './branding',
      './branding/contract',
      './subscriptions',
      './subscriptions/contract',
      './subscriptions/reminders',
      './entitlements',
      './entitlements/contract',
      './webhooks',
      './webhooks/contract',
    ])
  })

  test.each(WITNESSES)('ne laissent jamais publier le témoin %s', (name) => {
    expect(packed(name).private).toBe(true)
  })

  test.each(PACKAGES)('ne livrent que le code construit de %s', (name) => {
    const files = run('tar', ['-tzf', tarball(name)], work).split('\n')

    expect(files).toContain('package/package.json')
    expect(files.filter((file) => file.endsWith('.js'))).not.toHaveLength(0)
    expect(files.filter((file) => SHIPPED_SOURCE.test(file))).toStrictEqual([])
  })
})
