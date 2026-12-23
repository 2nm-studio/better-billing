import { moli } from '@e2e-dev/moli'
import { web } from '@e2e-dev/web'
import { defineConfig } from 'e2e'

// Chromium reste disponible via web({ browser: 'chromium' }) ; il n'est pas
// installé ni utilisé dans le bootstrap (règle bb-browser-policy).
const app = {
  url: 'http://localhost:6040',
  command: { executable: 'pnpm', args: ['--filter', 'docs', 'dev'], reuseExisting: true },
}

export default defineConfig({
  // Le playground a sa propre configuration (e2e.playground.config.ts).
  tests: 'tests/*.e2e.ts',
  targets: [
    { name: 'moli-fast', engine: web({ browser: moli({ layout: false }) }), app },
    {
      name: 'moli-layout',
      engine: web({ browser: moli({ layout: true, loadResources: true }) }),
      app,
    },
  ],
})
