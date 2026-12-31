import {Label} from '@/components/ui/label'
import {Input} from '@/components/ui/input'
import {Checkbox} from '@/components/ui/checkbox'
import {NativeSelect,NativeSelectOption} from '@/components/ui/native-select'
import {Button} from '@/components/ui/button'
import PanelGrid from '../components/PanelGrid'
import {AppDialog} from '../components/AppDialog'
import {LayoutGrid,Check} from 'lucide-react'
import {definitions,accessible,charts,coming} from '../data/metrics'
import {Analytics} from '../components/Analytics'
import Stats from '../components/Stats'
import React,{useRef,useState} from 'react'
import {SlidersHorizontal,X,ArrowUpRight,Clock3,RefreshCw,TriangleAlert,Files,Users,FileText,Workflow,ArrowRight} from 'lucide-react'
import {CountingNumber} from '@animate-ui/react/primitives/texts/counting-number'
import {EvilBarChart as Chart} from '../components/evilcharts/charts/recharts-bar-chart'
import {db,t,day,money,pending,due,renew,allowed,names,host,Row} from '../data/model'
import {go,Table,State} from './Views'
import './dashboard.css'
const defaults=['pending','late','renew','retry','soon','live','trials','leaving','cash','balance','aging','queue']
// Rangés par question de l'exploitant ; le reste reste disponible sous « Autres ».
const themes:[string,string[]][]=[
 ['À traiter maintenant',['pending','late','renew','errors','retry','unlinked','queue']],
 ['Argent',['cash','balance','aging','soon','open','methods','volume']],
 ['Abonnements',['live','trials','leaving','expired','subs','offers']]
]
const store='billing.dashboard.'+(host.name||'default')
function read():string[]{try{const v=JSON.parse(localStorage.getItem(store)||'null');if(Array.isArray(v))return v}catch{}return defaults}
export default function Dashboard(){
const [customizing,setCustomizing]=useState(false),[saved,save]=useState(read),[draft,set]=useState(saved)
const [edit,editing]=useState(false),[reset,restart]=useState(0)
const [days,period]=useState(()=>{try{return Number(localStorage.getItem(store+'.days'))||30}catch{return 30}})
const [query,search]=useState('')
const list=db[6].filter(pending)
const cards=definitions.flatMap((d,index)=>accessible(d)&&!coming.includes(d[0])?[{id:d[0],label:d[1],i:d[2],n:db[d[2]].filter(d[3]).length,index,extra:d[4]}]:[])
const panels=charts.filter(c=>allowed(c[2])&&!coming.includes(c[0])).map(([id,label,i])=>({id,label,i,extra:undefined}))
const all=[...cards,...panels],has=(id:string)=>saved.includes(id)&&all.some(c=>c.id===id)
const themed=themes.flatMap(([,ids])=>ids)
const groups=[...themes.map(([title,ids])=>[title,ids.flatMap(id=>all.filter(c=>c.id===id))] as const),['Autres',all.filter(c=>!themed.includes(c.id))] as const]
const data=Array.from({length:days},(_,j)=>{const d=day(j-days+1);return {jour:d.slice(8)+'/'+d.slice(5,7),volume:db[6].filter(x=>x.Date===d).length}})
const currencies=Array.from(new Set(db[2].filter(x=>x.État==='Ouverte').map(x=>x.Devise)))
function panel(id:string){
if(id==='balance')return <section className="box" data-od-id="receivables"><header><h2>Sommes dues · à ce jour</h2><Button variant="ghost" size="portal" className="link" onClick={()=>go(2,undefined,'retard')}>En retard <ArrowRight/></Button></header>
{!currencies.length&&<State s="vide"/>}{currencies.map(c=>{
const rows=db[2].filter(r=>r.Devise===c&&r.État==='Ouverte'),sum=(rs:Row[])=>rs.reduce((a,r)=>a+r['Reste dû'],0),total=sum(rows),over=sum(rows.filter(due))
return <div className="balance-line" key={c}><b>{money(total,c)}</b><div className="bar"><i style={{width:100*(total-over)/(total||1)+'%'}}/></div><div className="legend"><span>À échoir <strong>{money(total-over,c)}</strong></span><span>En retard <strong>{money(over,c)}</strong></span></div></div>})}</section>
if(id==='volume')return <section className="box" data-od-id="payment-volume"><header><h2>Paiements</h2><span>{days} derniers jours</span></header><div className="plot" aria-label={data.map(x=>x.jour+' : '+x.volume).join(', ')}><Chart data={data} config={{volume:{label:'Paiements',colors:{light:['var(--ink)'],dark:['var(--ink)']}}}} className="h-full w-full" xDataKey="jour"><Chart.Grid/><Chart.XAxis dataKey="jour"/><Chart.Tooltip/><Chart.Bar dataKey="volume"/></Chart></div></section>
if(id==='queue')return <section className="box" data-od-id="verification"><header><h2>Paiements à vérifier <small>{list.length}</small></h2><Button variant="ghost" size="portal" className="link" onClick={()=>go(6)}>Tous les paiements <ArrowRight/></Button></header>{list.length?<Table rows={list.slice(0,5)} i={6} home/>:<State s="vide"/>}</section>
return <Analytics panel={charts.find(c=>c[0]===id)!} days={days}/>}
const items=[...cards.filter(c=>has(c.id)).map(c=>({id:c.id,label:c.label,stat:true,node:<Stats cards={[c]}/> })),...panels.filter(c=>has(c.id)).map(c=>({id:c.id,label:c.label,node:panel(c.id)}))]
const every=all.every(c=>draft.includes(c.id))
return <>
<div className="dash-head"><h1>{t(names[0])}</h1><div className="dash-tools"><NativeSelect className="period" data-od-id="period" aria-label="Période des graphiques d’activité" value={days} onChange={e=>{period(+e.target.value);try{localStorage.setItem(store+'.days',e.target.value)}catch{}}}>{[7,30,60,90].map(n=><NativeSelectOption value={n} key={n}>{n} derniers jours</NativeSelectOption>)}</NativeSelect><Button variant="ghost" size="portal" data-od-id="arrange" className={edit?'primary':'secondary'} onClick={()=>editing(!edit)}>{edit?<><Check/>Terminer</>:<><LayoutGrid/>Organiser</>}</Button><Button variant="ghost" size="portal" className="secondary" data-od-id="customize" onClick={()=>{search("");set(saved);setCustomizing(true)}}><SlidersHorizontal/>{t('Personnaliser')}</Button></div></div>
{edit&&<div className="layout-help"><p>Déplacez les blocs par glisser-déposer. Cliquez sur « Agrandir » ou faites glisser le coin vert des graphiques et des listes. Au clavier, utilisez les flèches pour déplacer et Maj + flèches pour redimensionner.</p><Button variant="ghost" size="portal" className="link" onClick={()=>{try{for(const n of [1,2,4])localStorage.removeItem(store+'.grid.'+n)}catch{}restart(reset+1)}}>Réinitialiser la disposition</Button></div>}
<PanelGrid items={items} storage={store} edit={edit} reset={reset}/>
{!all.some(c=>has(c.id))&&<p>Aucun indicateur affiché. Utilisez « Personnaliser » pour choisir les données à suivre.</p>}
<AppDialog open={customizing} onClose={()=>setCustomizing(false)} title="Personnaliser le tableau de bord" onSubmit={e=>{e.preventDefault();save(draft);try{localStorage.setItem(store,JSON.stringify(draft))}catch{}setCustomizing(false)}} footer={<footer><Button variant="ghost" size="portal" type="button" className="link choose-all" data-od-id="select-all" onClick={()=>set(every?[]:all.map(c=>c.id))}>{every?'Tout retirer':'Tout sélectionner'}</Button><Button variant="ghost" size="portal" className="link" type="button"  onClick={()=>{search("");set(defaults)}}>Rétablir par défaut</Button><Button variant="ghost" size="portal" type="submit" className="primary">Appliquer ({window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?all.filter(c=>draft.includes(c.id)).length:<CountingNumber number={all.filter(c=>draft.includes(c.id)).length}/>})</Button></footer>}><Input type="search" className="metric-query" aria-label="Rechercher un indicateur" placeholder="Rechercher un indicateur ou un module…" value={query} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/><div className="choices">
{groups.map(([title,items])=>{
const shown=items.filter(c=>(c.label+' '+title+' '+names[c.i]).toLowerCase().includes(query.trim().toLowerCase()))
if(!shown.length)return null
const ids=shown.map(c=>c.id),checked=ids.every(id=>draft.includes(id))
return <fieldset key={title}><legend><span>{title}</span><Button variant="ghost" size="portal" className="link" type="button" onClick={()=>set(checked?draft.filter(id=>!ids.includes(id)):[...new Set([...draft,...ids])])}>{checked?'Tout retirer':'Tout sélectionner'}</Button></legend>{shown.map(c=><Label key={c.id}><Checkbox data-od-id={'toggle-'+c.id} checked={draft.includes(c.id)} onCheckedChange={checked=>set(checked?[...draft,c.id]:draft.filter(x=>x!==c.id))}/>{t(c.label)}<span>{names[c.i]}{c.extra?' + '+names[c.extra]:''}</span></Label>)}</fieldset>})}
{!query&&<fieldset className="coming"><legend><span>Pas encore disponibles</span></legend>{[...definitions,...charts].filter(c=>coming.includes(c[0])&&allowed(c[2])).map(c=><Label key={c[0]}><Checkbox disabled/>{t(c[1])}<span className="soon">À venir</span></Label>)}</fieldset>}<p className="no-metrics">Aucun indicateur trouvé.</p></div></AppDialog>
</>}
