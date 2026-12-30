import './back-app.css'
import {groups as navigationGroups} from './components/Bandeau'
import {Button} from '@/components/ui/button'
import {SidebarProvider,SidebarMenuButton} from '@/components/ui/sidebar'
import {Recipients} from './components/Recipients'
import {ordered,titleKey} from './data/order'
import Home from './screens/Dashboard'
import Actions from './components/Actions'
import {PanelTop,PanelLeftOpen} from 'lucide-react'
import Bandeau from './components/Bandeau'
import QuoteDetail from './components/QuoteDetail'
import React,{useState,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Building2,LayoutDashboard,Users,FileText,Files,FileMinus,Wallet,CreditCard,Link2,Radio,Package,Layers,Tag,Repeat,ShieldCheck,Armchair,ChartNoAxesColumn,Workflow,Route,History,Send,Moon,Sun,PanelLeft,Menu,ChevronRight,Plus,ArrowLeft,Undo2,AlertCircle} from 'lucide-react'
import {ClientFile} from './components/ClientFile'
import {recipientGaps} from './data/directory'
import {unsettled,db,ids,host,names,t,date,day,options,create,actions,allowed,can,money,locale} from './data/model'
import {List,State,Details,Table,go} from './screens/Views'
import Form from './components/Form'
import {SubscriptionAccess} from './components/SubscriptionAccess'
import {Addresses,DestinationForm} from './components/Webhooks'
import {FeatureEditor} from './components/FeatureEditor'
import {CatalogFeatures,ProductRights,TrialBlock,SubscriptionNotice,rightsOf,withoutRights} from './components/Entitlements'
import './tokens.css'
import './portal.css'
const icons=[LayoutDashboard,Users,FileText,Files,FileMinus,Wallet,CreditCard,Link2,Radio,Package,Layers,Tag,Repeat,ShieldCheck,Armchair,ChartNoAxesColumn,Workflow,Route,History,Undo2,Link2,Send,Route,Wallet]
function App(){
const [hash,H]=useState(location.hash),[dark,D]=useState(host.theme==='Nuit'),[top,T]=useState(host.layout==='Bandeau'),[menu,M]=useState(false),[action,X]=useState(''),[line,R]=useState<{i:number,r:any}>(),[tick,U]=useState(0)
useEffect(()=>{window.addEventListener('ready',()=>U(x=>x+1));window.addEventListener('row-action',(e:any)=>{R({i:e.detail.i,r:e.detail.r});X(e.detail.a)});window.onhashchange=()=>{H(location.hash);M(false);X('');R(undefined);window.scrollTo(0,0)}},[])
const [path,f]=hash.slice(1).split('?'),[key,id]=path.split('/'),i=ids.indexOf(key||'accueil'),r=db[i]?.[Number(id)-1],s=!allowed(i)||i<0||id&&!r?'refus':new URLSearchParams(location.search).get('etat'),buttons=s?[]:r?options(i,r):i===4?['issueCreditNote','issueDebitNote'].filter(a=>allowed(2)&&db[2].some(x=>options(2,x).includes(a))):(create[i]||'').split(' ').filter(a=>a&&can(a)&&(a!=='recordAdvance'||unsettled().length))
const brand=<div className="brand" data-od-id={top?"horizontal-brand":"sidebar-brand"} style={{background:'var(--surface)',borderBottom:'1px solid var(--border)',padding:'10px 18px',lineHeight:1.2}}>
 {host.logo?<img src={host.logo} alt="" style={{flexShrink:0}}/>:<Building2 aria-hidden="true" style={{width:32,height:32,padding:6,borderRadius:8,background:'var(--ink)',color:'var(--surface)'}}/>}
 <span style={{minWidth:0,overflowWrap:'anywhere'}}>{host.name||'Better Billing'}{host.subtitle!==false&&<em>{host.subtitle??'Admin Portal'}</em>}</span>
</div>
useEffect(()=>{document.querySelectorAll('button,input,select,h1,h2,header,section,nav,main').forEach((el,n)=>{if(!el.hasAttribute('data-od-id'))el.setAttribute('data-od-id',key+'-'+el.tagName.toLowerCase()+n)})})
React.useLayoutEffect(()=>{
 const root=document.documentElement
 root.classList.toggle('night',dark)
 const app=document.querySelector('.app') as HTMLElement
 for(const key of Array.from(app.style))if(key.startsWith('--'))root.style.setProperty(key,app.style.getPropertyValue(key))
 },[dark])
return <div className={'app ' +(dark?'night ':'')+(top?'top ':'')+(menu?'open':'')} style={{'--accent':host.primary,'--secondary':host.secondary,...Object.fromEntries(Object.entries(host.tokens||{}).filter(([k])=>k.startsWith('--')))} as any}>
<aside>{React.cloneElement(brand,{'data-od-id':'sidebar-brand'})}{top&&<Bandeau current={i} icons={icons}/>}<SidebarProvider className="contents"><nav className="side-menu">{navigationGroups.map(([title,items])=>items.filter(allowed).map((j,index)=>{let Icon=icons[j];return <React.Fragment key={j}>{items.length>1&&index===0&&<h3>{t(title)}</h3>}<SidebarMenuButton isActive={i===j} aria-current={i===j?'page':undefined} data-od-id={'nav-'+ids[j]} className={i===j?'selected':''} onClick={()=>{go(j);M(false)}}><Icon/>{t(names[j])}</SidebarMenuButton></React.Fragment>}))}</nav></SidebarProvider></aside>
{menu&&<div className="veil" onClick={()=>M(false)}/>}
<main><div className="toolbar"><Button variant="ghost" size="portal" className="mobile" aria-label="Menu" onClick={()=>M(!menu)}><Menu/></Button>{top&&brand}<nav className="breadcrumbs" aria-label={t('Fil d’Ariane')} data-od-id="breadcrumbs">
 {allowed(0)&&<><a href="#accueil" data-od-id="breadcrumb-home">{t('Administration')}</a><ChevronRight aria-hidden="true"/></>}
 {r&&!s&&<><a href={'#'+ids[i]} data-od-id="breadcrumb-list">{t(names[i])}</a><ChevronRight aria-hidden="true"/></>}
 <strong aria-current="page" data-od-id="breadcrumb-current">{s==='refus'?t('Introuvable'):r&&!s?t(String(r[titleKey[i]]??Object.values(r)[0])):t(names[i]||'Introuvable')}</strong>
</nav><div className="grow"/>{host.backUrl&&<a href={host.backUrl} className="back-app" data-od-id="back-to-app" aria-label={t('Retour à l’application')}><Undo2 aria-hidden="true"/><span>{t('Retour à l’application')}</span></a>}<Button variant="ghost" size="portal" aria-label={t('Disposition')} title={t(top?'Volet':'Bandeau')} onClick={()=>T(!top)}>{top?<PanelLeftOpen/>:<PanelTop/>}</Button><Button variant="ghost" size="portal" aria-label={t('Thème')} title={t(dark?'Jour':'Nuit')} onClick={()=>D(!dark)}>{dark?<Sun/>:<Moon/>}</Button></div>
<article>{r&&!s&&<Button variant="ghost" size="portal" className="back" onClick={()=>go(i)}><ArrowLeft/>{t(names[i])}</Button>}{(!!i||s)&&<div className="heading"><h1>{s==='refus'?t('Introuvable'):r?t(String(r[titleKey[i]]??Object.values(r)[0])):t(names[i])}</h1>{!i&&<span>{new Date().toLocaleDateString(locale,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span>}
<Actions key={hash} items={buttons.filter(a=>i!==3||a!=='produceDocument')} run={X} detail={!!r}/></div>}
{!s&&!r&&(i===16||i===17)&&<p>{i===16?'Chaque workflow définit un déclencheur, des étapes et une condition d’arrêt.':'Chaque exécution suit un workflow pour un objet précis, par exemple la relance d’une facture.'}</p>}
{r&&!s&&(i===2||i===3)&&r.État==='Brouillon'&&recipientGaps(r,db,host).length>0&&<p className="notice" role="status"><AlertCircle aria-hidden="true"/><span>{t('Destinataire incomplet')} : {recipientGaps(r,db,host).join(', ')}. {i===2?t('L’émission sera refusée tant que ces champs manquent.'):t('Le devis peut être émis ; ces champs restent à compléter.')}</span></p>}
{s?<State s={s}/>:!i?<Home/>:!r?(i===20?<Addresses/>:<List key={hash} i={i} f={f}/>):<>
{i===3?<QuoteDetail r={r} produce={buttons.includes('produceDocument')?()=>X('produceDocument'):undefined}/>:i===1?<ClientFile r={r}/>: <section className="box detail"><Details r={withoutRights(ordered(r,i))}/>{i===17&&db[12].some(x=>x.Abonnement===r.Clé)&&<Button variant="ghost" size="portal" className="back" onClick={()=>go(12,db[12].find(x=>x.Abonnement===r.Clé))}>Ouvrir la souscription</Button>}{i===9&&<CatalogFeatures features={r.Fonctionnalités||[]} add={r.État!=='Archivé'&&can('addFeature')?()=>X('addFeature'):undefined} edit={r.État!=='Archivé'&&can('updateFeature')?f=><FeatureEditor product={r} feature={f}/>:undefined}/>}{i===10&&<><ProductRights rows={rightsOf(r,i)}/><TrialBlock r={r} rows={rightsOf(r,i)}/></>}{i===11&&<ProductRights rows={rightsOf(r,i)}/>}{i===12&&<SubscriptionNotice r={r}/>}{i===12&&r.État!=='Essai'&&(r.Droits?.length?<SubscriptionAccess r={r}/>:<ProductRights rows={rightsOf(r,i)}/>)}{i===14&&<p className="inline-empty">Une place attribuée donne accès au produit à son titulaire. Un bénéficiaire peut aussi recevoir des droits sans occuper de place.</p>}</section>}
{[11,12].includes(i)&&<Recipients r={r} run={X}/> }
{i===1&&allowed(2)&&<section className="box detail"><h2>{t('Sommes dues')}</h2>{!db[2].some(x=>x.Client===r.Client&&x.État==='Ouverte')&&<p>Aucune somme due.</p>}{Array.from(new Set(db[2].filter(x=>x.Client===r.Client&&x.État==='Ouverte').map(x=>x.Devise))).map(c=><p key={c}>{money(db[2].filter(x=>x.Client===r.Client&&x.Devise===c&&x.État==='Ouverte').reduce((sum,x)=>sum+x['Reste dû'],0),c)}</p>)}</section>}
{i===1&&<ClientRecords client={r.Client}/>}</>}
</article><footer className="signature">© {new Date().getFullYear()} 2NM Studio</footer></main>{action==='createDestination'||action==='updateDestination'?<DestinationForm a={action} r={line?line.r:r} close={()=>{X('');R(undefined);U(x=>x+1)}}/>:action&&<Form a={action} r={line?line.r:r} i={line?line.i:i} close={()=>{X('');R(undefined);U(x=>x+1)}}/>}</div>}
// Les sections vides d'un client tiennent en une ligne : pas une carte par absence.
function ClientRecords({client}:{client:string}){
  const sections=[12,13,2,3,5,6,19].filter(j=>allowed(j)).map(j=>({j,rows:db[j].filter(x=>x.Client===client)}))
  const none=sections.filter(({rows})=>!rows.length)
  return <>{sections.filter(({rows})=>rows.length).map(({j,rows})=><section key={j} className="box"><header><h2>{t(names[j])}</h2></header><Table i={j} rows={rows}/></section>)}
    {none.length>0&&<p className="nothing-yet">{t('Rien encore pour')} : {none.map(({j})=>t(names[j]).toLocaleLowerCase()).join(', ')}.</p>}</>
}
createRoot(document.getElementById('root')!).render(<App/>)
