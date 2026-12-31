/** Compile le navigateur du portail en un seul script, écrit dans la source. */
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { build } from 'vite'

const at = (path) => fileURLToPath(new URL(path, import.meta.url))

const { output } = await build({
  build: {
    modulePreload: false,
    rolldownOptions: {
      input: at('../src/portal/main.tsx'),
      output: { codeSplitting: false },
    },
    write: false,
  },
  configFile: false,
  // Les écrans importent leurs composants par `@/`.
  resolve: { alias: { '@': at('../src/portal') } },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warn',
  mode: 'production',
  plugins: [tailwindcss()],
})
const script = output.find(({ type }) => type === 'chunk')
const style = output.find(({ fileName }) => fileName.endsWith('.css'))
const others = output.filter((file) => file !== script && file !== style)
if (!(script && style) || others.length > 0) {
  throw new Error(
    `one script and one stylesheet expected, got ${output.map(({ fileName }) => fileName)}`,
  )
}
await writeFile(
  at('../src/client-assets.gen.ts'),
  `// Écrit par scripts/client.mjs : ne pas modifier.\nexport const SCRIPT = '${Buffer.from(script.code).toString('base64')}'\nexport const STYLE = '${Buffer.from(style.source).toString('base64')}'\n`,
)
