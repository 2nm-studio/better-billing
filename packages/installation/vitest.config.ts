import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Empaqueter et installer prend plus de temps qu'un test ordinaire.
    hookTimeout: 180_000,
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
  },
})
