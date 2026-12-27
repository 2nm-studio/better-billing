/** Compile la page de paiement de Billing en un seul script, écrit dans la source. */
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const at = (path) => fileURLToPath(new URL(path, import.meta.url))

const { output } = await build({
  build: {
    modulePreload: false,
    rolldownOptions: { input: at('../src/plugins/checkout-portal/react/main.tsx') },
    write: false,
  },
  configFile: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warn',
  mode: 'production',
})
const [script, ...others] = output
if (others.length > 0) {
  throw new Error(`one file expected, got ${output.map(({ fileName }) => fileName)}`)
}
await writeFile(
  at('../src/plugins/checkout-portal/page-assets.gen.ts'),
  `// Écrit par scripts/checkout-page.mjs : ne pas modifier.\nexport const SCRIPT = '${Buffer.from(script.code).toString('base64')}'\n`,
)
