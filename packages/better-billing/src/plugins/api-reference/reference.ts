/** La page qui affiche les documents installés, rendue par Scalar. */
import type { MountOptions, PageRequest } from '../../core/index.js'
import { contract, definePlugin } from '../../core/index.js'

/** Version fixée : la page ne change pas sans que la bibliothèque change. */
const SCRIPT = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0'

export interface ReferenceOptions extends MountOptions {
  /** Adresse du code de la page, pour le servir vous-même. */
  readonly script?: string | undefined
  readonly title?: string | undefined
}

const DOCUMENTS = [
  { plugin: 'openapi', title: 'OpenAPI' },
  { plugin: 'asyncapi', title: 'AsyncAPI' },
]

/** Ni assistant, ni mesure d'usage, ni offres : la page n'envoie pas vos documents ailleurs. */
const QUIET = { agent: { disabled: true }, showDeveloperTools: 'never', telemetry: false }

const ENTITIES: Readonly<Record<string, string>> = {
  '"': '&quot;',
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
}
const SPECIAL = /["&<>]/gu
const escaped = (value: string): string =>
  value.replaceAll(SPECIAL, (found) => ENTITIES[found] ?? found)

const pageOf = (
  { registry }: PageRequest,
  { script = SCRIPT, title = 'Référence de l’API' }: ReferenceOptions,
): string => {
  const sources = DOCUMENTS.filter(({ plugin }) => registry.plugins.includes(plugin)).map(
    (document) => ({
      title: document.title,
      url: registry.pages.find(({ plugin }) => plugin === document.plugin)?.path ?? '',
    }),
  )
  // `<` échappé : aucune valeur ne peut fermer la balise.
  const configuration = JSON.stringify({ ...QUIET, sources }).replaceAll('<', '\\u003c')
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(title)}</title>
</head>
<body>
<div id="app"></div>
<script src="${escaped(script)}"></script>
<script>Scalar.createApiReference('#app', ${configuration})</script>
</body>
</html>`
}

export const reference = (options: ReferenceOptions = {}) =>
  definePlugin(contract('reference', 1, { title: 'Page de référence' }).define([]), {
    basePath: options.basePath,
    relativePath: options.relativePath,
    pages: {
      page: {
        action: 'reference.page',
        path: '',
        respond: (request) => ({
          body: pageOf(request, options),
          contentType: 'text/html; charset=utf-8',
        }),
      },
    },
  })
