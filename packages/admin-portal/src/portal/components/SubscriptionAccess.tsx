import {Gauge} from 'lucide-react'
import {RowActions} from './Actions'
import {Button} from './ui/button'
import {can,db,options,t,type Row} from '../data/model'
import {featuresOf,productOf} from './Entitlements'
import './subscription-access.css'

const run=(a:string,i:number,r:Row)=>window.dispatchEvent(new CustomEvent('row-action',{detail:{a,i,r}}))
const nameOf=(product:string,feature?:string)=>{const f=feature&&featuresOf(product).find(x=>x.Clé===feature);return f?f.Nom||f.Clé:feature}
const shown=(x:Row)=>x.Utilisé===undefined?(x.Valeur===true?t('Inclus'):String(x.Valeur)):`${x.Utilisé} ${t('sur')} ${x.Valeur}`

/** Ce qu'un abonnement donne, ses places et ce qui a été pris sur lui. */
export function SubscriptionAccess({r}:{r:Row}){
 if(!r.Droits?.length)return null
 const mine=(row:Row)=>row._?.subscriptionId===r._.id
 const pools=db[14].filter(mine),uses=db[15].filter(mine)
 const products=[...new Set<string>(r.Droits.map((x:Row)=>x.Produit))]
 return <div className="sub-access" data-od-id="subscription-access">
  <section><h3>{t('Ce que l’abonnement donne')}</h3>
   {products.map(key=><div key={key} className="sub-product"><h4>{productOf(key)?.Nom||key}</h4><ul>
    {r.Droits.filter((x:Row)=>x.Produit===key&&x.Fonctionnalité).map((x:Row)=><li key={x.Fonctionnalité}><span>{nameOf(key,x.Fonctionnalité)}</span><b>{shown(x)}</b></li>)}
   </ul></div>)}
  </section>
  {pools.map(pool=><section key={pool._.id}><div className="sub-head"><h3>{t('Places')}</h3><span className="count">{pool.Utilisées} {t('sur')} {pool.Capacité}</span><RowActions items={options(14,pool)} run={a=>run(a,14,pool)}/></div>
   {pool.Titulaires.length?<ul>{pool.Titulaires.map((h:Row)=><li key={h.Place}><span>{h.Place}. {h.Bénéficiaire}</span><small>{t('depuis le')} {h.Date}</small></li>)}</ul>:<p className="inline-empty">{t('Aucune place attribuée.')}</p>}
  </section>)}
  <section><div className="sub-head"><h3>{t('Consommations')}</h3>{can('recordUsage')&&<Button variant="ghost" size="portal" className="secondary" type="button" onClick={()=>run('recordUsage',15,{Client:r.Client})}><Gauge/>{t('Saisir une consommation')}</Button>}</div>
   {uses.length?<ul>{uses.slice(0,10).map(u=><li key={u._.key+u.Fonctionnalité}><span>{u.Date} · {nameOf(u.Produit,u.Fonctionnalité)} · {u.Bénéficiaire}</span><b>{u.Quantité} <small>{t(u.État)}</small></b>{options(15,u).length>0&&<RowActions items={options(15,u)} run={a=>run(a,15,u)}/>}</li>)}</ul>:<p className="inline-empty">{t('Rien n’a encore été consommé.')}</p>}
  </section>
 </div>
}
