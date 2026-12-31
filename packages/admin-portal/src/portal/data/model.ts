import contracts from './contracts.json'
export type Row=Record<string,any>
export const actions=contracts as unknown as Record<string,[string,string[],string]>
const params=new URLSearchParams(window.location?.search)
export const host:Row={theme:params.get('theme'),layout:params.get('disposition'),readonly:params.has('lecture'),...(window as any).billing}
document.documentElement.lang=host.messages?.[host.language]?host.language:'fr'
export const layouts={Volet:{languages:['fr'],fallbackLocale:'fr'},Bandeau:{languages:['fr'],fallbackLocale:'fr'}}
export const locale=host.messages?.[host.language]?host.language:'fr'
export const t=(s:string)=>host.messages?.[locale]?.[s]??s
export const money=(n:number,c:string)=>new Intl.NumberFormat(locale,{style:'currency',currency:c,currencyDisplay:'code'}).format(n)
export const date=(v:string)=>new Date(v).toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric'})
export const day=(i=0)=>{let d=new Date();d.setDate(d.getDate()+i);return d.toLocaleDateString('sv-SE')}
export const names=['Vue d’ensemble','Annuaire','Factures','Devis','Avoirs et débits','Encaissements','Paiements','Sessions Checkout','Appels reçus','Catalogue','Plans','Offres','Abonnements','Droits','Places','Consommations','Workflows','Exécutions','Journal','Remboursements','Adresses de réception','Destinations','Envois','Moyens de paiement']
export const ids='accueil clients factures devis corrections encaissements paiements liens messages catalogue plans offres abonnements droits places consommations workflows parcours journal remboursements adresses destinations envois moyens'.split(' ')
export const modules='home directory invoicing invoicing invoicing invoicing payments checkout webhooks catalog subscriptions subscriptions subscriptions entitlements entitlements entitlements workflows workflows auditor invoicing webhooks webhooks webhooks payments'.split(' ')
export const allowed=(i:number)=>!host.hidden?.includes(ids[i])&&!host.absent?.includes(modules[i])
export const can=(a:string)=>!host.readonly&&!host.absent?.includes(actions[a]?.[2].split('.')[0])&&!host.denied?.includes(actions[a]?.[2])
export const create=['','','createDraft','createQuoteDraft','','recordAdvance','record declare','createSession','','createProduct','createPlan','createOffer','subscribe','grant setBeneficiary setBeneficiaries removeBeneficiary removeBeneficiaries','','reserve consume recordUsage','','start','','','','createDestination','']
actions.recordUsage=['Noter une consommation faite',['customer','beneficiary?','product','feature','amount'],'entitlements.record']
// Sources remboursables d'un client : factures avec trop-perçu, encaissements avec solde disponible.
export const sourcesOf=(client:string)=>[...db[2].filter(x=>x.Client===client&&x['Trop-perçu']>0).map(x=>x.Facture),...db[5].filter(x=>x.Client===client&&x.Disponible>0).map(x=>x.Reçu)]
export const unsettled=()=>db[6].filter(x=>x.État==='Réussi'&&x.Encaissé!=='Oui')
export function options(i:number,r:Row){
let s=r.État,d=s==='Brouillon',o=s==='Ouverte',a=s==='Actif'
return (['',sourcesOf(r.Client).length?'recordRefund':'',d?'updateDraft issue discardDraft':(o||s==='Réglée'?(o&&unsettled().length?'recordPayment ':'')+'replace void issueCreditNote issueDebitNote produceDocument'+(r['Trop-perçu']>0?' recordRefund':''):''),d?'updateQuoteDraft issueQuote discardQuote':s==='Ouvert'?'convertQuote cancelQuote produceDocument':'','produceDocument','produceDocument'+(r.Disponible>0?' recordRefund':''),r.Déclaration==='Déclaré'?'confirm reject':'',!r.Annulation?(r.Expiration>=new Date().toISOString().slice(0,10)?'renewSession ':'')+'cancelSession':'','',d?'updateProduct addFeature publishProduct archiveProduct':s==='Publié'?'archiveProduct':'',a?'publishPlanVersion archivePlan':'',o?'acceptOffer withdrawOffer':'',r.Résiliation?'':('renew changePlan addSeats removeSeats cancel claimOverage'+(r.Périodes?.some((x:Row)=>x.État==='Due')?' activatePeriod':'')),'','assignSeat releaseSeat',s==='Réservée'?'confirmUsage release':'','start',s==='En cours'?'stop runStep':'','produceDocument','','',`updateDestination ${r.État==='Active'?'disableDestination':'enableDestination'} removeDestination`][i]||'').split(' ').filter(x=>x&&can(x)&&(x!=='claimOverage'||allowed(13)))}
actions.confirmUsage=['Confirmer une réservation',['amount'],'entitlements.confirm']
actions.recordRefund=['Rembourser',['source','amountMinor','refundMethod','reason','reference?'],'invoicing.recordRefund']
actions.void=['Annuler une facture',['invoiceId','releaseMoney?'],'invoicing.void']
// Les lignes viennent du serveur ; `_` porte leurs identifiants et ne se montre pas.
export const db:Row[][]=ids.map(()=>[])
export function load(rows:Record<string,Row[]>={}){
ids.forEach((key,i)=>db[i].splice(0,db[i].length,...(rows[key]||[]).map(({_,...row})=>Object.defineProperty(row,'_',{value:_}) as Row)))
}
load(host.rows)
export async function refresh(){
const response=await fetch(location.pathname,{headers:{'x-admin-data':'snapshot'}})
if(!response.ok)return
const next=await response.json()
Object.assign(host,next.host)
load(next.rows)
window.dispatchEvent(new Event('ready'))
}
export const due=(r:Row)=>r.État==='Ouverte'&&r.Échéance<day()
export const pending=(r:Row)=>r.Déclaration==='Déclaré'
export const renew=(r:Row)=>!r.Résiliation&&r.Périodes.some((p:Row)=>p.État==='Due')

