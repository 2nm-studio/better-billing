import type {Row} from './model'

// Second workflow « Relances de fin d’essai » (identifiant trial-reminders, version 1).
// Called after the distributor so it can reuse its subscriptions and plan versions.
export function trialWorkflow(db:Row[][],day:(n?:number)=>string,date:(v:string)=>string){
 const [,clients,,,,,,,,,,,subs,,,,workflows,runs]=db
 const planOf=(s:Row)=>String(s.Version).replace(/ · 1$/,'')
 const template={Objet:'Votre essai de {plan} se termine bientôt',Texte:'L’essai de {plan} se termine le {date}. Réglez la première période pour le garder.','Sans paiement':'Souscrivez pour le garder.'}

 workflows.push({Workflow:'Relances de fin d’essai',Identifiant:'trial-reminders',Version:1,Départ:'Un essai commence',Référence:'Dernier jour de l’essai',Arrêt:'Suite payée, changement de plan ou résiliation',Heure:'09:00 UTC',
  Étapes:[{Titre:'7 jours avant',Jours:-7},{Titre:'3 jours avant',Jours:-3},{Titre:'Le jour même',Jours:0}],Message:template})

 // La dernière phrase change si aucune période suivante n'est prévue.
 const planned=(s:Row)=>s.Périodes.some((p:Row)=>p.Genre==='Première')
 const mail=(s:Row,end:string)=>({Objet:template.Objet.replace('{plan}',planOf(s)),Texte:`L’essai de ${planOf(s)} se termine le ${date(end)}. ${planned(s)?'Réglez la première période pour le garder.':template['Sans paiement']}`})
 const sub=(Abonnement:string,Client:string,Version:string,État:string,Périodes:Row[],extra:Row={}):Row=>({Abonnement,Client,Version,Quantité:2,'Payé jusqu’au':Périodes.at(-1).Fin,État,Devise:'XAF',Périodes,...extra})
 const essai=(Début:string,Fin:string):Row=>({Genre:'Essai',Début,Fin,Quantité:2,Montant:0,Devise:'XAF',État:'Payée'})
 const première=(Début:string,Fin:string,État:string):Row=>({Genre:'Première',Début,Fin,Quantité:2,Montant:30000,Devise:'XAF',État})
 const s=(Abonnement:string)=>{const x=subs.find((r:Row)=>r.Abonnement===Abonnement);if(!x)throw new Error('trialWorkflow: '+Abonnement+' introuvable');return x}
 const crmVersion=s('OD-111').Version

 // Trois abonnements d'essai supplémentaires (les clients servent plusieurs abonnements).
 subs.push(sub('OD-122',clients[0].Client,crmVersion,'Essai',[essai(day(-10),day(4)),première(day(4),day(34),'Due')],{'Fin de l’essai':day(4)}))
 subs.push(sub('OD-123',clients[1].Client,crmVersion,'Actif',[essai(day(-20),day(-6)),première(day(-6),day(24),'Payée')]))
 subs.push(sub('OD-124',clients[2].Client,crmVersion,'Expiré',[essai(day(-16),day(-2))],{'Fin de l’essai':day(-2)}))

 const step=(Étape:string,Échéance:string,État:string,Essais:number,extra:Row={}):Row=>({Étape,Échéance,État,Essais,...extra})
 const run=(Clé:string,Référence:string,État:string,Création:string,Étapes:Row[],extra:Row={}):Row=>({Workflow:'Relances de fin d’essai',Clé,Version:1,Référence,État,Création,Étapes,...extra})
 const sent=(id:string,end:string)=>mail(s(id),end)

 runs.push(
  // En cours : premier rappel envoyé, deux étapes prévues.
  run('OD-114',day(5),'En cours',day(-9),[
   step('7 jours avant',day(-2),'Faite',1,{Date:day(-2),'E-mail':sent('OD-114',day(5))}),
   step('3 jours avant',day(2),'Prévue',0,{'E-mail':sent('OD-114',day(5))}),
   step('Le jour même',day(5),'Prévue',0,{'E-mail':sent('OD-114',day(5))})]),
  // En cours avec une étape échouée.
  run('OD-122',day(4),'En cours',day(-10),[
   step('7 jours avant',day(-3),'Échouée',2,{Erreur:'Envoi impossible : serveur de messagerie indisponible','E-mail':sent('OD-122',day(4))}),
   step('3 jours avant',day(1),'Prévue',0,{'E-mail':sent('OD-122',day(4))}),
   step('Le jour même',day(4),'Prévue',0,{'E-mail':sent('OD-122',day(4))})]),
  // Arrêté après paiement : la dernière étape est sautée.
  run('OD-123',day(-6),'Arrêté',day(-20),[
   step('7 jours avant',day(-13),'Faite',1,{Date:day(-13),'E-mail':sent('OD-123',day(-6))}),
   step('3 jours avant',day(-9),'Faite',1,{Date:day(-9),'E-mail':sent('OD-123',day(-6))}),
   step('Le jour même',day(-6),'Sautée',0,{Motif:'Première période payée'})],{Motif:'Arrêté : première période payée'}),
  // Terminé : toutes les étapes envoyées, sans période suivante (variante « Souscrivez »).
  run('OD-124',day(-2),'Terminé',day(-16),[
   step('7 jours avant',day(-9),'Faite',1,{Date:day(-9),'E-mail':sent('OD-124',day(-2))}),
   step('3 jours avant',day(-5),'Faite',1,{Date:day(-5),'E-mail':sent('OD-124',day(-2))}),
   step('Le jour même',day(-2),'Faite',1,{Date:day(-2),'E-mail':sent('OD-124',day(-2))})]),
 )
}
