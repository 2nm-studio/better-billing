import {MethodMark} from '../components/MethodMark'
import {RowActions} from '../components/Actions'
import {Label} from '@/components/ui/label'
import {Input} from '@/components/ui/input'
import {NativeSelect,NativeSelectOption} from '@/components/ui/native-select'
import {Button} from '@/components/ui/button'
import {Table as DataTable,TableHeader,TableBody,TableRow,TableCell,TableHead} from '@/components/ui/table'
import {Pagination} from '@/components/ui/pagination'
import {Progress} from '@/components/ui/progress'
import {Badge} from '@/components/ui/badge'
import {definitions,accessible} from '../data/metrics'
import {DatePicker} from '../components/DatePicker'
import './clients-filter.css'
import './journal-range.css'
import './clients-pagination.css'
import './seat-meter.css'
import React,{useState} from 'react'
import {ArrowUpRight,ChevronLeft,ChevronRight,ChevronDown,Search,ArrowRight,ArrowLeft,Inbox,AlertCircle,Clock3,RefreshCw,TriangleAlert,Wallet} from 'lucide-react'
import {options,db,t,date,day,money,pending,due,renew,allowed,names,ids,host,Row} from '../data/model'
export const go=(i:number,r?:Row,f='')=>location.hash=ids[i]+(r?'/'+(db[i].indexOf(r)+1):'')+(f?'?'+f:'')
export function val(k:string,v:any,c='XAF'):any{
if(v==null||v==='')return '—'
if(Array.isArray(v)&&v.every(x=>typeof x==='string'))return v.join(' · ')||'—'
if(typeof v==='object')return (Array.isArray(v)?v:[v]).map((x,i)=><Details key={i} r={typeof x==='object'?x:{Valeur:x}} c={c}/>)
if(typeof v==='number'&&'Total|Reste dû|Montant|Prix|Brut|Net|Remises|Taxes|Payé|Avoirs|Débits|Disponible|Trop-perçu|Crédit|Prix unitaire|Dépassement'.split('|').includes(k))return money(v,c)
if(/^\d{4}-\d\d-\d\d/.test(v))return date(v)
if(['État','Résultat','Déclaration'].includes(k))return <Badge variant="secondary" className={'tag '+(['Réglée','Réussi','Publié','Fait','Actif','Confirmé','Payée'].includes(v)?'green':/Échou|Rejet|Refus|Expir/.test(v)?'red':/Ouvert|Déclaré|cours|Due/.test(v)?'orange':'')}>{t(String(v))}</Badge>
return t(String(v))}
export function Details({r,c}:any){return <dl>{Object.entries(r).filter(([k,v])=>v!=null&&k!=='Devise').map(([k,v])=><div key={k} className={typeof v==='object'||k==='Événements'?'wide':''}><dt>{t(k)}</dt><dd>{k==='Événements'?<ul className="events">{String(v).split(', ').map(x=><li key={x}>{t(x)}</li>)}</ul>:val(k,v,r.Devise||c)}</dd></div>)}</dl>}
export function State({s,title,hint}:any){return <section className="box empty" role="status"><Inbox aria-hidden="true"/><h2>{t(title||({vide:'Aucun résultat',chargement:'Chargement…',erreur:'Impossible de charger les données'} as Row)[s]||'Introuvable')}</h2>{hint&&<p>{t(hint)}</p>}{s==='erreur'&&<Button variant="ghost" size="portal" onClick={()=>location.search=''}>{t('Réessayer')}</Button>}</section>}
export function Table({i,rows,home=false}:any){
const keys=home?['Client','Référence','Moyen','Date','Montant']:i===23?['Nom','Catégorie','Prestataire','Devises','Montants']:i===1?['Client','Libellé','Genre','Identifiant','E-mail']:i===10?['Nom','Prix','Rythme','Visibilité','État']:i===11?['Client','Plan','Prix','Validité','État']:i===12?['Client','Version','Quantité','Payé jusqu’au','État']:i===2?['Facture','Client','Reste dû','Échéance','État']:i===3?['Devis','Client','Total','Validité','État']:i===4?['Numéro','Genre','Facture','Total','Date']:i===5?['Reçu','Client','Montant','Disponible','Date']:i===6?['Client','Montant','Moyen','Référence','Déclaration','État']:i===19?['Numéro','Client','Montant','Moyen de remboursement','Date']:Object.keys(db[i].at(-1)||rows[0]).filter(k=>k!=='Devise'&&typeof (db[i].at(-1)||rows[0])[k]!=='object').slice(0,6)
return <div className="scroll"><DataTable><TableHeader><TableRow>{keys.map(k=><TableHead key={k} className={k==='Montant'?'right':''}>{t(i===1&&k==='Client'?'Nom':i===1&&k==='Libellé'?'Type':k)}</TableHead>)}<TableHead/></TableRow></TableHeader><TableBody>{rows.map((r:Row,n:number)=><TableRow data-od-id={'row-'+ids[i]+'-'+n} key={n} onClick={()=>go(i,r)}>{keys.map((k,j)=><TableCell key={k} className={k==='Montant'?'right strong':k==='Événements'?'clip':''}>{!j?<Button variant="ghost" size="portal" className="name">{i===23&&<MethodMark r={r}/>}{k==='Client'&&<span className={'avatar a'+n%4}>{r.Client?.split(' ').map((x:string)=>x[0]).join('').slice(0,2)}</span>}{val(k,r[k],r.Devise)}</Button>:val(k,r[k],r.Devise)}</TableCell>)}<TableCell className="row-end">{options(i,r).length>0&&<RowActions items={options(i,r)} run={a=>window.dispatchEvent(new CustomEvent('row-action',{detail:{a,i,r}}))}/>}<ChevronRight size={16}/></TableCell></TableRow>)}</TableBody></DataTable></div>}
function PageNumbers({page,total,jump}:{page:number,total:number,jump:(n:number)=>void}){
const start=Math.max(1,Math.min(page-1,total-4))
return <>{Array.from({length:total},(_,n)=>{
const show=total<=7||n===0||n===total-1||n>=start&&n<=start+2
if(!show)return n===1||n===total-2?<Button variant="ghost" size="portal" key={n} className="skip" aria-label={n===1?'Reculer de 5 pages':'Avancer de 5 pages'} onClick={()=>jump(Math.max(0,Math.min(total-1,page+(n===1?-5:5))))}>…</Button>:null
return <Button variant="ghost" size="portal" key={n} data-od-id={'page-'+(n+1)} aria-label={'Page '+(n+1)} aria-current={page===n?'page':undefined} onClick={()=>jump(n)}>{n+1}</Button>
})}</>}
export function List({i,f}:any){
const [q,Q]=useState(''),[filter,F]=useState(f||''),[page,P]=useState(0),[from,A]=useState(''),[to,B]=useState('')
const metric=definitions.find(d=>d[2]===i&&accessible(d)&&filter==="stat-"+d[0])
const rows=db[i].filter(r=>(metric?metric[3](r):!filter||(filter==='impaye'?db[2].some(x=>allowed(2)&&due(x)&&x.Client===r.Client):filter==='declare'?due(r)&&allowed(6)&&db[6].some(x=>pending(x)&&x.Objet===r.Facture):filter==='suivi'?(i===6?pending(r):i===12?renew(r):r.État==='Échoué'):filter==='retard'?due(r):Object.values(r).includes(filter)))&&JSON.stringify(r).toLowerCase().includes(q.toLowerCase())&&(!from||r.Date>=from)&&(!to||r.Date<=to))
return <section className="box"><header className="list-filter" onChange={()=>P(0)}>
<Label data-od-id={ids[i]+'-search'}><Search aria-hidden="true"/><Input type="search" aria-label={t('Rechercher')} placeholder={t(i===1?'Nom, type ou identifiant…':i===18?'Auteur, action, objet…':'Rechercher…')} value={q} onChange={e=>Q(e.target.value)}/></Label>
<Label data-od-id={ids[i]+'-kind'}><NativeSelect aria-label={t(i===1?'Genre du client':'Filtrer')} value={filter} onChange={e=>F(e.target.value)}><NativeSelectOption value="">{t(i===1?'Tous les types':'Tous les résultats')}</NativeSelectOption>{metric&&<NativeSelectOption value={filter}>{metric[1]}</NativeSelectOption>}{[6,12,8].includes(i)&&<NativeSelectOption value="suivi">{t(['À vérifier','À renouveler','En échec'][[6,12,8].indexOf(i)])}</NativeSelectOption>}{i===1&&allowed(2)&&<NativeSelectOption value="impaye">Avec impayé</NativeSelectOption>}{i===2&&allowed(6)&&<NativeSelectOption value="declare">Retard avec paiement déclaré</NativeSelectOption>}{i===2&&<NativeSelectOption value="retard">{t('En retard')}</NativeSelectOption>}{Array.from(new Set(db[i].flatMap(r=>['État','Destination','Genre','Libellé','Devise','Résultat','Visibilité','Produit','Workflow','Attribution','Action','Auteur','Objet','Moyen de remboursement'].map(k=>r[k]).filter(Boolean)))).map(x=><NativeSelectOption key={x} value={x}>{t(x)}</NativeSelectOption>)}</NativeSelect></Label>
{i===18&&<div className="journal-range" data-od-id="journal-dates"><DatePicker label={t('Du')} value={from} max={to} onChange={A}/><DatePicker label={t('Au')} value={to} min={from} onChange={B}/></div>}</header>
{rows.length?<>{[9,14,15,16,17,18].includes(i)?<div className="stream">{rows.slice(page*8,page*8+8).map((r,n)=><div className="stream-row" key={n} onClick={()=>go(i,r)}><Button variant="ghost" size="portal" data-od-id={ids[i]+"-row-"+n}><span><b>{r.Nom||r.Workflow||r.Action||r.Fonctionnalité||r.Produits}</b><em>{[r.Client,r.Produit,r.Clé,r.Auteur,r.Objet,r.Départ,r.Arrêt,r.Date&&date(r.Date)].filter(Boolean).join(" · ")}</em></span>{i===14&&<span className="seat-meter"><span><strong>{r.Utilisées}</strong> / {r.Capacité} {t('places')}</span><Progress value={r.Utilisées} max={r.Capacité} aria-label={t('Places utilisées')}/></span>}{i===15&&<b>× {r.Quantité}</b>}{i===16&&<span>{r.Étapes.length} étapes</span>}{(r.État||r.Résultat)&&val("État",r.État||r.Résultat)}</Button>{options(i,r).length>0&&<RowActions items={options(i,r)} run={a=>window.dispatchEvent(new CustomEvent('row-action',{detail:{a,i,r}}))}/>}<ChevronRight aria-hidden="true"/></div>)}</div>:<Table i={i} rows={rows.slice(page*8,page*8+8)}/>}{rows.length>8&&<Pagination data-od-id={ids[i]+'-pagination'} aria-label={t('Pagination')} className="list-pager">
 <span aria-live="polite"><strong>{page*8+1}–{Math.min(rows.length,page*8+8)}</strong> {t('sur')} {rows.length}</span>
 <div>
  <Button variant="ghost" size="portal" data-od-id={ids[i]+'-previous'} aria-label={t('Précédent')} disabled={!page} onClick={()=>P(page-1)}><ChevronLeft/></Button><PageNumbers page={page} total={Math.ceil(rows.length/8)} jump={P}/>
  <Button variant="ghost" size="portal" data-od-id={ids[i]+'-next'} aria-label={t('Suivant')} disabled={(page+1)*8>=rows.length} onClick={()=>P(page+1)}><ChevronRight/></Button>
 </div>
</Pagination>}</>:<State s="vide" {...(db[i].length?{hint:'Modifiez la recherche ou les filtres.'}:{title:'Rien ici pour le moment',hint:'Les éléments apparaîtront ici dès qu’ils seront créés.'})}/>}</section>}
