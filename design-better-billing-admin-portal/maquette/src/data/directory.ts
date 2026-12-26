import type {Row} from './model'

// Champs exigés par forme (spec § 4). Sans genre connu, les règles de l'organisation s'appliquent.
export const requiredDetails:Record<string,string[]>={Organisation:['Identifiant fiscal','Adresse'],Personne:['Adresse']}

const compact=(x:Row)=>Object.fromEntries(Object.entries(x).filter(([,v])=>v!==undefined&&v!==''&&v!==null))

export function formatAddress(a?:any):string{
 if(!a)return ''
 if(typeof a==='string')return a
 return [a['Ligne 1'],a['Ligne 2'],a['Code postal'],a.Ville,a.Pays].filter(Boolean).join(', ')
}

// Forme à plat copiée sur les factures et devis : seule la coordonnée principale est retenue.
export function flatten(c:Row):Row{
 const p=c['Téléphones']?.[0]
 return compact({
  Nom:c.Client,Genre:c.Genre,
  'E-mail':c['E-mails']?.[0]?.Adresse??c['E-mail'],
  Téléphone:p?[p.Indicatif,p.Numéro].filter(Boolean).join(' '):c['Téléphone'],
  'Identifiant fiscal':c['Identifiant fiscal'],
  Adresse:formatAddress(c.Adresse)
 })
}

// Champs exigés absents. Accepte la fiche de l'annuaire comme la copie à plat.
export function missingDetails(x:Row,host:Row={}):string[]{
 const req=host.requiredDetails?.[x.Genre]??requiredDetails[x.Genre]??requiredDetails.Organisation
 return req.filter((k:string)=>!x[k])
}

// Lacunes du destinataire : copie figée sur le document, sinon fiche de l'annuaire.
export function recipientGaps(r:Row,db:Row[][],host:Row):string[]{
 const dir=db[1].find(x=>x.Client===r.Client)
 const c=r.Destinataire??(dir?flatten(dir):undefined)
 return c?missingDetails(c,host):[]
}

// Libellé du sélecteur de client : type, identifiant et lacunes exigées.
export function describeClient(name:string,db:Row[][],host:Row):string{
 const x=db[1].find(y=>y.Client===name)
 if(!x)return ''
 const miss=missingDetails(x,host)
 return [x.Libellé||x.Genre,x.Identifiant,miss.length?'Incomplet : '+miss.join(', '):''].filter(Boolean).join(' · ')
}

// Fiches fictives : e-mails et téléphones multiples avec libellés, adresse structurée.
// Trois fiches restent volontairement incomplètes pour montrer les refus.
export function normalizeDirectory(db:Row[][]){
 db[1].forEach((r,j)=>{
  if(!Array.isArray(r['E-mails']))r['E-mails']=r['E-mail']?[{Adresse:String(r['E-mail'])}]:[]
  if(!Array.isArray(r['Téléphones'])){
   const p=String(r['Téléphone']||'')
   r['Téléphones']=p?[{Indicatif:p.split(' ')[0],Numéro:p.split(' ').slice(1).join(' '),Libellé:'Mobile'}]:[]
  }
  if(j%2===0){
   r['E-mails'].push({Adresse:'compta'+j+'@example.org',Libellé:'Comptabilité'})
   r['Téléphones'].push({Indicatif:'+237',Numéro:'699 00 00 '+String(j).padStart(2,'0'),Libellé:'Bureau'})
  }
  r['E-mail']=r['E-mails'][0]?.Adresse
  const p=r['Téléphones'][0]
  r['Téléphone']=p?[p.Indicatif,p.Numéro].join(' '):undefined
  if(typeof r.Adresse==='string'&&r.Adresse)r.Adresse={'Ligne 1':'Quartier '+(j+1),Ville:r.Adresse,Pays:'Cameroun'}
  if(j===1)delete r.Adresse
  if(j===6)delete r.Adresse
  if(j===10)delete r['Identifiant fiscal']
 })
 db[2].forEach(x=>{const c=db[1].find(y=>y.Client===x.Client);if(c)x.Destinataire=flatten(c)})
}
