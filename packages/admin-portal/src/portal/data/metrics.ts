import {db,day,due,pending,renew,allowed,Row} from './model'
type Metric=[string,string,number,(r:Row)=>boolean,number?]
export const definitions:Metric[]=[
 ['pending','Paiements à vérifier',6,pending],
 ['late','Factures en retard',2,due],
 ['renew','Abonnements à renouveler',12,renew],
 ['errors','Messages en échec',8,r=>r.État==='Échoué'],
 ['drafts','Devis en brouillon',3,r=>r.État==='Brouillon'],
 ['active','Workflows en cours',17,r=>r.État==='En cours'],
 ['clients','Clients avec un impayé',1,r=>db[2].some(x=>x.Client===r.Client&&due(x)),2],
 ['matched','Retards avec paiement déclaré',2,r=>due(r)&&db[6].some(x=>pending(x)&&x.Objet===r.Facture),6],
 ['soon','À échéance sous 7 jours',2,r=>r.État==='Ouverte'&&r.Échéance>=day()&&r.Échéance<=day(7)],
 ['unpaid','Retards sans déclaration',2,r=>due(r)&&!db[6].some(x=>pending(x)&&x.Objet===r.Facture),6],
 ['paid','Factures réglées',2,r=>r.État==='Réglée'],
 ['open','Devis ouverts',3,r=>r.État==='Ouvert'],
 ['converted','Devis convertis en factures',3,r=>r.État==='Converti',2],
 ['credits','Avoirs émis',4,r=>r.Genre==='Avoir'],
 ['debits','Notes de débit',4,r=>r.Genre==='Débit'],
 ['available','Encaissements avec solde',5,r=>r.Disponible>0],
 ['fail','Paiements échoués',6,r=>r.État==='Échoué'],
 ['unlinked','Paiements réussis sans reçu',6,r=>r.État==='Réussi'&&r.Encaissé!=='Oui',5],
 ['plans','Plans actifs',10,r=>r.État==='Actif'],
 ['offers','Offres ouvertes',11,r=>r.État==='Ouverte'],
 ['live','Abonnements actifs',12,r=>r.État==='Actif'],
 ['expired','Abonnements expirés',12,r=>r.État==='Expiré'],
 ['shared','Abonnements de clients avec bénéficiaires',12,r=>db[1].some(x=>x.Client===r.Client&&x.Bénéficiaires?.length),1],
 ['access','Droits actifs',13,r=>r.État==='Actif'],
 ['reserved','Consommations réservées',15,r=>r.État==='Réservée'],
 ['retry','Exécutions avec étape en échec',17,r=>r.Étapes?.some((x:Row)=>x.État==='Échouée')],
 ['trials','Essais en cours',12,r=>r.État==='Essai'],
 ['leaving','Résiliations prévues',12,r=>!!r.Résiliation&&r.État!=='Expiré']
]
// Annoncés, pas encore calculables : les bénéficiaires d'un abonnement et les unités consommées ne sont pas lus.
export const coming=['mrr','shared','ai']
export const accessible=([id,,i,,extra]:Metric)=>allowed(i)&&(!extra||allowed(extra))&&(id!=='shared'||allowed(13))
export const charts:[string,string,number][]=[
 ['mrr','Revenu récurrent mensuel',12],['cash','Encaissements cumulés',5],['balance','Sommes dues par devise',2],['quotes','Répartition des devis',3],['volume','Paiements par jour',6],['methods','Moyens de paiement',6],['aging','Ancienneté des impayés',2],['notes','Avoirs et débits',4],['invoices','État des factures',2],['seats','Occupation des places',14],['subs','État des abonnements',12],['ai','Crédits IA consommés',15],['queue','File de vérification',6]]
