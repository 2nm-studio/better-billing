import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { prismaSchema } from '../../src/adapters/prisma.js'
import { suiteOptions } from './options.js'

describe('the Prisma schemas the notification suites run on', () => {
  it.each([
    ['postgres', 'postgresql'],
    ['mysql', 'mysql'],
  ] as const)('are complete for %s', (folder, provider) => {
    const path = fileURLToPath(new URL(`./${folder}/prisma/schema.prisma`, import.meta.url))
    const written = readFileSync(path, 'utf8')
    const complete = prismaSchema(suiteOptions, { provider, schema: written })

    expect(complete).toBe(written)
  })
})
