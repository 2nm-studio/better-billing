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
      engine: web({ browser: moli({ layout: true, loadResources: true }) }),
      app,
    },
  ],
})
