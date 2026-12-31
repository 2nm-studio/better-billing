import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  // Le prestataire en paquet est essayé contre les sources, avec une seule copie du cœur.
  resolve: {
    alias: {
      '@2nm-studio/better-billing/core': source('./src/core/index.ts'),
      '@2nm-studio/better-billing/payments/contract': source(
        './src/plugins/payments/contract/index.ts',
      ),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // Les tests qui ouvrent une base dépassent 5 s quand la machine est chargée.
    testTimeout: 20_000,
    // Rapport Allure : résultats écrits dans ./allure-results (artefact CI).
    reporters: ['default', 'allure-vitest/reporter'],
  },
})
