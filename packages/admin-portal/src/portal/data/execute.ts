import {actions,db,day,Row,host,t} from './model'
import {missingDetails} from './directory'
export function execute(a:string,i:number,r:Row,v:Row,lines:Row[],products:Row[]){
let target=i,row=r,now=day(),Devise=v.Devise||r?.Devise||'XAF',Client=v.Client||r?.Client,Montant=Number(v.Montant||r?.['Reste dû']||0),Quantité=Number(v.Quantité||1),url=''
function add(j:number,data:Row){target=j;row=data;db[j].unshift(data)}
function status(État:string){r.État=État}
// Libère les encaissements affectés à la facture : le solde redevient disponible pour le client.
function release(inv:Row){
let freed=0
db[5].forEach(x=>{const mine=(x.Affectations||[]).filter((a:Row)=>a.Facture===inv.Facture);if(!mine.length)return;const s=mine.reduce((n:number,a:Row)=>n+a.Montant,0);freed+=s;x.Affectations=x.Affectations.filter((a:Row)=>a.Facture!==inv.Facture);x.Disponible+=s})
Object.assign(inv,{Payé:0,'Reste dû':0,'Trop-perçu':0})
return freed}
// Applique le solde disponible du client à une nouvelle facture, dans la limite de son total.
function allocate(client:string,target:Row,max:number){
let got=0
db[5].filter(x=>x.Client===client&&x.Disponible>0).forEach(x=>{const m=Math.min(x.Disponible,max-got);if(m>0){x.Disponible-=m;x.Affectations=[...(x.Affectations||[]),{Facture:target.Facture,Montant:m}];got+=m}})
return got}
function fail(s:string):never{throw Error(t(s))}
function period(Genre:string,plan:string,q:number){
let p=db[10].find(x=>plan===x.Nom+' · '+x.Version)||db[10][0]
return {Genre,Début:now,Quantité:q,Montant:p.Prix*q,Devise:p.Devise,Crédit:0,État:'Due'}}
function subscribe(version:string){add(12,{Client,Version:version,Quantité,État:'En attente',Abonnement:'AB-'+Date.now(),Périodes:[period('Première',version,Quantité)]})}
const bill=()=>totals(lines,v,Devise)
if(host.refusal?.[actions[a][2]])fail(host.refusal[actions[a][2]])
switch(a){
case 'confirm':case 'reject':{
if(r.Déclaration!=='Déclaré')fail('Ce paiement a déjà été traité.')
let ok=a==='confirm';status(ok?'Réussi':'Échoué');r.Déclaration=ok?'Confirmé':'Rejeté';r.Décision=now
let p=r.Tentatives.at(-1);p.État=r.Déclaration;p.Historique.push({État:p.État,Date:now,...v});break}
case 'declare':case 'record':case 'startAttempt':{
let État=a==='record'?'Réussi':a==='declare'?'En cours':'Initié'
add(6,{Client,Montant,Devise,Moyen:v.Moyen||'Manuel',Référence:v.Référence,Date:now,État,Déclaration:a==='declare'?'Déclaré':undefined,Objet:v.Objet,Paiement:'PAY-'+Date.now(),Tentatives:[{Prestataire:v.Prestataire||'Manuel',...v,État,Historique:[{Date:now,État}]}]});break}
case 'createSession':{
let inv=db[2].find(x=>x.Facture===v.Objet)
if(!Montant&&!inv)fail('Indiquez une somme ou une facture.')
let Lien='L-'+Date.now();url='https://example.org/p/'+crypto.randomUUID()
add(7,{Lien,Client,Objet:v.Objet,Montant:Montant||inv?.['Reste dû'],Devise:v.Devise||inv?.Devise||Devise,Expiration:v.Jours?day(+v.Jours):undefined,Création:now,...v});break}
case 'cancelSession':r.Annulation=now;break
case 'createProduct':if(db[9].some(x=>x.Clé===v.Clé))fail('Cette clé existe déjà.');add(9,{...v,État:'Brouillon',Fonctionnalités:[]});break
case 'updateProduct':Object.assign(r,v);break
case 'addFeature':(r.Fonctionnalités??=[]).push(v);break
case 'publishProduct':status('Publié');break
case 'archiveProduct':case 'archivePlan':status('Archivé');break
case 'createPlan':case 'publishPlanVersion':{
let x={Nom:v.Nom||r.Nom,Version:(r?.Version||0)+1,Prix:+v.Prix,Devise,Visibilité:v.Visibilité||r.Visibilité,État:'Actif',...v,Produits:products}
if(r){let history=r.Versions||[];let {Versions,...old}=r;Object.assign(r,x,{Versions:[...history,old]})}else add(10,x);break}
case 'createOffer':add(11,{Client,Plan:v.Plan,Validité:v.Validité,État:'Ouverte',...v,Produits:products});break
case 'withdrawOffer':status('Retirée');break
case 'acceptOffer':status('Acceptée');subscribe(r.Plan);r.Abonnement=row.Abonnement;break
case 'subscribe':subscribe(v.Version);break
case 'renew':case 'changePlan':case 'addSeats':case 'claimOverage':{
let p=period(({renew:'Renouvellement',changePlan:'Changement',addSeats:'Places',claimOverage:'Dépassement'} as Row)[a],v.Version||r.Version,+v.Quantité||r.Quantité)
if(a==='claimOverage'){if(!r.Dépassement)fail('Aucun dépassement à facturer.');p.Montant=r.Dépassement;r.Dépassement=0}
r.Périodes.unshift({...p,...v});break}
case 'removeSeats':if(Quantité>=r.Quantité)fail('Une place au minimum doit rester attribuée.');r['Quantité à venir']=r.Quantité-Quantité;break
case 'activatePeriod':{let p=r.Périodes.find((p:Row)=>p.État==='Due');Object.assign(p,v,{État:'Payée'});status('Actif');if(p.Fin)r['Payé jusqu’au']=p.Fin;if(p.Version)r.Version=p.Version;if(p.Genre==='Places')r.Quantité+=p.Quantité;break}
case 'cancel':r.Résiliation=now;r.Suite=v.Suite||'Règle du plan';break
case 'grant':add(13,{...v,Début:now,Source:'Attribution manuelle',État:v.Fin&&v.Fin<now?'Expiré':'Actif'});break
case 'revoke':status('Expiré');r.Fin=now;break
case 'assignSeat':if(r.Utilisées>=r.Capacité||r.Titulaires.some((x:Row)=>x.Bénéficiaire===v.Bénéficiaire))fail('Toutes les places sont prises ou ce bénéficiaire a déjà une place.')
r.Titulaires.push({...v,Place:Array.from({length:r.Capacité},(_,j)=>j+1).find(n=>!r.Titulaires.some((x:Row)=>x.Place===n)),Date:now});r.Utilisées++;break
case 'releaseSeat':{let j=r.Titulaires.findIndex((x:Row)=>x.Bénéficiaire===v.Bénéficiaire);if(j<0)fail('Ce bénéficiaire n’occupe aucune place.');r.Titulaires.splice(j,1);r.Utilisées--;break}
case 'setBeneficiary':case 'setBeneficiaries':case 'removeBeneficiary':case 'removeBeneficiaries':{
let c=db[1].find(x=>x.Client===Client);if(!c)fail('Introuvable')
let b=(v.Bénéficiaire||v.Bénéficiaires).split(',').map((x:string)=>x.trim())
c.Bénéficiaires=a.startsWith('set')?Array.from(new Set([...(c.Bénéficiaires||[]),...b])):(c.Bénéficiaires||[]).filter((x:string)=>!b.includes(x));if(![11,12].includes(i)){row=c;target=1}break}
case 'reserve':case 'consume':case 'recordUsage':add(15,{...v,Date:now,État:a==='reserve'?'Réservée':'Utilisée'});break
case 'confirmUsage':r.Quantité=Quantité;status('Utilisée');break
case 'release':status('Libérée');break
case 'createDraft':case 'createQuoteDraft':case 'updateDraft':case 'updateQuoteDraft':case 'replace':{
let data={Remise:undefined,Taux:undefined,Libellé:undefined,Contexte:undefined,Échéance:undefined,Validité:undefined,...v,...bill(),CodesTaxes:v.Taxes,"Coordonnées émetteur":v['Coordonnées émetteur'],...(v['Coordonnées destinataire']?{Destinataire:{...v['Coordonnées destinataire']}}:{})}
if(v['Coordonnées destinataire'])delete data['Coordonnées destinataire']
if(a.startsWith('update'))Object.assign(r,data,i===2?{'Reste dû':data.Total}:{})
else{let freed=0
if(a==='replace'){
if(r.Avoirs||r.Débits)fail('Une facture avec avoir ou note de débit ne peut pas être remplacée.')
if(Number(r.Payé||0)>0){if(!v.releaseMoney)fail('Cette facture est payée : confirmez la libération de l’argent pour la remplacer.');freed=release(r)}
status('Remplacée')}
add(i,{[i===2?'Facture':'Devis']:(i===2?'FAC-':'DEV-')+Date.now(),Client,État:a==='replace'?'Ouverte':'Brouillon',...data,releaseMoney:undefined,...(i===2?{'Reste dû':data.Total,Payé:0}:{})})
if(freed&&i===2){const got=allocate(Client,row,data.Total);row.Payé=got;row['Reste dû']=data.Total-got;if(!row['Reste dû'])row.État='Réglée'}}
break}
case 'issue':case 'issueQuote':
if(i===2){const miss=missingDetails(r.Destinataire||{},host);if(miss.length)fail('Émission refusée : renseignez '+miss.join(', ')+' sur le destinataire.')}
status(i===2?'Ouverte':'Ouvert');r.Émission=now;if(i===2)r['Reste dû']=r.Total;break
case 'discardDraft':case 'discardQuote':status(i===2?'Abandonnée':'Abandonné');break
case 'void':case 'cancelQuote':
if(i===2){
if(r.Avoirs||r.Débits)fail('Une facture avec avoir ou note de débit ne peut pas être annulée.')
if(Number(r.Payé||0)>0){if(!v.releaseMoney)fail('Cette facture est payée : confirmez la libération de l’argent pour l’annuler.');release(r)}
}
status(i===2?'Annulée':'Annulé');break
case 'convertQuote':{let {Devis,Validité,...q}=r;status('Converti');r.Facture='FAC-'+Date.now();add(2,{Facture:r.Facture,...q,...v,État:'Ouverte','Reste dû':r.Total,Payé:0});break}
case 'issueCreditNote':case 'issueDebitNote':{let credit=a==='issueCreditNote',x=bill(),k=credit?'Avoirs':'Débits';r[k]=(r[k]||0)+x.Total;let n=r.Total-r.Payé-(r.Avoirs||0)+(r.Débits||0);r['Reste dû']=Math.max(0,n);r['Trop-perçu']=Math.max(0,-n);status(n>0?'Ouverte':'Réglée');add(4,{Numéro:(credit?'AV-':'ND-')+Date.now(),Facture:r.Facture,Genre:credit?'Avoir':'Note de débit',...x,...v,Date:now});break}
case 'recordPayment':case 'recordAdvance':{
let p=db[6].find(x=>x.Paiement===v.Paiement&&x.État==='Réussi')
if(!p)fail('Paiement réussi introuvable.')
Montant=+v.Montant||p.Montant;Devise=v.Devise||p.Devise
if(p.Devise!==Devise||r&&r.Devise!==Devise||Montant>p.Montant||db[5].some(x=>x.Paiement===v.Paiement))fail('Vérifiez la devise, le montant et les affectations de ce paiement.')
if(r){if(!r['Reste dû'])fail('Facture déjà réglée.');r.Payé+=Montant;r['Trop-perçu']=Math.max(0,Montant-r['Reste dû']);r['Reste dû']=Math.max(0,r['Reste dû']-Montant);if(!r['Reste dû'])status('Réglée')}
add(5,{Reçu:'REC-'+Date.now(),Client,Genre:r?'Paiement':'Avance',Montant,Disponible:r?r['Trop-perçu']:Montant,Devise,Date:now,Paiement:p.Paiement,Affectations:r?[{Facture:r.Facture,Montant}]:[]});break}
case 'recordRefund':{
const src=db[2].find(x=>x.Facture===v.Source)||db[5].find(x=>x.Reçu===v.Source)
if(!src)fail('Source de remboursement introuvable.')
const dispo=src['Trop-perçu']!=null?Number(src['Trop-perçu']):Number(src.Disponible||0)
if(!dispo)fail('Rien à rembourser sur cette source.')
const m=Number(v.Montant)
if(!(m>0)||m>dispo)fail('Le montant dépasse ce qui reste remboursable sur cette source.')
if(src['Trop-perçu']!=null)src['Trop-perçu']-=m;else src.Disponible-=m
add(19,{Numéro:'RMB-'+Date.now(),Client:src.Client,Montant:m,Devise:src.Devise,'Moyen de remboursement':v['Moyen de remboursement'],Motif:v.Motif,Référence:v.Référence,Date:now,Source:src.Facture||src.Reçu,'Pièce de caisse':'PC-'+Date.now()});break}
case 'produceDocument':r.Document='En préparation';setTimeout(()=>{r.Document='Prêt';window.dispatchEvent(new Event('ready'))},900);break
case 'start':add(17,{Workflow:v.Workflow||r?.Workflow,Clé:v.Clé,Version:1,Référence:v.Référence||now,État:'En cours',Création:now,Étapes:db[16][0].Étapes.map((x:Row)=>({Étape:x.Titre,Échéance:day(x.Jours+Math.round((Date.parse(v.Référence||now)-Date.parse(now))/86400000)),État:'Prévue',Essais:0}))});break
case 'stop':status('Arrêté');break
case 'runStep':{let step=r.Étapes.find((x:Row)=>['Prévue','Échouée'].includes(x.État));if(!step)fail('Aucune étape prévue.');Object.assign(step,{État:'Faite',Essais:step.Essais+1,Date:now,Erreur:undefined});if(r.Étapes.every((x:Row)=>x.État==='Faite'))status('Terminé');break}
default:fail('Introuvable')
}
if(Client&&!db[1].some(x=>x.Client===Client)){
const [genre,identifiant]=Client.split('/').map((x:string)=>x.trim())
db[1].push({Client,Genre:identifiant?genre:undefined,Identifiant:identifiant})
}
db[18].unshift({Date:now,Auteur:'user_42',Action:actions[a][2],Objet:Object.values(row)[0],Résultat:'Fait',Origine:'Application'})
return {target,row,url}}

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
