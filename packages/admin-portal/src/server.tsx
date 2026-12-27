/** Le rendu sur le serveur : la page entière, ou les données que le navigateur redemande. */
import type { ServedRequest } from '@2nm-studio/better-billing/core'
import { AccessError, BillingError, publicFiles, staticFile } from '@2nm-studio/better-billing/core'
import { renderToString } from 'react-dom/server'
import type { LoaderFunction } from 'react-router'
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router'
import type { RouteId } from './app/routes.js'
import { routesWith } from './app/routes.js'
import { STYLES } from './app/styles.js'
import { SCRIPT } from './client-assets.gen.js'
import { DATA_HEADER } from './data.js'
import type { Portal } from './loaders.js'
import { customers, decide, invoices, overview, payments, shell } from './loaders.js'

const script = staticFile('admin.js', SCRIPT)

const LOADERS: Readonly<Record<RouteId, (portal: Portal) => Promise<unknown>>> = {
  customers,
  invoices,
  overview,
  payments,
  shell,
}

const notFound = () => new Response(null, { status: 404 })

/** Une fonction refusée devient une page introuvable : rien ne dit qu'elle existe. */
const guarded = async <Value,>(work: () => Promise<Value>): Promise<Value> => {
  try {
    return await work()
  } catch (error) {
    if (error instanceof AccessError) {
      throw notFound()
    }
    throw error
  }
}

/** Un refus du métier (déjà décidé, par exemple) se montre ; le reste est une panne. */
const explained = async <Value,>(work: () => Promise<Value>) => {
  try {
    return await guarded(work)
  } catch (error) {
    if (error instanceof BillingError) {
      return { refused: error.code }
    }
    throw error
  }
}

const policyOf = (nonce: string): string =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ')

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
    status,
  })

const routerOf = (portal: Portal, address: string) =>
  createStaticHandler(
    routesWith({
      action: async ({ request }) =>
        await explained(async () => await decide(portal, await request.formData())),
      loader:
        (id): LoaderFunction =>
        async () =>
          await guarded(async () => await LOADERS[id](portal)),
    }),
    { basename: address },
  )

export const render = async (
  portal: Portal,
  { address, basePath, request }: ServedRequest,
): Promise<Response> => {
  const handler = routerOf(portal, address)
  const asked = request.headers.get(DATA_HEADER)
  if (asked !== null) {
    if (!Object.hasOwn(LOADERS, asked)) {
      return json(null, 404)
    }
    try {
      return json(await handler.queryRoute(request, { routeId: asked }))
    } catch (error) {
      return json(null, error instanceof Response ? error.status : 500)
    }
  }
  const context = await handler.query(request)
  if (context instanceof Response) {
    return context
  }
  const nonce = crypto.randomUUID().replaceAll('-', '')
  const body = renderToString(
    <StaticRouterProvider
      context={context}
      nonce={nonce}
      router={createStaticRouter(handler.dataRoutes, context)}
    />,
  )
  const source = publicFiles.addressOf(script, basePath)
  // `address` vient du chemin demandé : `URL` l'a déjà encodé, aucun guillemet n'y tient.
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Administration</title>
<style>${STYLES}</style>
</head>
<body>
<div id="root" data-address="${address}">${body}</div>
<script type="module" src="${source}"></script>
</body>
</html>
`
  return new Response(html, {
    headers: {
      'content-security-policy': policyOf(nonce),
      'content-type': 'text/html; charset=utf-8',
      // Avec `no-referrer`, le navigateur enverrait `Origin: null` sur un formulaire.
      'referrer-policy': 'same-origin',
    },
    status: context.statusCode,
  })
}
