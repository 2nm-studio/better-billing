import {AlertCircle} from 'lucide-react'
import {Row,t,host} from '../data/model'
import {formatAddress,missingDetails} from '../data/directory'
import './client-file.css'

// Fiche d'une personne ou d'une organisation (spec § 4). Les champs absents ne sont pas affichés ;
// les champs exigés manquants sont signalés.
export function ClientFile({r}:{r:Row}){
 const miss=missingDetails(r,host)
 const emails:Row[]=r['E-mails']??[]
 const phones:Row[]=r['Téléphones']??[]
 return <section className="box detail client-file" data-od-id="client-file">
  {miss.length>0&&<p className="notice" role="status"><AlertCircle aria-hidden="true"/><span>{t('Champs exigés manquants')} : {miss.join(', ')}. {t('L’émission d’une facture sera refusée tant qu’ils ne sont pas renseignés.')}</span></p>}
  <dl>
   <div><dt>{t('Nom complet')}</dt><dd>{r.Client}</dd></div>
   <div><dt>{t('Type')}</dt><dd>{t(r.Genre||'—')}</dd></div>
   {r['Identifiant fiscal']&&<div><dt>{t('Identifiant fiscal')}</dt><dd>{r['Identifiant fiscal']}</dd></div>}
   {emails.length>0&&<div className="wide"><dt>{t('E-mails')}</dt><dd><ul className="contact-list">{emails.map((e,n)=><li key={n}>{e.Adresse}{e.Libellé&&<em>{t(e.Libellé)}</em>}{n===0&&<em>{t('Principal')}</em>}</li>)}</ul></dd></div>}
   {phones.length>0&&<div className="wide"><dt>{t('Téléphones')}</dt><dd><ul className="contact-list">{phones.map((p,n)=><li key={n}>{[p.Indicatif,p.Numéro].filter(Boolean).join(' ')}{p.Libellé&&<em>{t(p.Libellé)}</em>}{n===0&&<em>{t('Principal')}</em>}</li>)}</ul></dd></div>}
   {r.Adresse&&<div className="wide"><dt>{t('Adresse')}</dt><dd>{formatAddress(r.Adresse)}</dd></div>}
  </dl>
 </section>
}
