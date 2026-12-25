import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Les tests qui ouvrent une base dépassent 5 s quand la machine est chargée.
    testTimeout: 20_000,
    // Rapport Allure : résultats écrits dans ./allure-results (artefact CI).
    reporters: ['default', 'allure-vitest/reporter'],
  },
})
