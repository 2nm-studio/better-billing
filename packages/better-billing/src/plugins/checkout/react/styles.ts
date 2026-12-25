/** L'apparence par défaut ; chaque couleur se change par une variable `--bb-*`. */
export const STYLES = `
.bb-pay{--bb-ink:light-dark(oklch(.2 0 0),oklch(.96 0 0));--bb-muted:light-dark(oklch(.45 0 0),oklch(.74 0 0));--bb-ground:light-dark(oklch(1 0 0),oklch(.18 0 0));--bb-line:light-dark(oklch(.9 0 0),oklch(.32 0 0));--bb-edge:light-dark(oklch(.62 0 0),oklch(.55 0 0));--bb-tint:light-dark(oklch(.965 0 0),oklch(.25 0 0));--bb-accent:var(--bb-ink);--bb-on-accent:var(--bb-ground);--bb-error:light-dark(oklch(.48 .18 27),oklch(.77 .14 27));color:var(--bb-ink);background:var(--bb-ground);box-sizing:border-box;max-width:28rem;margin:0 auto;padding:1.5rem 1.25rem;font-variant-numeric:tabular-nums}
.bb-pay h2{margin:0;font-size:1rem;font-weight:600}
.bb-pay .bb-due{margin:.25rem 0 0;font-size:2.25rem;font-weight:650;letter-spacing:-.02em;line-height:1.15}
.bb-pay p{margin:.25rem 0}
.bb-pay .bb-muted{color:var(--bb-muted);font-size:.875rem}
.bb-pay section{margin-top:1.75rem}
.bb-pay ul{list-style:none;margin:.5rem 0 0;padding:0}
.bb-pay .bb-row{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:space-between;align-items:baseline;padding:.625rem 0;border-top:1px solid var(--bb-line)}
.bb-pay .bb-merchant{display:flex;gap:.75rem;align-items:center;margin-bottom:1.25rem}
.bb-pay .bb-merchant img{border-radius:.625rem}
.bb-pay .bb-method{margin-top:.5rem;border:1px solid var(--bb-line);border-radius:.75rem;transition:border-color .15s ease-out}
.bb-pay .bb-method:hover{border-color:var(--bb-edge)}
.bb-pay .bb-method[data-open=true]{border-color:var(--bb-accent)}
.bb-pay .bb-option{display:flex;width:100%;gap:.875rem;align-items:center;text-align:left;padding:.75rem;border:0;border-radius:.75rem;background:none;color:inherit;font:inherit;font-weight:550;cursor:pointer}
.bb-pay .bb-mark{display:grid;flex:none;place-items:center;width:2.75rem;height:2.75rem;overflow:hidden;border-radius:.5rem;background:var(--bb-tint)}
.bb-pay .bb-mark img{width:100%;height:100%;object-fit:contain}
.bb-pay .bb-name{flex:1}
.bb-pay .bb-name span{display:block;font-weight:400}
.bb-pay .bb-icon{flex:none;width:1.375rem;height:1.375rem;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.bb-pay .bb-option>.bb-icon{color:var(--bb-muted);transition:rotate .2s cubic-bezier(.16,1,.3,1)}
.bb-pay .bb-option[aria-expanded=true]>.bb-icon{rotate:90deg}
.bb-pay form{padding:0 .75rem .75rem}
.bb-pay label{display:block;margin-top:.75rem;font-size:.875rem}
.bb-pay form input{box-sizing:border-box;width:100%;margin-top:.25rem;padding:.625rem .75rem;border:1px solid var(--bb-edge);border-radius:.5rem;background:var(--bb-ground);color:inherit;font:inherit}
.bb-pay pre{margin:0;padding:.75rem;border-radius:.5rem;background:var(--bb-tint);white-space:pre-wrap;font:inherit;line-height:1.5}
.bb-pay .bb-submit{width:100%;margin-top:1rem;padding:.75rem;border:0;border-radius:.625rem;background:var(--bb-accent);color:var(--bb-on-accent);font:inherit;font-weight:600;cursor:pointer}
.bb-pay .bb-link{padding:0;border:0;background:none;color:inherit;font:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.bb-pay button:disabled{opacity:.55;cursor:wait}
.bb-pay :focus-visible{outline:2px solid var(--bb-accent);outline-offset:2px}
.bb-pay .bb-error{color:var(--bb-error)}
`
