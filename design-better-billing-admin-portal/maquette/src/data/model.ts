import {distributor} from './distributor'
import {trialWorkflow} from './trial-workflow'
import {history} from './history'
import {normalizeDirectory} from './directory'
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
export const names=['Vue d’ensemble','Annuaire','Factures','Devis','Avoirs et débits','Encaissements','Paiements','Liens de paiement','Messages prestataires','Catalogue','Plans','Offres','Abonnements','Droits','Places','Consommations','Workflows','Exécutions','Journal','Remboursements']
export const ids='accueil clients factures devis corrections encaissements paiements liens messages catalogue plans offres abonnements droits places consommations workflows parcours journal remboursements'.split(' ')
export const modules='home directory invoicing invoicing invoicing invoicing payments checkout payments catalog subscriptions subscriptions subscriptions entitlements entitlements entitlements workflows workflows auditor invoicing'.split(' ')
export const allowed=(i:number)=>!host.hidden?.includes(ids[i])&&!host.absent?.includes(modules[i])
export const can=(a:string)=>!host.readonly&&!host.absent?.includes(actions[a]?.[2].split('.')[0])&&!host.denied?.includes(actions[a]?.[2])
export const create=['','','createDraft','createQuoteDraft','','recordAdvance','record declare startAttempt','createSession','','createProduct','createPlan','createOffer','subscribe','grant setBeneficiary setBeneficiaries removeBeneficiary removeBeneficiaries','','reserve consume recordUsage','','start','']
actions.recordUsage=['Noter une consommation faite',['customer','beneficiary?','product','feature','amount'],'entitlements.record']
// Sources remboursables d'un client : factures avec trop-perçu, encaissements avec solde disponible.
export const sourcesOf=(client:string)=>[...db[2].filter(x=>x.Client===client&&x['Trop-perçu']>0).map(x=>x.Facture),...db[5].filter(x=>x.Client===client&&x.Disponible>0).map(x=>x.Reçu)]
export function options(i:number,r:Row){
let s=r.État,d=s==='Brouillon',o=s==='Ouverte',a=s==='Actif'
return (['',sourcesOf(r.Client).length?'recordRefund':'',d?'updateDraft issue discardDraft':(o||s==='Réglée'?(o?'recordPayment ':'')+'replace void issueCreditNote issueDebitNote produceDocument'+(r['Trop-perçu']>0?' recordRefund':''):''),d?'updateQuoteDraft issueQuote discardQuote':s==='Ouvert'?'convertQuote cancelQuote produceDocument':'','produceDocument','produceDocument'+(r.Disponible>0?' recordRefund':''),r.Déclaration==='Déclaré'?'confirm reject':'',!r.Annulation?'cancelSession':'','',d?'updateProduct addFeature publishProduct archiveProduct':s==='Publié'?'archiveProduct':'',a?'publishPlanVersion archivePlan':'',o?'acceptOffer withdrawOffer':'',r.Résiliation?'':('renew changePlan addSeats removeSeats cancel claimOverage'+(r.Périodes?.some((x:Row)=>x.État==='Due')?' activatePeriod':'')),a?'revoke':'','assignSeat releaseSeat',s==='Réservée'?'confirmUsage release':'','start',s==='En cours'?'stop runStep':'','produceDocument'][i]||'').split(' ').filter(x=>x&&can(x)&&(x!=='claimOverage'||allowed(13)))}
actions.confirmUsage=['Confirmer une réservation',['amount'],'entitlements.confirm']
actions.recordRefund=['Rembourser',['source','amountMinor','refundMethod','reason','reference?'],'invoicing.recordRefund']
actions.void=['Annuler une facture',['invoiceId','releaseMoney?'],'invoicing.void']
const clients=['Kotto Distribution','Atelier Noma','Sophie Mballa','Kalio Services','Douala Transit','Studio Mboa','Éric Talla','Nova Conseil','Littoral Express','Camille Ekani','Maison Njo','Orion Services']
const amounts=[450000,125000,85000,1200,320000,675000,2400,540000,185000,920,275000,965000]
const party=(Client:string,i:number)=>({Client,Genre:[2,6,9].includes(i)?'Personne':'Organisation',Identifiant:'ref_'+(42+i),'E-mail':'contact'+i+'@example.org'})
const invoices=clients.map((Client,i)=>{
let Total=amounts[i],Devise=Total<5000?'EUR':'XAF',État=i===10?'Brouillon':i===11?'Réglée':'Ouverte'
return {Facture:'FAC-2026-'+(1048-i),Client,Total,Devise,Échéance:day([8,-5,7,10,-12,14,-3,6,-8,20,15,-10][i]),État,Émetteur:host.name||'Better Billing',Destinataire:party(Client,i),Brut:Total,Remises:0,Net:Total,Taxes:0,Payé:i===11?Total:0,Avoirs:0,Débits:0,'Reste dû':i<10?Total:0,'Trop-perçu':0,Lignes:[{Description:'Abonnement mensuel',Quantité:1,'Prix unitaire':Total,Total}]}})
export const db:Row[][]=[[],clients.map(party),invoices,[{Devis:'DEV-2026-008',Client:clients[0],Total:450000,Devise:'XAF',Validité:day(7),État:'Ouvert',Lignes:invoices[0].Lignes},{Devis:'DEV-2026-009',Client:clients[1],Total:125000,Devise:'XAF',Validité:day(15),État:'Brouillon',Lignes:invoices[1].Lignes}], [{Numéro:'AV-008',Facture:invoices[11].Facture,Genre:'Avoir',Total:15000,Devise:'XAF',Motif:'Remise commerciale',Date:day(-2)}],
[{Reçu:'REC-092',Client:clients[11],Genre:'Paiement',Montant:965000,Disponible:0,Devise:'XAF',Date:day(-5),Affectations:[{Facture:invoices[11].Facture,Montant:965000}]},{Reçu:'REC-091',Client:clients[4],Genre:'Avance',Montant:55000,Disponible:40000,Devise:'XAF',Date:day(-9),Affectations:[]}],
clients.slice(0,9).map((Client,i)=>{
let Moyen=['Virement','Mobile Money','Espèces'][i%3],Référence=['VIR','MOM','ESP'][i%3]+'-'+(83924-i),État=i<5?'En cours':i===5?'Échoué':'Réussi',Date=day(-Math.floor(i/2)),Prestataire=i<5?'Manuel':'Mobile Money · Production'
return {Client,Montant:amounts[i],Devise:invoices[i].Devise,Moyen,Référence,Date,État,Déclaration:i<5?'Déclaré':undefined,Objet:invoices[i].Facture,Paiement:'PAY-'+(402-i),Tentatives:[{Prestataire,Moyen,Référence,État,Date,Historique:[{Date,État:'Initié'},{Date,État:i<5?'Déclaré':État}]}]}}),
[{Lien:'L-032',Client:clients[0],Objet:invoices[0].Facture,Montant:450000,Devise:'XAF',Expiration:day(3),Création:day(-1),Partiel:'Non'}],
[0,1].map(i=>({Prestataire:'Mobile Money · '+(i?'Démonstration':'Production'),Référence:'MOM-'+(83919-i),Date:day(-1),Essais:i+1,État:'Échoué',Erreur:'Délai de réponse dépassé'})),
[],
[],
[],
[],
[],
[],
[],
[{Workflow:'Relance de facture',Version:1,Départ:'Facture émise',Arrêt:'Facture réglée',Étapes:[{Titre:'Rappel',Jours:-2},{Titre:'Relance',Jours:3}]}],
[{Workflow:'Relance de facture',Clé:invoices[1].Facture,Version:1,Référence:day(-5),État:'En cours',Création:day(-8),Étapes:[{Étape:'Rappel',Échéance:day(-7),État:'Faite',Essais:1,Date:day(-7)},{Étape:'Relance',Échéance:day(-2),État:'Échouée',Essais:2,Erreur:'Envoi impossible'}]}],
invoices.slice(0,10).map((r,i)=>({Date:day(-i),Auteur:'user_42',Action:'invoicing.issue',Objet:r.Facture,Résultat:'Fait',Origine:'Application'})),
[{Numéro:'RMB-001',Client:clients[4],Montant:15000,Devise:'XAF','Moyen de remboursement':'Mobile Money',Motif:'Avance non utilisée',Référence:'MOM-55102',Date:day(-3),Source:'REC-091','Pièce de caisse':'PC-001'}]]
history(db,day)
distributor(db,day,host)
trialWorkflow(db,day,date)
normalizeDirectory(db)
export const due=(r:Row)=>r.État==='Ouverte'&&r.Échéance<day()
export const pending=(r:Row)=>r.Déclaration==='Déclaré'
export const renew=(r:Row)=>!r.Résiliation&&r.Périodes.some((p:Row)=>p.État==='Due')

export function documentUrl(r:Row){
const format=(x:any,c:string):string=>Object.entries(x).filter(([k,v])=>k!=='Devise'&&v!=null).map(([k,v])=>typeof v==='object'?t(k)+'\n'+(Array.isArray(v)?v:[v]).map(y=>format(y,c)).join('\n'):t(k)+'  '+(typeof v==='number'&&/Total|Montant|Brut|Net|Prix|Payé|Remise|Taxes|dû|Disponible|Avoirs|Débits|perçu/.test(k)?money(v,c):t(String(v)))).join('\n')
return 'data:text/plain;charset=utf-8,'+encodeURIComponent((host.name||'Better Billing')+'\n\n'+format(r,r.Devise))
}
