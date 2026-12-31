/** La page qu'un navigateur voit quand le portail lui est refusé (BB-70). */
import type { PageRefusal, PageResponse } from '@2nm-studio/better-billing/core'
import { CompositionError } from '@2nm-studio/better-billing/core'

const DARK_TEXT = '#14181a'
const WEB = /^https?:\/\//u
const LOCAL = /^\/(?![/\\])/u
const SAID = {
  401: 'Connectez-vous pour ouvrir cette page.',
  404: 'Page introuvable ou accès refusé.',
} as const

/** Un chemin de l'application ou une adresse web : la valeur finit dans un lien. */
export const backAddress = (backUrl: false | string): false | string => {
  if (backUrl === false || LOCAL.test(backUrl) || (WEB.test(backUrl) && URL.canParse(backUrl))) {
    return backUrl
  }
  throw new CompositionError('PLUGIN_OPTION_INVALID', 'admin backUrl: a path or an http(s) URL')
}

const escaped = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

/** Du texte sombre sur une couleur claire, blanc sinon. */
const readableOn = (colour: string): string => {
  const digits = colour.slice(1)
  const full = digits.length === 3 ? [...digits].map((one) => one + one).join('') : digits
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) =>
    Number.parseInt(full.slice(at, at + 2), 16),
  )
  return red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? DARK_TEXT : '#fff'
}

export interface Refusal {
  readonly backUrl: false | string
  readonly logo?: string | undefined
  readonly name: string
  readonly primary?: string | undefined
  readonly status: PageRefusal['status']
}

export const refusalPage = ({ backUrl, logo, name, primary, status }: Refusal): PageResponse => {
  const colour = primary ?? '#245c2f'
  return {
    body: `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escaped(SAID[status])}</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font:16px/1.5 system-ui,sans-serif;background:#f6f8f9;color:#14181a}
main{width:100%;max-width:26rem}
.brand{display:flex;align-items:center;gap:12px;margin:0 0 32px;font-weight:600;overflow-wrap:anywhere}
.brand img{width:40px;height:40px;object-fit:contain}
h1{margin:0 0 24px;font-size:1.625rem;line-height:1.25;letter-spacing:-.01em;text-wrap:balance}
a{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 20px;border-radius:8px;background:${colour};color:${readableOn(colour)};font-weight:600;text-decoration:none}
a:focus-visible{outline:2px solid currentColor;outline-offset:3px}
a:hover{filter:brightness(1.1)}
@media (prefers-color-scheme:dark){body{background:#101314;color:#eef1f2}}
</style>
</head>
<body>
<main>
<p class="brand">${logo ? `<img src="${escaped(logo)}" alt="">` : ''}<span>${escaped(name)}</span></p>
<h1>${escaped(SAID[status])}</h1>
${backUrl === false ? '' : `<a href="${escaped(backUrl)}"><span aria-hidden="true">←</span>Retour à l’application</a>`}
</main>
</body>
</html>
`,
    contentType: 'text/html; charset=utf-8',
    headers: {
      'content-security-policy':
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: https:; frame-ancestors 'none'; base-uri 'none'",
    },
  }
}
