import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, test } from 'vitest'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const BIN = join(ROOT, 'node_modules', '.bin')
const PROBE = join(ROOT, 'packages', 'digest', '.generated-probe')

const LINTED = join(ROOT, 'packages', 'digest', 'src', '__probe__')

/** Vérifie un code écrit, le temps du test, dans le plugin `digest`. */
const lint = (code: string) => {
  mkdirSync(LINTED, { recursive: true })
  writeFileSync(join(LINTED, 'probe.ts'), code)
  const { stdout, stderr } = spawnSync(
    join(BIN, 'biome'),
    ['lint', '--reporter=summary', '--colors=off', 'packages/digest/src/__probe__'],
    { cwd: ROOT, encoding: 'utf8' },
  )
  rmSync(LINTED, { force: true, recursive: true })
  return `${stdout}${stderr}`
}

const using = (from: string) => `import * as other from '${from}'\n\nexport const used = other\n`

afterAll(() => {
  for (const probe of [LINTED, PROBE]) {
    rmSync(probe, { force: true, recursive: true })
  }
})

describe('depuis le code du plugin digest', () => {
  test('le cœur et le contrat de notes sont permis', () => {
    for (const from of [
      '@2nm-studio/better-billing/core',
      '@2nm-studio/better-billing-notes/contract',
      '@2nm-studio/better-billing/payments/contract',
      // Les types de l'adaptateur, pour un repository.
      '@2nm-studio/better-billing/adapters/drizzle',
    ]) {
      const report = lint(using(from))

      expect(report).not.toContain('noRestrictedImports')
      expect(report).not.toContain('noUndeclaredDependencies')
    }
  })

  test("le code de notes, la porte de l'application sont refusés", () => {
    for (const from of ['@2nm-studio/better-billing-notes', '@2nm-studio/better-billing']) {
      expect(lint(using(from))).toContain('lint/style/noRestrictedImports')
    }
  })

  test('un paquet absent du package.json est refusé', () => {
    expect(lint(using('hono'))).toContain('lint/correctness/noUndeclaredDependencies')
  })

  test('TypeScript refuse un fichier interne, par son nom comme par son chemin', () => {
    mkdirSync(PROBE, { recursive: true })
    writeFileSync(
      join(PROBE, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { noEmit: true, rootDir: '..' },
        extends: '../tsconfig.json',
        include: ['probe.ts'],
      }),
    )
    writeFileSync(
      join(PROBE, 'probe.ts'),
      "export * from '@2nm-studio/better-billing-notes/dist/index.js'\nexport * from '../../notes/src/index.js'\n",
    )

    const { stdout } = spawnSync(join(BIN, 'tsc'), ['-p', PROBE], { encoding: 'utf8' })

    expect(stdout).toContain('TS2307')
    expect(stdout).toContain('TS6059')
  })
})
