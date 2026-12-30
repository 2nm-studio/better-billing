import {Row} from './model'
const groups:[string,string][]=[
 ['createDraft updateDraft replace createQuoteDraft updateQuoteDraft','recipient currency dueOn validUntil lines discount taxes issuer context'],
 ['issueCreditNote issueDebitNote','reason lines'],
 ['record declare startAttempt createSession','payer target amountMinor currency method provider reference partial expiresInDays fields returnUrl note'],
 ['recordPayment recordAdvance','recipient paymentId amountMinor currency context'],
 ['createProduct updateProduct addFeature','name nameEn kind productKey key type unit'],
 ['createPlan publishPlanVersion','name visibility products price every durations per seats existingSubscribers'],
 ['createOffer subscribe changePlan','subscriber from planVersionId duration installments quantity validUntil name products price every durations'],
 ['grant reserve consume recordUsage setBeneficiary setBeneficiaries removeBeneficiary removeBeneficiaries','customer beneficiary beneficiaries product feature amount value endsAt key'],
 ['start','workflow input anchorOn key']
]
export function order(a:string,fields:string[]){
const keys=groups.find(([list])=>list.split(' ').includes(a))?.[1].split(' ')||[]
const rank=(x:string)=>(keys.indexOf(x.replace('?',''))+1)||100
return [...fields].sort((x,y)=>rank(x)-rank(y))}
const priority:Record<number,string[]>={
1:['Genre','E-mail','Téléphone','Adresse','Bénéficiaires'],2:['Reste dû','État','Client','Échéance','Total','Payé','Lignes','Remises','Taxes','Avoirs','Débits','Trop-perçu'],
4:['Total','Genre','Facture','Date','Motif','Lignes'],5:['Montant','Disponible','Client','Date','Genre','Affectations'],
6:['Montant','État','Client','Objet','Moyen','Date','Déclaration','Référence','Tentatives'],7:['Montant','Expiration','Client','Objet'],
8:['État','Erreur','Date','Essais'],9:['État','Genre','Fonctionnalités'],10:['Prix','Rythme','État','Visibilité','Produits'],
11:['État','Validité','Client','Plan','Prix','Rythme'],12:['État','Payé jusqu’au','Client','Version','Quantité','Résiliation','Périodes'],
13:['État','Fin','Client','Bénéficiaire','Produit','Fonctionnalité','Valeur'],14:['Utilisées','Capacité','Titulaires'],15:['Quantité','État','Produit','Fonctionnalité','Bénéficiaire','Date'],
16:['Départ','Arrêt','Étapes'],17:['État','Clé','Étapes','Création'],18:['Résultat','Objet','Auteur','Date'],19:['Montant','Moyen de remboursement','Client','Source','Date','Motif','Référence','Pièce de caisse'],
20:['Adresse'],21:['État','Adresse','Événements'],22:['État','Destination','Essais','Réponse','Erreur'],23:['Catégorie','Prestataire','Devises','Montants','Pays']
}
export const titleKey=['','Client','Facture','Devis','Numéro','Reçu','Paiement','Lien','Prestataire','Nom','Nom','Plan','Abonnement','Client','Client','Client','Workflow','Workflow','Action','Numéro','Prestataire','Adresse','Événement','Nom']
export function ordered(r:Row,i:number){
const keys=priority[i]||[]
return Object.fromEntries([...new Set([...keys,...Object.keys(r)])].filter(k=>k!==titleKey[i]&&r[k]!=null).map(k=>[k,r[k]]))}
