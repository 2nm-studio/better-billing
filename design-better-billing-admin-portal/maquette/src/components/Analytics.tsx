import {NativeSelect,NativeSelectOption} from '@/components/ui/native-select'
import React,{useState} from 'react'
import {EvilAreaChart as Area} from './evilcharts/charts/recharts-area-chart'
import {EvilPieChart as Pie} from './evilcharts/charts/recharts-pie-chart'
import {EvilBarChart as Bar} from './evilcharts/charts/recharts-bar-chart'
import {db,day,money,due,Row} from '../data/model'
import {State} from '../screens/Views'
const colors=['var(--ink)','var(--secondary)','var(--muted)','var(--accent)','var(--fg)','var(--border)']
function series(label:string,j=0){const palette=[colors[j%colors.length]];return {label,colors:{light:palette,dark:palette}}}
export function Analytics({panel:[id,label,i],days}:{days:number,panel:[string,string,number]}){
const monetary=['cash','aging','notes'].includes(id)
const units=Array.from(new Set<string>(db[i].map(r=>r.Devise).filter(Boolean)))
const [currency,set]=useState(units.includes('XAF')?'XAF':units[0])
const timed=['cash','notes','methods','ai'].includes(id)
const rows=db[i].filter(r=>(!monetary||r.Devise===currency)&&(!timed||r.Date>=day(1-days)&&r.Date<=day())&&(id!=='ai'||r.Produit==='assistant'&&r.État==='Utilisée'))
const sum=(rs:Row[],key:string)=>rs.reduce((s,r)=>s+Number(r[key]||0),0)
const fmt=(n:number)=>monetary?money(n,currency||'XAF'):String(n)
function content(){
if(!rows.length)return <State s="vide"/>
if(id==='cash'||id==='ai'){
let total=0
const data=Array.from({length:days},(_,n)=>{const d=day(n-days+1);total+=sum(rows.filter(r=>r.Date===d),id==='ai'?'Quantité':'Montant');return {date:d.slice(8)+'/'+d.slice(5,7),sum:total}})
return <><div className="chart-value"><b>{fmt(total)}</b> sur {days} jours</div><div className="plot"><Area animationType="none" className="h-full w-full" data={data} xDataKey="date" config={{sum:series(id==='ai'?'Crédits consommés':'Cumul · '+currency)}}><Area.Grid/><Area.XAxis dataKey="date"/><Area.Tooltip/><Area.Area dataKey="sum" variant="gradient"/></Area></div></>}
if(id==='aging'||id==='notes'){
const late=rows.filter(due)
const data=id==='aging'?[['1 à 7 j',1,7],['8 à 30 j',8,30],['31 à 60 j',31,60],['61 j et +',61,99999]].map(([label,min,max])=>({label:String(label),value:sum(late.filter(r=>r.Échéance<=day(-Number(min))&&r.Échéance>=day(-Number(max))),'Reste dû')})):['Avoir','Note de débit'].map(label=>({label,value:sum(rows.filter(r=>r.Genre===label),'Total')}))
return <><div className="chart-value"><b>{fmt(sum(data,'value'))}</b> {id==='notes'?'de corrections en valeur absolue':'en retard'}</div><div className="plot"><Bar data={data} className="h-full w-full" xDataKey="label" config={{value:series('Montant · '+currency)}}><Bar.Grid/><Bar.XAxis dataKey="label"/><Bar.Tooltip/><Bar.Bar dataKey="value" variant="duotone"/></Bar></div></>}
const key=id==='methods'?'Moyen':'État'
const used=sum(rows,'Utilisées')
const entries=id==='seats'?[{label:'Occupées',n:used},{label:'Libres',n:sum(rows,'Capacité')-used}]:[...new Set(rows.map(r=>r[key]||'Non renseigné'))].map(label=>({label,n:rows.filter(r=>(r[key]||'Non renseigné')===label).length})).sort((a,b)=>b.n-a.n)
const data=entries.map(({n},j)=>({name:'s'+j,value:n}))
const config=Object.fromEntries(entries.map(({label},j)=>['s'+j,series(label,j)]))
return <div className="breakdown"><div className="plot"><Pie data={data} dataKey="value" nameKey="name" config={config} className="h-full w-full"><Pie.Tooltip/><Pie.Pie innerRadius="66%"/></Pie><strong>{sum(data,'value')}</strong></div><ul>{entries.map(({label,n},j)=><li key={label}><i style={{background:colors[j%colors.length]}}/>{label}<b>{n}</b></li>)}</ul></div>
}
return <section className="box" data-od-id={'chart-'+id}><header><h2>{label}</h2>{timed&&id!=='cash'&&id!=='ai'&&<span>{days} derniers jours</span>}{monetary&&units.length>0&&<NativeSelect aria-label={'Devise · '+label} value={currency} onChange={e=>set(e.target.value)}>{units.map(c=><NativeSelectOption key={c}>{c}</NativeSelectOption>)}</NativeSelect>}</header>{content()}</section>}
