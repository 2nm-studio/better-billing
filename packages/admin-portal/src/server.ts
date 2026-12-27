/**
 * La page du portail : la maquette compilée, servie par Billing. La marque et les réglages lui
 * arrivent par `window.billing` ; ses données sont encore celles de la maquette.
 */
import type { ServedRequest } from '@2nm-studio/better-billing/core'
import { AccessError, publicFiles, staticFile } from '@2nm-studio/better-billing/core'
import { z } from 'zod'
import { asked, lookups, perform } from './actions.js'
import { SCRIPT, STYLE } from './client-assets.gen.js'
import type { Row } from './context.js'
import { directoryOf, namesFrom } from './rows/directory.js'
import { invoicesOf, paymentsOf, settlementsOf } from './rows/money.js'
import { planLabel, plansOf } from './rows/subscriptions.js'
import { snapshotOf } from './snapshot.js'

const script = staticFile('admin.js', SCRIPT)

export interface Portal {
  readonly actions: ReadonlyMap<string, string>
  readonly billing: ServedRequest['billing']
  readonly hidden: readonly string[]
  readonly subtitle: false | string | undefined
  readonly title: false | string | undefined
  readonly titles: ReadonlyMap<string, string>
}

const brandOf = z.object({ name: z.string(), primary: z.string().nullish() })

const hostOf = async ({ billing, hidden, subtitle, title }: Portal) => {
  const brand = brandOf.parse(await billing.call('admin.brand', {}))
  return {
    hidden,
    name: title === false ? '' : (title ?? brand.name),
    ...(brand.primary && { primary: brand.primary }),
    ...(subtitle !== undefined && { subtitle }),
  }
}

/** Rien de ce qui vient de la base ne peut refermer la balise `script`. */
const embedded = (value: unknown): string => JSON.stringify(value).replaceAll('<', '\\u003c')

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

/**
 * Le cœur exige déjà une origine de confiance sur un `POST` de page ; le JSON et la clé d'envoi
 * ferment le formulaire d'un autre site.
 */
const act = async (portal: Portal, request: Request): Promise<Response> => {
  const body = asked.safeParse(await request.json().catch(() => null))
  if (!(request.headers.get('content-type')?.startsWith('application/json') && body.success)) {
    return new Response(null, { status: 400 })
  }
  await hostOf(portal)
  const people = await directoryOf(portal)
  const invoices = await invoicesOf({ ...portal, nameOf: namesFrom(people) })
  const numbers = new Map(
    invoices
      .filter((row) => row.Facture !== 'Brouillon')
      .map((row) => [(row._ as { id: string }).id, String(row.Facture)]),
  )
  const plans = await plansOf({ ...portal, nameOf: namesFrom(people) })
  const reading = { ...portal, nameOf: namesFrom(people) }
  const numbered = new Map(numbers)
  const [payments, settlements] = await Promise.all([
    paymentsOf(reading, numbered),
    settlementsOf(reading, numbered),
  ])
  const byLabel = (rows: readonly Row[], column: string) =>
    new Map(rows.map((row) => [String(row[column]), (row._ as { id: string }).id]))
  return await perform(
    {
      ...lookups(people, {
        invoices: new Map([...numbers].map(([id, number]) => [number, id])),
        payments: byLabel(payments, 'Paiement'),
        planIds: new Map(plans.map((one) => [planLabel(one), one.planId])),
        receipts: byLabel(settlements, 'Reçu'),
        versions: new Map(plans.map((one) => [planLabel(one), one.planVersionId])),
      }),
      call: portal.billing.call,
    },
    body.data,
  )
}

export const render = async (
  portal: Portal,
  { basePath, request, rest }: ServedRequest,
): Promise<Response> => {
  // Les écrans sont dans le fragment (`#factures`) : une seule adresse sert la page.
  if (rest === '' && request.method === 'POST') {
    return await act(portal, request)
  }
  if (rest !== '' || request.method !== 'GET') {
    return new Response(null, { status: 404 })
  }
  let host: Awaited<ReturnType<typeof hostOf>>
  let snapshot: Awaited<ReturnType<typeof snapshotOf>>
  try {
    host = await hostOf(portal)
    snapshot = await snapshotOf(portal)
  } catch (error) {
    if (error instanceof AccessError) {
      return new Response(null, { status: 404 })
    }
    throw error
  }
  // `no-store` : des noms et des montants ne restent dans aucun cache.
  if (request.headers.get('x-admin-data') === 'snapshot') {
    return Response.json(
      { host: { ...host, ...snapshot.host }, rows: snapshot.rows },
      { headers: { 'cache-control': 'no-store' } },
    )
  }
  const nonce = crypto.randomUUID().replaceAll('-', '')
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Administration</title>
<style>${Buffer.from(STYLE, 'base64').toString()}</style>
</head>
<body>
<div id="root"></div>
<script nonce="${nonce}">window.billing=${embedded({ ...host, ...snapshot.host, rows: snapshot.rows })}</script>
<script type="module" src="${publicFiles.addressOf(script, basePath)}"></script>
</body>
</html>
`
  return new Response(html, {
    headers: {
      'content-security-policy': policyOf(nonce),
      'cache-control': 'no-store',
      'content-type': 'text/html; charset=utf-8',
    },
  })
}
