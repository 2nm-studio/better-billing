/** L'apparence par défaut ; chaque couleur se change par une variable `--bb-*`. */
export const STYLES = `
.bb-pay{--bb-ink:light-dark(oklch(.22 .01 265),oklch(.96 0 0));--bb-muted:light-dark(oklch(.47 .015 265),oklch(.73 .01 265));--bb-ground:light-dark(oklch(1 0 0),oklch(.21 .008 265));--bb-tint:light-dark(oklch(.97 .004 265),oklch(.25 .01 265));--bb-line:light-dark(oklch(.91 .005 265),oklch(.32 .01 265));--bb-edge:light-dark(oklch(.68 .012 265),oklch(.52 .012 265));--bb-accent:var(--bb-ink);--bb-on-accent:var(--bb-ground);--bb-error:light-dark(oklch(.48 .18 27),oklch(.77 .14 27));color:var(--bb-ink);container-type:inline-size;width:100%;max-width:58rem;margin:0 auto;font-variant-numeric:tabular-nums;line-height:1.45;text-align:left}
.bb-pay *{box-sizing:border-box}
/* Les styles de l'application hôte sur ces balises ne doivent pas déformer la page. */
.bb-pay section,.bb-pay form,.bb-pay fieldset,.bb-pay label{display:block;margin:0;padding:0;color:inherit}
.bb-pay legend{color:inherit}
.bb-pay .bb-card{display:grid;overflow:hidden;border:1px solid var(--bb-line);border-radius:1rem;background:var(--bb-ground)}
@container (min-width:44rem){.bb-pay .bb-card{grid-template-columns:5fr 7fr}}
.bb-pay .bb-summary{padding:1.75rem 1.5rem;background:var(--bb-tint)}
.bb-pay .bb-pane{padding:1.75rem 1.5rem}
.bb-pay h1,.bb-pay h2,.bb-pay p{margin:0}
.bb-pay h1{font-size:1rem;font-weight:600}
.bb-pay h2,.bb-pay legend{padding:0;font-size:.875rem;font-weight:600}
.bb-pay small{display:block;color:var(--bb-muted);font-size:.8125rem;font-weight:400}
.bb-pay .bb-merchant{display:flex;gap:.75rem;align-items:center;margin-bottom:2rem}
.bb-pay .bb-merchant img{border-radius:.625rem}
.bb-pay .bb-headline{color:var(--bb-muted)}
.bb-pay .bb-due{margin:.125rem 0 .25rem;font-size:2.5rem;font-weight:700;letter-spacing:-.025em;line-height:1.1}
.bb-pay section{margin-top:1.5rem}
.bb-pay ul{list-style:none;margin:1.5rem 0 0;padding:0}
.bb-pay h2+ul{margin-top:.5rem}
.bb-pay .bb-row{display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;padding:.75rem;border:1px solid var(--bb-line);border-radius:.75rem;background:var(--bb-ground)}
.bb-pay .bb-row+.bb-row{margin-top:.5rem}
.bb-pay .bb-row>span{flex:1;min-width:8rem;font-size:.875rem;font-weight:550}
.bb-pay .bb-icon{flex:none;width:1.375rem;height:1.375rem;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.bb-pay fieldset{margin:0 0 1.25rem;border:0;min-width:0}
.bb-pay .bb-choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(10.5rem,1fr));gap:.5rem;margin-top:.5rem}
.bb-pay .bb-choice{position:relative;display:flex;gap:.625rem;align-items:center;margin:0;padding:.625rem;border:1px solid var(--bb-line);border-radius:.75rem;font-size:.875rem;font-weight:550;cursor:pointer;transition:border-color .15s ease-out,background-color .15s ease-out}
.bb-pay .bb-choice:hover{border-color:var(--bb-edge)}
.bb-pay .bb-choice input{position:absolute;opacity:0;pointer-events:none}
.bb-pay .bb-choice:has(input:checked){border-color:var(--bb-accent);box-shadow:0 0 0 1px var(--bb-accent);background:var(--bb-tint)}
.bb-pay .bb-choice:has(input:focus-visible){outline:2px solid var(--bb-accent);outline-offset:2px}
.bb-pay .bb-mark{display:grid;flex:none;place-items:center;width:2.5rem;height:2.5rem;overflow:hidden;border-radius:.5rem;background:var(--bb-tint)}
.bb-pay .bb-mark img{width:100%;height:100%;object-fit:contain}
.bb-pay .bb-badge { position: absolute; top: -0.5rem; right: 0.625rem; padding: 1px 8px; border: 1px solid var(--bb-edge); border-radius: 999px; background: var(--bb-tint); font-size: 0.75em; font-style: normal; font-weight: 500; white-space: nowrap; }
.bb-name{min-width:0;line-height:1.25}
.bb-pay .bb-name small{display:flex;gap:.25rem;align-items:center;margin-top:.125rem}
.bb-pay .bb-form{margin-top:1.5rem;padding-top:1.5rem;border-top:1px solid var(--bb-line)}
.bb-pay .bb-instructions{margin-bottom:1rem;padding:.875rem 1rem;border-radius:.75rem;background:var(--bb-tint);white-space:pre-wrap;font-size:.9375rem}
.bb-pay .bb-form label{display:block;margin-top:1rem;font-size:.875rem;font-weight:550}
.bb-pay .bb-form input{width:100%;margin-top:.375rem;padding:.6875rem .75rem;border:1px solid var(--bb-edge);border-radius:.625rem;background:var(--bb-ground);color:inherit;font:inherit;font-size:1rem;font-weight:400;caret-color:var(--bb-accent)}
.bb-pay .bb-group{display:flex;margin-top:.375rem;border:1px solid var(--bb-edge);border-radius:.625rem;overflow:hidden}
.bb-pay .bb-group input{flex:1;min-width:0;margin:0;border:0;border-radius:0;font-size:1.25rem;font-weight:600;appearance:textfield;-moz-appearance:textfield}
.bb-pay .bb-group input::-webkit-inner-spin-button{appearance:none}
.bb-pay .bb-group input:focus-visible{outline:0}
.bb-pay .bb-group:focus-within{outline:2px solid var(--bb-accent);outline-offset:1px}
.bb-pay .bb-group>span{display:flex;align-items:center;padding:0 .875rem;border-left:1px solid var(--bb-edge);background:var(--bb-tint);color:var(--bb-muted);font-weight:600}
.bb-pay .bb-form small{margin-top:.375rem}
.bb-pay .bb-form fieldset.bb-field{margin:1rem 0 0;font-size:.875rem;font-weight:550}
.bb-pay .bb-field legend{font-size:.875rem;font-weight:550}
.bb-pay .bb-group>.bb-dial{position:relative;border-left:0;border-right:1px solid var(--bb-edge);color:var(--bb-ink);font-size:1rem;white-space:nowrap}
.bb-pay .bb-dial::after{content:'';width:.4rem;height:.4rem;margin:0 0 .2rem .5rem;border:solid var(--bb-muted);border-width:0 1.5px 1.5px 0;rotate:45deg}
.bb-pay .bb-dial select{position:absolute;inset:0;width:100%;min-height:0;opacity:0;cursor:pointer;font:inherit}
.bb-pay .bb-group input[type=tel]{font-size:1.0625rem;font-weight:500;letter-spacing:.02em}
.bb-pay .bb-submit{width:100%;margin-top:1.25rem;padding:.8125rem;border:0;border-radius:.625rem;background:var(--bb-accent);color:var(--bb-on-accent);font:inherit;font-weight:650;cursor:pointer}
.bb-pay .bb-link{padding:0;border:0;background:none;color:inherit;font:inherit;font-size:.875rem;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.bb-pay .bb-state{display:flex;flex-direction:column;justify-content:center;align-items:center;height:100%;min-height:18rem;text-align:center}
.bb-pay .bb-seal{position:relative;display:grid;place-items:center;width:4.5rem;height:4.5rem;border-radius:50%;background:var(--bb-tint);color:var(--bb-accent)}
.bb-pay .bb-seal svg{width:2rem;height:2rem}
.bb-pay [data-state=processing] .bb-seal::after{content:'';position:absolute;inset:0;border:2px solid transparent;border-top-color:var(--bb-accent);border-radius:50%;animation:bb-turn 1.1s linear infinite}
.bb-pay [data-state=paid] .bb-seal{background:var(--bb-accent);color:var(--bb-on-accent)}
.bb-pay [data-state=cancelled] .bb-seal,.bb-pay [data-state=expired] .bb-seal{color:var(--bb-muted)}
.bb-pay .bb-state h2{margin:1.25rem 0 .375rem;font-size:1.25rem;font-weight:650;text-wrap:balance}
.bb-pay .bb-state p{margin:0;color:var(--bb-muted);text-wrap:balance}
.bb-pay .bb-steps{width:min(100%,15rem);margin:1.75rem 0;padding:0;list-style:none;text-align:left}
.bb-pay .bb-steps li{position:relative;display:flex;gap:.75rem;align-items:center;margin:0;padding:.5rem 0;font-size:.9375rem;font-weight:550}
.bb-pay .bb-steps li+li::before{content:'';position:absolute;left:calc(.6875rem - 1px);bottom:calc(50% + .6875rem);width:2px;height:calc(100% - 1.375rem);background:var(--bb-line)}
.bb-pay .bb-steps li>span{display:grid;flex:none;place-items:center;width:1.375rem;height:1.375rem;border:2px solid var(--bb-line);border-radius:50%}
.bb-pay .bb-steps [data-progress=done]>span{border-color:var(--bb-accent);background:var(--bb-accent);color:var(--bb-on-accent)}
.bb-pay .bb-steps svg{width:.875rem;height:.875rem;stroke-width:3}
.bb-pay .bb-steps [data-progress=current]>span{border-color:var(--bb-accent);background:radial-gradient(circle,var(--bb-accent) 0 .25rem,transparent .3rem)}
.bb-pay .bb-steps [data-progress=next]{color:var(--bb-muted);font-weight:400}
.bb-pay .bb-state small{max-width:22rem;text-wrap:balance}
@keyframes bb-turn{to{rotate:360deg}}
@media (prefers-reduced-motion:reduce){.bb-pay .bb-seal::after{animation:none!important}}
.bb-pay button:disabled{opacity:.55;cursor:wait}
.bb-pay :focus-visible{outline:2px solid var(--bb-accent);outline-offset:2px}
.bb-pay .bb-note{display:flex;gap:.375rem;align-items:center;margin-top:.25rem}
.bb-pay .bb-note .bb-icon{width:.875rem;height:.875rem}
.bb-pay .bb-doc{flex-wrap:nowrap}
.bb-pay .bb-doc>span:not(.bb-tools){min-width:0;overflow-wrap:anywhere}
.bb-pay .bb-doc>.bb-tools{display:flex;flex:none;min-width:0;gap:.375rem}
.bb-pay .bb-ref{display:block;font-size:.875rem}
.bb-pay .bb-tool{display:grid;place-items:center;width:2.75rem;height:2.75rem;padding:0;border:1px solid var(--bb-line);border-radius:.625rem;background:var(--bb-ground);color:inherit;cursor:pointer;transition:border-color .15s ease-out,background-color .15s ease-out}
.bb-pay .bb-tool:hover{border-color:var(--bb-edge);background:var(--bb-tint)}
.bb-pay .bb-submit{display:flex;justify-content:center;gap:.5rem;align-items:center}
.bb-pay .bb-back{display:flex;justify-content:center;gap:.5rem;align-items:center;min-height:2.75rem;margin-top:.75rem;border-radius:.625rem;color:var(--bb-muted);font-size:.9375rem;font-weight:550;text-decoration:none;transition:color .15s ease-out,background-color .15s ease-out}
.bb-pay .bb-back:hover{color:var(--bb-ink);background:var(--bb-tint)}
.bb-pay .bb-form .bb-amount{margin-top:1rem;font-size:.875rem;font-weight:550}
.bb-pay .bb-amount strong{display:block;margin-top:.375rem;padding:.6875rem .75rem;border-radius:.625rem;background:var(--bb-tint);font-size:1.25rem;font-weight:650}
.bb-pay .bb-error{margin-bottom:1rem;color:var(--bb-error)}
/* Téléphone : deux moyens par ligne, logo au-dessus, pour que le formulaire reste proche. */
@container (max-width:30rem){
.bb-pay .bb-summary,.bb-pay .bb-pane{padding:1.25rem 1rem}
.bb-pay .bb-merchant{margin-bottom:1rem}
.bb-pay .bb-due{font-size:2.125rem}
.bb-pay ul{margin-top:1rem}
.bb-pay .bb-row{gap:.625rem;padding:.625rem .75rem}
.bb-pay .bb-row>span{min-width:0}
.bb-pay .bb-choices{grid-template-columns:repeat(2,minmax(0,1fr))}
.bb-pay .bb-choice{flex-direction:column;justify-content:flex-start;gap:.375rem;padding:.625rem .375rem;font-size:.8125rem;text-align:center}
.bb-pay .bb-name small{justify-content:center}
}
`
