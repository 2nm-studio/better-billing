/** Une feuille, incorporée à la page : clair et sombre suivent l'appareil. */
export const STYLES = `
:root{color-scheme:light dark}
body{margin:0;font-family:system-ui,sans-serif;background:light-dark(oklch(.97 .003 265),oklch(.17 .006 265));color:light-dark(oklch(.22 .02 265),oklch(.93 .005 265))}
.bb-admin{--bb-primary:#4338ca;--bb-surface:light-dark(#fff,oklch(.21 .008 265));--bb-line:light-dark(oklch(.9 .006 265),oklch(.31 .01 265));--bb-muted:light-dark(oklch(.48 .015 265),oklch(.72 .012 265));display:grid;grid-template-columns:15rem minmax(0,1fr);min-height:100dvh;accent-color:var(--bb-primary)}
.bb-admin aside{border-right:1px solid var(--bb-line);background:var(--bb-surface);padding:1.25rem .75rem}
.bb-admin header{display:flex;gap:.625rem;align-items:center;padding:0 .5rem 1.25rem}
.bb-admin header img{border-radius:.5rem}
.bb-admin header small{display:block;color:var(--bb-muted)}
.bb-admin nav{display:flex;flex-direction:column;gap:.125rem}
.bb-admin nav a{padding:.5rem .625rem;border-radius:.5rem;color:inherit;text-decoration:none}
.bb-admin nav a:hover{background:color-mix(in oklab,var(--bb-primary) 8%,transparent)}
.bb-admin nav a[aria-current=page]{background:color-mix(in oklab,var(--bb-primary) 14%,transparent);font-weight:600}
.bb-admin main{padding:2rem clamp(1rem,4vw,3rem);min-width:0}
.bb-admin h1{margin:0 0 1.5rem;font-size:1.5rem;letter-spacing:-.02em;text-wrap:balance}
.bb-scroll{overflow-x:auto;background:var(--bb-surface);border:1px solid var(--bb-line);border-radius:.75rem}
.bb-admin table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.bb-admin th,.bb-admin td{padding:.75rem 1rem;text-align:left;white-space:nowrap;border-bottom:1px solid var(--bb-line)}
.bb-admin th{font-size:.8125rem;font-weight:600;color:var(--bb-muted)}
.bb-admin tbody tr:last-child td{border-bottom:0}
.bb-admin .bb-amount{text-align:right}
.bb-status{display:inline-block;padding:.125rem .5rem;border-radius:1rem;font-size:.8125rem;background:color-mix(in oklab,currentColor 10%,transparent)}
.bb-status[data-status=processing]{color:light-dark(oklch(.48 .11 70),oklch(.82 .11 80))}
.bb-status[data-status=succeeded],.bb-status[data-status=paid],.bb-status[data-status=settled]{color:light-dark(oklch(.45 .11 160),oklch(.8 .12 160))}
.bb-status[data-status=failed],.bb-status[data-status=voided]{color:light-dark(oklch(.48 .17 25),oklch(.76 .13 25))}
.bb-actions{display:flex;gap:.5rem}
.bb-admin button{font:inherit;font-size:.875rem;padding:.375rem .75rem;border-radius:.5rem;border:1px solid var(--bb-line);background:var(--bb-surface);color:inherit;cursor:pointer}
.bb-admin button.bb-primary{background:var(--bb-primary);border-color:var(--bb-primary);color:#fff}
.bb-admin button:disabled{opacity:.55;cursor:progress}
.bb-admin :focus-visible{outline:2px solid var(--bb-primary);outline-offset:2px}
.bb-error{color:light-dark(oklch(.48 .17 25),oklch(.76 .13 25))}
.bb-dashboard{margin-top:1.5rem;min-width:0}
.bb-chart{display:flex;flex-direction:column;background:var(--bb-surface);border:1px solid var(--bb-line);border-radius:.75rem;padding:.75rem 1rem;overflow:hidden}
.bb-chart header{display:flex;justify-content:space-between;align-items:center;gap:1rem}
.bb-chart h2{margin:0;font-size:.9375rem;flex:1;cursor:grab}
.bb-plot{flex:1;min-height:0;display:flex;gap:1rem}
.bb-plot figure{flex:1;min-width:0;margin:.5rem 0 0}
.bb-hidden{display:flex;gap:.5rem;flex-wrap:wrap}
.bb-actions summary{cursor:pointer;color:var(--bb-muted)}
.bb-empty{color:var(--bb-muted);max-width:65ch}
.bb-todo{padding:0;list-style:none;display:flex;flex-direction:column;gap:.5rem}
@media (max-width:48rem){.bb-admin{grid-template-columns:minmax(0,1fr);grid-template-rows:auto 1fr}.bb-admin aside{border-right:0;border-bottom:1px solid var(--bb-line)}.bb-admin nav{flex-direction:row;overflow-x:auto}.bb-admin nav a{white-space:nowrap}.bb-admin thead{position:absolute;left:-9999px}.bb-admin table,.bb-admin tbody,.bb-admin tr{display:block}.bb-admin tr{padding:.5rem 0;border-bottom:1px solid var(--bb-line)}.bb-admin tbody tr:last-child{border-bottom:0}.bb-admin td{display:flex;justify-content:space-between;align-items:center;gap:1rem;border:0;padding:.25rem 1rem;white-space:normal}.bb-admin td::before{content:attr(data-label);color:var(--bb-muted);font-size:.8125rem}.bb-admin td:empty{display:none}}
`
