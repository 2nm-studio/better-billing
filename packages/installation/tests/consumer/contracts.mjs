// Ce que Node charge quand on n'importe que des contrats.
import { registerHooks } from 'node:module'

const loaded = []
registerHooks({
  load(url, context, nextLoad) {
    loaded.push(url)
    return nextLoad(url, context)
  },
})

await import('@2nm-studio/better-billing-notes/contract')
await import('@2nm-studio/better-billing-digest/contract')

process.stdout.write(JSON.stringify(loaded))
