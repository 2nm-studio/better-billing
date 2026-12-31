import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const core = fileURLToPath(new URL('../better-billing/src', import.meta.url))

export default defineConfig({
  // Le portail est essayé contre les sources, avec une seule copie du cœur.
  resolve: {
    alias: [
      { find: /^@2nm-studio\/better-billing\/core$/u, replacement: `${core}/core/index.ts` },
      {
        find: /^@2nm-studio\/better-billing\/(?<plugin>.+)$/u,
        replacement: `${core}/plugins/$<plugin>/index.ts`,
      },
    ],
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 20_000 },
})
