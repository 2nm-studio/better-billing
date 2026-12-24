/** L'apparence par défaut ; chaque couleur se change par une variable `--bb-*`. */
export const STYLES = `
.bb-pay{--bb-ink:light-dark(oklch(.2 0 0),oklch(.96 0 0));--bb-muted:light-dark(oklch(.45 0 0),oklch(.74 0 0));--bb-ground:light-dark(oklch(1 0 0),oklch(.18 0 0));--bb-line:light-dark(oklch(.9 0 0),oklch(.32 0 0));--bb-edge:light-dark(oklch(.62 0 0),oklch(.55 0 0));--bb-accent:var(--bb-ink);--bb-on-accent:var(--bb-ground);--bb-error:light-dark(oklch(.48 .18 27),oklch(.77 .14 27));color:var(--bb-ink);background:var(--bb-ground);max-width:28rem;margin:0 auto;font-variant-numeric:tabular-nums}
.bb-pay h2{margin:0;font-size:1rem;font-weight:600}
.bb-pay .bb-due{margin:.25rem 0 0;font-size:2.25rem;font-weight:650;letter-spacing:-.02em;line-height:1.15}
.bb-pay p{margin:.25rem 0}
.bb-pay .bb-muted{color:var(--bb-muted);font-size:.875rem}
.bb-pay section{margin-top:1.75rem}
.bb-pay ul{list-style:none;margin:.5rem 0 0;padding:0}
.bb-pay .bb-row{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:space-between;align-items:baseline;padding:.625rem 0;border-top:1px solid var(--bb-line)}
.bb-pay .bb-option{display:flex;width:100%;gap:.75rem;align-items:center;text-align:left;margin-top:.5rem;padding:.75rem .875rem;border:1px solid var(--bb-edge);border-radius:.625rem;background:none;color:inherit;font:inherit;cursor:pointer}
.bb-pay .bb-option[aria-expanded=true]{border-color:var(--bb-accent);outline:1px solid var(--bb-accent)}
.bb-pay .bb-option span{display:block}
.bb-pay .bb-option img{width:2rem;height:2rem;object-fit:contain}
.bb-pay form{margin:.75rem 0 0}
.bb-pay label{display:block;margin-top:.75rem;font-size:.875rem}
.bb-pay form input{box-sizing:border-box;width:100%;margin-top:.25rem;padding:.625rem .75rem;border:1px solid var(--bb-edge);border-radius:.5rem;background:var(--bb-ground);color:inherit;font:inherit}
.bb-pay pre{margin:0;white-space:pre-wrap;font:inherit}
.bb-pay .bb-submit{width:100%;margin-top:1rem;padding:.75rem;border:0;border-radius:.625rem;background:var(--bb-accent);color:var(--bb-on-accent);font:inherit;font-weight:600;cursor:pointer}
.bb-pay .bb-link{padding:0;border:0;background:none;color:inherit;font:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.bb-pay button:disabled{opacity:.55;cursor:wait}
.bb-pay :focus-visible{outline:2px solid var(--bb-accent);outline-offset:2px}
.bb-pay .bb-error{color:var(--bb-error)}
`
