import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Rapport Allure : résultats écrits dans ./allure-results (artefact CI).
    reporters: ['default', 'allure-vitest/reporter'],
  },
})
