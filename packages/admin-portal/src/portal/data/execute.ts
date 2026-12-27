import {db,ids,refresh,t,host,Row} from './model'
// La pièce à produire dépend de l'écran : facture, devis, avoir, débit, reçu ou remboursement.
const kindOf=(i:number,r:Row)=>ids[i]==='corrections'?(r.Genre==='Débit'?'debit-note':'credit-note'):({devis:'quote',encaissements:'receipt',remboursements:'refund'} as Record<string,string>)[ids[i]]||'invoice'
// Le geste part au serveur, au nom de la personne ; les lignes sont relues ensuite.
export async function execute(a:string,i:number,r:Row,v:Row,lines:Row[],key:string,products:Row[]=[]){
const response=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:a,key,lines,products,row:r?._||{},values:a==='produceDocument'?{...v,Document:kindOf(i,r)}:v})})
const done=await response.json().catch(()=>({}))
if(!response.ok)throw Error(t(done.message||'Le geste a échoué.'))
await refresh()
const target=done.screen?ids.indexOf(done.screen):i
return {url:done.url as string|undefined,target,row:db[target].find(x=>x._?.id===done.id)}
}
function discount(n:number,x:Row){return x.Taux?n*Number(x.Taux)/100:Number(x.Remise||0)}
export function totals(lines:Row[],v:Row,Devise:string){
function fail(s:string):never{throw Error(t(s))}
let Brut=0,Net=0,Taxes=0
const round=(n:number)=>{let k=10**(new Intl.NumberFormat('fr',{style:'currency',currency:Devise}).resolvedOptions().maximumFractionDigits||0);return Math.round(n*k)/k}
const tax=(codes:string,n:number)=>codes?codes.split(',').reduce((sum,key)=>{const rate=host.taxes?.[key.trim()]?.rateBp;if(rate==null)fail('Code de taxe absent du barème de l’application hôte.');return sum+round(n*rate/10000)},0):0
let Lignes=lines.map(x=>{let amount=Number(x.Quantité)*Number(x['Prix unitaire']);Brut+=amount;let Total=amount-discount(amount,x);if(Total<0)fail('La remise dépasse le montant de la ligne.');Net+=Total;return {...x,Total}})
Net-=discount(Net,v);if(Net<0)fail('La remise dépasse le montant du document.')
let base=Lignes.reduce((s,x)=>s+x.Total,0)
Lignes.forEach((x:Row)=>{const part=base?round(x.Total*Net/base):0;const due=tax(x.Taxes,part);Taxes+=due;x.Total=round(part+due)})
Taxes+=tax(v.Taxes,Net)
return {Brut:round(Brut),Remises:round(Brut-Net),Net:round(Net),Taxes:round(Taxes),Total:round(Net+Taxes),Devise,Lignes}}
