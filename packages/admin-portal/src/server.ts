/**
 * La page du portail : la maquette compilée, servie par Billing. La marque et les réglages lui
 * arrivent par `window.billing` ; ses données sont encore celles de la maquette.
 */
import type { ServedRequest } from '@2nm-studio/better-billing/core'
import { AccessError, publicFiles, staticFile } from '@2nm-studio/better-billing/core'
import { z } from 'zod'
import { SCRIPT, STYLE } from './client-assets.gen.js'

const script = staticFile('admin.js', SCRIPT)

export interface Portal {
  readonly billing: ServedRequest['billing']
  readonly hidden: readonly string[]
  readonly subtitle: false | string | undefined
  readonly title: false | string | undefined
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

export const render = async (
  portal: Portal,
  { basePath, request, rest }: ServedRequest,
): Promise<Response> => {
  // Les écrans sont dans le fragment (`#factures`) : une seule adresse sert la page.
  if (rest !== '' || request.method !== 'GET') {
    return new Response(null, { status: 404 })
  }
  let host: Awaited<ReturnType<typeof hostOf>>
  try {
    host = await hostOf(portal)
  } catch (error) {
    if (error instanceof AccessError) {
      return new Response(null, { status: 404 })
    }
    throw error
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
<script nonce="${nonce}">window.billing=${embedded(host)}</script>
<script type="module" src="${publicFiles.addressOf(script, basePath)}"></script>
</body>
</html>
`
  return new Response(html, {
    headers: {
      'content-security-policy': policyOf(nonce),
      'content-type': 'text/html; charset=utf-8',
    },
  })
}
