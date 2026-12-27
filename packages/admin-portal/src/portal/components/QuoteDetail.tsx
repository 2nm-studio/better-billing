import {Button} from '@/components/ui/button'
import React from 'react'
import {FileText,Download} from 'lucide-react'
import {Row,t,money,documentUrl} from '../data/model'
import {val,Details} from '../screens/Views'
import './quote.css'

export default function QuoteDetail({r,produce}:{r:Row,produce?:()=>void}){
 const {Devis,Client,État,Validité,Lignes=[],Total,Devise,Document,...rest}=r
 const columns=['Description','Quantité','Prix unitaire','Total']
 const ready=Document==='Prêt'
 return <section className="box quote-sheet" data-od-id="quote-sheet">
  <div className="quote-meta">
   <div><small>{t('Client')}</small><strong>{Client}</strong></div>
   <div><small>{t('Valable jusqu’au')}</small>{val('Validité',Validité)}</div>
   <div><small>{t('État')}</small>{val('État',État)}</div>
  </div>
  {Object.keys(rest).length>0&&<div className="quote-more"><Details r={rest} c={Devise}/></div>}
  <div role="table" aria-label={t('Lignes')} className="quote-items">
   <div role="row" className="quote-row quote-labels">{columns.map(k=><div role="columnheader" key={k}>{t(k)}</div>)}</div>
   {Lignes.map((line:Row,n:number)=>{
    const extra=Object.fromEntries(Object.entries(line).filter(([k])=>!columns.includes(k)))
    return <div role="row" className="quote-row" key={n} data-od-id={'quote-line-'+n}>
     {columns.map(k=><div role="cell" key={k}><small>{t(k)}</small>{k==='Description'?line[k]:k==='Quantité'?line[k]:money(Number(line[k]),Devise)}</div>)}
     {Object.keys(extra).length>0&&<div className="quote-more"><Details r={extra} c={Devise}/></div>}
    </div>})}
  </div>
  <div className="quote-total"><span>{t('Total')}</span><b>{money(Number(Total),Devise)}</b></div>
  {(produce||Document)&&<div className="quote-doc">
   {Document&&!ready&&<span role="status">{t(Document)}</span>}
   {ready&&<a href={documentUrl(r)} download={Devis+'.txt'}><Download/>{t('Télécharger le document')}</a>}
   {produce&&<Button variant="ghost" size="portal" data-od-id="quote-produce" onClick={produce}><FileText/>{t('Produire un document')}</Button>}
  </div>}
 </section>
}
