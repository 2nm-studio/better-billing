import { moli } from '@e2e-dev/moli'
import { web } from '@e2e-dev/web'
import { defineConfig } from 'e2e'

const app = {
  url: 'http://localhost:6050',
  command: { executable: 'pnpm', args: ['--filter', 'playground', 'dev'], reuseExisting: true },
}

export default defineConfig({
  tests: 'tests/playground/*.e2e.ts',
  targets: [
    {
      name: 'moli-layout',
      // Sans --realtime, Moli ne calcule la mise en page qu'à la demande : ce qui
      // apparaît ensuite reste de taille nulle (lexmount/moli#1080).
      engine: web({
        browser: moli({ args: ['--realtime'], layout: true, loadResources: true }),
      }),
      app,
    },
  ],
})
