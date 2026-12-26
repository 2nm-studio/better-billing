import type {Row} from './model'
export function history(db:Row[][],day:(n?:number)=>string){
const [,people,invoices,quotes,notes,receipts,payments]=db
const client=(n:number)=>people[n].Client
people[0].Bénéficiaires=[client(2),client(6)]
people[1].Bénéficiaires=[client(9)]
const paid=invoices[11]
Object.assign(paid,{Avoirs:15000,'Trop-perçu':15000})
Object.assign(receipts[0],{Paiement:'PAY-390',Disponible:15000,Affectations:[{Facture:paid.Facture,Montant:950000}]})
payments.push({Paiement:'PAY-390',Client:paid.Client,Objet:paid.Facture,Montant:paid.Total,Devise:'XAF',Moyen:'Virement',Référence:'VIR-83910',Date:day(-5),État:'Réussi'})
const line=(Description:string,Total:number)=>({Description,Quantité:1,'Prix unitaire':Total,Total})
notes[0].Lignes=[line(notes[0].Motif,notes[0].Total)]
for(let j=0;j<14;j++){
 const idx=[0,3,4,7,1,8,9,5,2,11,6,0,4,7][j]
 const {Client,Devise,Total,Émetteur,Destinataire}=invoices[idx]
 const Facture='FAC-2026-'+(1029-j),Paiement='PAY-'+(389-j),Date=day(-1-j*2)
 const description=['Licence annuelle','Formation sur site','Maintenance','Abonnement mensuel'][j%4]
 const credit=j%3!==1,adjust=j<10?Math.round(Total*(j%2?.05:.1)):0
 const Avoirs=credit?adjust:0,Débits=credit?0:adjust,Montant=Total-Avoirs+Débits
 const Lignes=[line(description,Total)]
 invoices.push({Facture,Client,Total,Devise,Échéance:day(-j*2),État:'Réglée',Émetteur,Destinataire,Émission:day(-9-j*2),Brut:Total,Net:Total,Taxes:0,Remises:0,Payé:Montant,Avoirs,Débits,'Reste dû':0,'Trop-perçu':0,Lignes})
 if(adjust){
 const Motif=credit?(j%2?'Remise commerciale':'Réduction de périmètre'):'Prestation complémentaire'
 notes.push({Numéro:(credit?'AV-':'ND-')+String(30-j).padStart(3,'0'),Facture,Genre:credit?'Avoir':'Note de débit',Total:adjust,Devise,Motif,Date:day(-3-j*2),Lignes:[line(Motif,adjust)]})}
 const Moyen=['Virement','Mobile Money','Virement','Espèces'][j%4]
 payments.push({Client,Montant,Devise,Moyen,Référence:['VIR','MOM','VIR','ESP'][j%4]+'-'+(83900-j),Date,État:'Réussi',Objet:Facture,Paiement})
 receipts.push({Reçu:'REC-'+(110-j),Client,Genre:'Paiement',Montant,Disponible:0,Devise,Date,Paiement,Affectations:[{Facture,Montant}]})
 const État=['Converti','Ouvert','Converti','Annulé','Brouillon','Converti','Abandonné'][j%7]
 quotes.push({Devis:'DEV-2026-'+(120-j),Client,Total,Devise,Validité:day(15-j),État,Lignes,...(État==='Converti'?{Facture}:{})})
}
}
