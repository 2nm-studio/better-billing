import type {Row} from './model'
import {trialRows} from './rights'

// Scénario fictif inspiré d'Odoo : données de maquette, pas des tarifs ni des fonctionnalités réelles.
type Kind='Activation'|'Capacité'|'Consommable'|'Valeur'
type Feat=[key:string,name:string,kind:Kind,unit?:string]

// Sous-produits Odoo, chacun vendu seul (un plan par produit) et composable en packs.
const suite:[key:string,name:string,feats:Feat[]][]=[
 ['crm','CRM',[['pipeline','Pipeline commercial','Activation'],['contacts','Contacts','Capacité','contacts'],['scoring','Scoring de prospects','Consommable','scores']]],
 ['ventes','Ventes',[['devis','Devis et commandes','Activation'],['remises','Remises par ligne','Activation'],['signatures','Signatures électroniques','Consommable','signatures']]],
 ['compta','Comptabilité',[['factures','Factures clients et fournisseurs','Activation'],['banque','Rapprochement bancaire','Activation'],['cloture','Clôture fiscale','Valeur']]],
 ['achats','Achats',[['bons','Bons de commande','Activation'],['fournisseurs','Fournisseurs','Capacité','fournisseurs'],['approbations','Approbation des achats','Activation']]],
 ['stock','Inventaire',[['entrepots','Entrepôts','Capacité','entrepôts'],['codes','Codes-barres','Activation'],['references','Références produits','Capacité','références']]],
 ['fab','Fabrication',[['nomenclatures','Nomenclatures','Activation'],['ordres','Ordres de fabrication','Consommable','ordres'],['postes','Postes de travail','Capacité','postes']]],
 ['recrut','Recrutement',[['candidatures','Candidatures','Consommable','candidatures'],['entretiens','Planification des entretiens','Activation'],['portail','Portail carrières','Activation']]],
 ['frais','Notes de frais',[['notes','Notes de frais','Consommable','notes'],['justificatifs','Stockage des justificatifs','Capacité','Go'],['ocr','Lecture automatique des reçus','Activation']]],
 ['plm','PLM',[['versions','Gestion des versions','Activation'],['documents','Documents techniques','Consommable','documents'],['validations','Workflows de validation','Activation']]],
 ['projet','Gestion de projet',[['projets','Projets actifs','Capacité','projets'],['taches','Tâches et jalons','Activation'],['gantt','Vue Gantt','Activation']]],
 ['feuilles','Feuilles de temps',[['saisies','Saisie des temps','Activation'],['validation','Validation des feuilles','Activation'],['heures','Heures facturables','Consommable','heures']]],
 ['rdv','Rendez-vous',[['agenda','Prise de rendez-vous','Activation'],['ressources','Ressources réservables','Capacité','ressources']]],
 ['planning','Planification',[['creneaux','Créneaux planifiés','Consommable','créneaux'],['equipes','Équipes','Capacité','équipes']]],
 ['assistant','Assistant IA',[['credits','Crédits IA','Consommable','crédit'],['modele','Modèle avancé','Activation']]],
 ['mktauto','Marketing automation',[['scenarios','Scénarios automatisés','Activation'],['contactsm','Contacts marketing','Capacité','contacts']]],
 ['email','Email marketing',[['envois','Envois d’e-mails','Consommable','e-mails'],['modeles','Modèles e-mail','Activation']]],
 ['sondage','Sondages',[['reponses','Réponses','Consommable','réponses'],['anonymat','Sondages anonymes','Activation']]],
 ['events','Événements',[['inscriptions','Inscriptions','Consommable','inscriptions'],['billetterie','Billetterie en ligne','Activation']]],
 ['social','Réseaux sociaux',[['comptes','Comptes connectés','Capacité','comptes'],['publications','Publications programmées','Consommable','publications']]],
]

export function distributor(db:Row[][],day:(n?:number)=>string,host:Row){
const [,people,invoices,quotes,notes,receipts,payments,,,catalog,plans,offers,subs,rights,seats,usage, , ,log]=db
people.forEach((r,j)=>Object.assign(r,{Nom:r.Client,Type:j===9?'patient':r.Genre==='Personne'?'user':'organization',Libellé:j===9?'Patient':r.Genre,Adresse:['Douala','Yaoundé','Bafoussam'][j%3],Téléphone:'+237 600 000 '+String(j).padStart(3,'0'),'Identifiant fiscal':'DEMO-'+(300+j)}))
people.push({Client:host.name||'Better Billing',Nom:host.name||'Better Billing',Genre:'Organisation',Type:'organization',Libellé:'Organisation',Identifiant:'issuer_1',Adresse:'Douala','E-mail':'facturation@example.org','Identifiant fiscal':'DEMO-900'})
for(const [n,v] of (host.directory||[]).entries()){
 const x=typeof v==='string'?{name:v}:v,Nom=x.Nom||x.name||[x.firstName,x.lastName].filter(Boolean).join(' ')||x.Client||x.id
 if(!Nom)continue
 const Genre=x.Genre||(['organization','organisation'].includes(x.kind)?'Organisation':'Personne')
 const row={Client:Nom,Nom,Genre,Libellé:x.label||x.Libellé||Genre,Type:x.type||x.Type||x.kind,Identifiant:x.id||x.Identifiant||'ext_'+n,'E-mail':x.email,Téléphone:x.phone,Adresse:x.address,'Identifiant fiscal':x.taxId,...x}
 const existing=people.find(p=>p.Client===Nom)
 if(existing)Object.assign(existing,row);else people.push(row)
}

// Catalogue : un produit par sous-produit, avec ses fonctionnalités typées (aucune quantité ici).
const product=(key:string)=>suite.find(p=>p[0]===key)!
for(const [key,name,feats] of suite)catalog.push({Nom:name,Clé:key,Genre:'Service',État:'Publié',Fonctionnalités:feats.map(([Clé,Nom,Type,Unité])=>({Clé,Nom,Type,...(Unité?{Unité}:{})}))})

// Valeur d'une ligne de plan : capacité et consommable selon le scénario, activation oui, valeur texte.
const valueFor=(f:Feat,cap:number,cons:number)=>f[2]==='Activation'?true:f[2]==='Capacité'?cap:f[2]==='Consommable'?cons:'Standard'
const rowsFor=(keys:string[],cap:number,cons:number):Row[]=>keys.flatMap(key=>[{Clé:key},...product(key)[2].map(f=>({Clé:key,Fonctionnalité:f[0],Valeur:valueFor(f,cap,cons),...(f[2]==='Consommable'?{'Remise à zéro':'Mois'}:{})}))])

// Plans : un plan par produit (vente indépendante), des packs composés, et un plan gratuit. La quantité se définit sur le plan.
const planName=(p:Row)=>`${p.Nom} · ${p.Version}`
const makePlan=(Nom:string,Prix:number,keys:string[],o:{cap:number,cons:number,parPlace:boolean,repli?:string,essai?:Row})=>({Nom,Version:1,Prix,Devise:'XAF',Rythme:'1 mois',État:'Actif',Visibilité:'Public','Par place':o.parPlace?'Oui':'Non',Attribution:'Manuelle',Réattribution:'Fin de période',Produits:rowsFor(keys,o.cap,o.cons),...(o.repli?{'Plan de repli':o.repli}:{}),...(o.essai?{Essai:o.essai}:{})})
const free=makePlan('CRM · Gratuit',0,['crm'],{cap:1,cons:50,parPlace:false})
const crmEssai={Durée:{Nombre:14,Unité:'Jour'},Fin:'Passe au payant',Différences:[{Clé:'crm',Fonctionnalité:'scoring',Mode:'autre valeur',Valeur:100}]}
const serviceEssai={Durée:{Nombre:14,Unité:'Jour'},Fin:'Termine l’abonnement',Différences:[{Clé:'assistant',Fonctionnalité:'credits',Mode:'autre valeur',Valeur:500},{Clé:'projet',Fonctionnalité:'gantt',Mode:'retirée'}]}
const standalone=suite.map(([key,name],i)=>makePlan(`${name} · Standard`,12000+i*2500,[key],{cap:5,cons:500,parPlace:true,repli:key==='crm'?planName(free):undefined,essai:key==='crm'?crmEssai:undefined}))
const packs=[
 makePlan('Pack Service',45000,['projet','feuilles','rdv','planning','assistant'],{cap:10,cons:2000,parPlace:true,essai:serviceEssai}),
 makePlan('Pack Marketing',60000,['mktauto','email','sondage','events','social'],{cap:10,cons:2000,parPlace:true}),
 makePlan('Pack Opérations',75000,['achats','stock','fab','plm','compta'],{cap:10,cons:2000,parPlace:true}),
 makePlan('Pack Ressources humaines',40000,['recrut','frais','feuilles'],{cap:10,cons:1000,parPlace:true}),
]
const byName:Record<string,Row>={}
for(const p of [free,...standalone,...packs]){plans.push(p);byName[p.Nom]=p}
const std=(key:string)=>standalone[suite.findIndex(p=>p[0]===key)]

offers.push({Client:people[8].Client,Plan:planName(std('recrut')),Validité:day(14),Création:day(-2),État:'Ouverte',Devise:'XAF',Prix:std('recrut').Prix,Produits:std('recrut').Produits})
offers.push({Client:people[9].Client,Plan:planName(free),Validité:day(15),Création:day(-1),État:'Ouverte',Devise:'XAF',Prix:0,Produits:free.Produits})

// Souscriptions par personne : produit seul ou pack, essai, expiré, résiliation avec suite.
type Spec={j:number,plan:Row,q:number,État:string,Résiliation?:boolean,Suite?:string}
const specs:Spec[]=[
 {j:0,plan:packs[0],q:6,État:'Actif'},
 {j:1,plan:std('crm'),q:3,État:'Actif'},
 {j:2,plan:packs[1],q:4,État:'Actif'},
 {j:3,plan:std('compta'),q:5,État:'Actif'},
 {j:4,plan:packs[0],q:4,État:'Essai'},
 {j:5,plan:free,q:1,État:'Actif'},
 {j:6,plan:packs[2],q:8,État:'Expiré',Résiliation:true,Suite:'Tout arrêter'},
 {j:7,plan:std('crm'),q:2,État:'Actif',Résiliation:true,Suite:'Plan gratuit : '+planName(free)},
 {j:8,plan:std('recrut'),q:2,État:'Actif'},
 {j:9,plan:packs[3],q:5,État:'Actif'},
 {j:10,plan:std('fab'),q:3,État:'Actif'},
 {j:11,plan:std('achats'),q:2,État:'Actif'},
]
const holdersOf=(j:number):string[]=>people[j].Bénéficiaires||[]
for(const {j,plan,q,État,Résiliation,Suite} of specs){
 const {Client}=people[j],Devise='XAF',Version=planName(plan),trial=État==='Essai'
 const Début=trial?day(-9):État==='Expiré'?day(-40):day(-33-j*2)
 const Fin=trial?day(5):État==='Expiré'?day(-10):day(27-j*2)
 const Montant=trial?0:plan.Prix*q
 const Abonnement='OD-'+(110+j)
 const sub:Row={Abonnement,Client,Version,Quantité:q,'Payé jusqu’au':Fin,État,Devise,
  Périodes:[{Genre:trial?'Essai':'Première',Début,Fin,Quantité:q,Montant,Devise,État:'Payée'}]}
 if(trial)sub['Fin de l’essai']=Fin
 if(Résiliation){sub.Résiliation=day(-2);sub.Suite=Suite}
 subs.push(sub)
 offers.push({Client,Plan:Version,Validité:day(15-j),Création:day(-(j+2)*3),État:'Acceptée',Prix:Montant,Devise,Produits:plan.Produits,Abonnements:[Abonnement]})
 const eff=trial?trialRows(plan.Produits,plan.Essai):plan.Produits
 for(const x of eff)rights.push({Client,Produit:x.Clé,Fonctionnalité:x.Fonctionnalité,Valeur:x.Valeur,État:État==='Expiré'?'Expiré':'Actif',Source:Abonnement,Début,Fin})
 if(État==='Actif'&&plan['Par place']==='Oui'){
  const holders=holdersOf(j)
  seats.push({Client,Produits:plan.Nom,Capacité:q,Utilisées:holders.length,Attribution:'Manuelle',Réattribution:'Fin de période',Titulaires:holders.map((Bénéficiaire,n)=>({Bénéficiaire,Place:n+1,Date:Début}))})
 }
 if(État==='Actif'&&plan.Produits.some((x:Row)=>x.Clé==='assistant'&&x.Fonctionnalité==='credits'))
  for(let d=0;d<6;d+=2)usage.push({Client,Produit:'assistant',Fonctionnalité:'credits',Quantité:120+d*30,État:'Utilisée',Date:day(-d-2),Bénéficiaire:Client})
 if(Montant>0){
  const Facture='FAC-OD-'+(120-j),Paiement='PAY-OD-'+(120-j)
  const Lignes=[{Description:plan.Nom,Quantité:q,'Prix unitaire':plan.Prix,Total:Montant}]
  invoices.push({Facture,Client,Total:Montant,Devise,État:'Réglée',Émission:Début,Échéance:Début,Émetteur:host.name||'Better Billing',Destinataire:{Nom:Client},Lignes,Brut:Montant,Net:Montant,Taxes:0,Remises:0,Avoirs:0,Débits:0,Payé:Montant,'Reste dû':0,'Trop-perçu':0})
  payments.push({Paiement,Client,Objet:Facture,Montant,Devise,Moyen:j%2?'Virement':'Mobile Money',Référence:'OD-'+j,État:'Réussi',Date:Début})
  receipts.push({Reçu:'REC-OD-'+j,Client,Genre:'Paiement',Montant,Disponible:0,Devise,Date:Début,Paiement,Affectations:[{Facture,Montant}]})
 }
}
log.length=0
function event(Date:string,Action:string,Objet:string){if(Date&&Date<=day()&&Objet)log.push({Date,Auteur:'Système',Action,Objet,Résultat:'Fait',Origine:'Application'})}
invoices.filter(x=>x.État!=='Brouillon').forEach(x=>{x.Émission??=day(-16);event(x.Émission,'Facture émise',x.Facture)})
quotes.forEach((x,j)=>{x.Création=x.Facture?day(-12-(j-2)*2):day(-j-1);event(x.Création,'Devis créé · '+x.Client,x.Devis)})
offers.forEach((x,j)=>{x.Création??=day(-j-1);event(x.Création,'Offre créée · '+x.Client,x.Plan)})
notes.forEach(x=>event(x.Date,x.Genre+' · '+x.Facture,x.Numéro))
receipts.forEach(x=>event(x.Date,'Encaissement enregistré',x.Reçu))
payments.forEach(x=>event(x.Date,'Paiement · '+x.État,x.Paiement))
subs.forEach(x=>event(x.Périodes[0].Début,'Souscription · '+x.Client,x.Abonnement))
rights.forEach(x=>event(x.Début,'Droit accordé · '+x.Produit,x.Client))
usage.forEach(x=>event(x.Date,x.État+' · '+x.Quantité+' '+x.Fonctionnalité,x.Client))
seats.forEach(x=>x.Titulaires.forEach((p:Row)=>event(p.Date,'Place attribuée · '+x.Produits,p.Bénéficiaire)))
log.sort((a,b)=>b.Date.localeCompare(a.Date))
}
