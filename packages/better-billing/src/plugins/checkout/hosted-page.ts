/** La page de paiement que Billing sert lui-même, sous l'adresse du plugin. */
import { publicFiles, staticFile } from '../../core/index.js'
import { SCRIPT } from './page-assets.gen.js'

const script = staticFile('checkout.js', SCRIPT)

const POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ')

const htmlOf = (src: string): string => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Paiement</title>
<style>:root{color-scheme:light dark}body{margin:0;padding:clamp(0rem,4vw,3rem) clamp(0rem,3vw,1.5rem);font-family:system-ui,sans-serif;background:light-dark(oklch(.96 .004 265),oklch(.16 .006 265))}</style>
</head>
<body>
<div id="root"></div>
<noscript>Activez JavaScript pour payer.</noscript>
<script type="module" src="${src}"></script>
</body>
</html>
`

/** Publique : le jeton reste dans l'adresse, et ce sont les appels qui le vérifient. */
export const hostedPage = {
  path: '*',
  public: true,
  respond: ({ basePath }: { readonly basePath: string }) => ({
    body: htmlOf(publicFiles.addressOf(script, basePath)),
    contentType: 'text/html; charset=utf-8',
    headers: {
      'content-security-policy': POLICY,
      // Le jeton est dans l'adresse : aucun autre site ne doit la recevoir.
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    },
  }),
} as const
