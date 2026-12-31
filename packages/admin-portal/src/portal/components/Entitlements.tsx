import {Button} from './ui/button'
import {Gauge,Plus,SlidersHorizontal,ToggleRight,Users} from 'lucide-react'
import {Label} from '@/components/ui/label'
import {Input} from '@/components/ui/input'
import {Checkbox} from '@/components/ui/checkbox'
import {NativeSelect,NativeSelectOption} from '@/components/ui/native-select'
import {useState,type ReactNode} from 'react'
import {db,t,locale,date,Row} from '../data/model'
import {trialRows,trialModes} from '../data/rights'
import './entitlements.css'

export const featureTypes=[
  {type:'Oui ou non',id:'activation',hint:'Export comptable : inclus, ou pas.'},
  {type:'Maximum en même temps',id:'capacite',hint:'10 utilisateurs. Un départ libère une place.'},
  {type:'Quota qui se dépense',id:'consommable',hint:'500 bulletins par mois. Chaque bulletin en retire un.'},
  {type:'Réglage',id:'valeur',hint:'Historique gardé 12 mois. Rien ne se décompte.'},
]

const resets=['Jour','Semaine','Mois','Année']
const durations:Row={Jour:'jours',Semaine:'semaines',Mois:'mois'}
const endings=['Passe au payant','Termine l’abonnement']
const featureName=(f:Row)=>f.Nom||f.Clé
const plural=(n:number,one:string,many:string)=>`${n} ${n>1?many:one}`
const num=(n:number)=>n.toLocaleString(locale)
export const productOf=(key:string)=>db[9].find(p=>p.Clé===key)
export const featuresOf=(key:string):Row[]=>productOf(key)?.Fonctionnalités||[]
const freePlans=()=>db[10].filter(p=>p.Prix===0&&p.État==='Actif').map(p=>`${p.Nom} · ${p.Version}`)
const planOf=(version?:string)=>db[10].find(p=>`${p.Nom} · ${p.Version}`===version)
const lineKey=(key:string,f:string)=>key+'|'+f

type Line={value:any,reset?:string}

// Enlève les listes de droits et l'essai : ils sont affichés par ProductRights et TrialBlock.
export const withoutRights=(r:Row)=>Object.fromEntries(Object.entries(r).filter(([k])=>!['Produits','Fonctionnalités','Essai','Droits'].includes(k)))

// Lignes de droits d'un plan ou d'une offre. Un produit sans Fonctionnalité est simplement inclus.
export function rightsOf(r:Row,i:number):Row[]{
  if(r.Produits)return r.Produits
  if(i===11)return planOf(r.Plan)?.Produits||[]
  if(i===12)return planOf(r.Version)?.Produits||[]
  return []
}

// Valeur affichée selon le genre de la fonctionnalité. Absente : « — ».
function shown(f:Row|undefined,line?:Line){
  if(!line||line.value===''||line.value==null)return '—'
  const v=line.value
  if(f?.Type==='Oui ou non')return t('oui')
  if(f?.Type==='Réglage')return `« ${v} »`
  if(typeof v==='number')return `${num(v)}${f?.Unité?' '+f.Unité:''}`
  return String(v)
}

function groupRows(rows:Row[]){
  const products=new Map<string,Map<string,Line>>()
  for(const r of rows){
    const lines=products.get(r.Clé)??new Map<string,Line>()
    products.set(r.Clé,lines)
    if(!r.Fonctionnalité)continue
    const prev=lines.get(r.Fonctionnalité)
    const value=prev===undefined?r.Valeur:typeof prev.value==='number'&&typeof r.Valeur==='number'?prev.value+r.Valeur:prev.value
    lines.set(r.Fonctionnalité,{value,reset:r['Remise à zéro']??prev?.reset})
  }
  return products
}

// Toutes les fonctionnalités du catalogue du produit, puis les clés inconnues du catalogue.
function keysOf(key:string,lines?:Map<string,Line>){
  const catalog=featuresOf(key).map(f=>f.Clé)
  return [...catalog,...[...(lines?.keys()||[])].filter(k=>!catalog.includes(k))]
}

const typeIcons:Record<string,typeof Users>={activation:ToggleRight,capacite:Users,consommable:Gauge,valeur:SlidersHorizontal}

export function TypeIcon({type}:{type:string}){
  const id=featureTypes.find(x=>x.type===type)?.id
  const Icon=typeIcons[id||'']||SlidersHorizontal
  return <span className="type-mark"><Icon aria-hidden="true"/></span>
}

// Une seule liste : chaque fonctionnalité dit elle-même ce qu'elle est.
export function CatalogFeatures({features,edit,add}:{features:Row[],edit?:(f:Row)=>ReactNode,add?:()=>void}){
  return <div className="entitlements" data-od-id="product-features">
    <div className="group-head"><h3>{t('Fonctionnalités')}</h3>{add&&<Button type="button" variant="ghost" size="portal" className="secondary" onClick={add}><Plus aria-hidden="true"/>{t('Ajouter')}</Button>}</div>
    {!features.length&&<p className="inline-empty">{t('Aucune fonctionnalité. Le catalogue ne porte pas de quantité : elle se définit sur chaque plan.')}</p>}
    <ul className="feature-list">{features.map(f=><li key={f.Clé} data-od-id={'feature-'+f.Clé}>
      <TypeIcon type={f.Type}/>
      <span className="feature-name">{featureName(f)}{f.Unité&&<small>{t('compté en')} : {f.Unité}</small>}</span>
      <span className="feature-type">{t(f.Type)}</span>
      {edit?.(f)}</li>)}</ul>
  </div>
}

// Droits d'un plan ou d'une offre : chaque fonctionnalité des produits inclus, avec sa valeur ou « — ».
export function ProductRights({rows}:{rows:Row[]}){
  const products=groupRows(rows)
  if(!products.size)return <p className="inline-empty">{t('Aucun produit inclus.')}</p>
  return <div className="entitlements" data-od-id="product-rights">
    <div className="group-head"><h3>{t('Produits et droits')}</h3><span className="count">{plural(products.size,'produit','produits')}</span></div>
    <div className="product-rights">{[...products].map(([key,lines])=>{
      const keys=keysOf(key,lines),granted=keys.filter(k=>lines.has(k)).length
      return <div key={key} className="product-card" data-od-id={'rights-'+key}>
        <div className="group-head"><h3>{productOf(key)?.Nom||key}</h3><span className="count">{keys.length?`${granted} / ${keys.length} ${t('incluses')}`:t('Inclus')}</span></div>
        {!keys.length&&<p className="inline-empty">{t('Produit inclus. Aucune quantité à définir.')}</p>}
        <ul>{keys.map(k=>{
          const f=featuresOf(key).find(x=>x.Clé===k),line=lines.get(k)
          return <li key={k} data-od-id={'right-'+key+'-'+k}>
            <div className="feature-line"><span className={line?'feature-name':'feature-name off'}>{f?featureName(f):k}</span>{f&&<span className="feature-type">{t(f.Type)}</span>}</div>
            <b className={line?'value':'value none'} aria-label={line?undefined:t('Non incluse')}>{shown(f,line)}</b>
            {line?.reset&&<span className="reset">{t('Remise à zéro')} : {t(line.reset)}</span>}
          </li>
        })}</ul>
      </div>
    })}</div>
  </div>
}

// Bloc « Essai » d'une version de plan : seules les différences sont affichées, les autres lignes reprennent le plan.
export function TrialBlock({r,rows}:{r:Row,rows:Row[]}){
  const trial=r.Essai
  if(!trial)return <section className="entitlements" data-od-id="plan-trial">
    <div className="group-head"><h3>{t('Essai')}</h3><span className="count">{t('Aucun essai')}</span></div>
    <p className="inline-empty">{t('Ce plan ne propose pas d’essai gratuit.')}</p>
  </section>
  const base=groupRows(rows),after=groupRows(trialRows(rows,trial))
  const diffs=new Map<string,Row>((trial.Différences||[]).map((d:Row)=>[lineKey(d.Clé,d.Fonctionnalité),d]))
  return <section className="entitlements" data-od-id="plan-trial">
    <div className="group-head"><h3>{t('Essai')}</h3><span className="count">{t('Héritage du plan')}</span></div>
    <div className="trial-meta">
      <span>{t('Durée')} : <strong>{trial.Durée.Nombre} {t(durations[trial.Durée.Unité])}</strong></span>
      <span>{t('Fin')} : <strong>{t(trial.Fin)}</strong></span>
      <span>{t('Plan de repli')} : <strong>{r['Plan de repli']||t('Aucun')}</strong></span>
    </div>
    {[...base.keys()].map(key=><div key={key} className="trial-product" data-od-id={'trial-'+key}>
      <h3>{productOf(key)?.Nom||key}</h3>
      <div className="trial-grid">
        <div className="trial-row head"><span>{t('Fonctionnalité')}</span><span>{t('Plan')}</span><span>{t('Essai')}</span></div>
        {keysOf(key,base.get(key)).map(k=>{
          const f=featuresOf(key).find(x=>x.Clé===k),d=diffs.get(lineKey(key,k)),mode=d?.Mode||'comme le plan'
          return <div key={k} className="trial-row" data-od-id={'trial-'+key+'-'+k}>
            <span className="feature-name">{f?featureName(f):k}</span>
            <span>{shown(f,base.get(key)?.get(k))}</span>
            {mode==='comme le plan'?<span className="mode">{t(mode)}</span>
              :mode==='retirée'?<span className="mode changed">{t('retirée')}</span>
              :<span className="mode changed">{shown(f,after.get(key)?.get(k))} <em>{t(base.get(key)?.has(k)?'autre valeur':'ajoutée pour l’essai')}</em></span>}
          </div>
        })}
      </div>
    </div>)}
  </section>
}

// Avis sur un abonnement en essai, résilié ou expiré : ce qui suit, et les droits pendant l'essai.
export function SubscriptionNotice({r}:{r:Row}){
  const plan=planOf(r.Version),repli=plan?.['Plan de repli']
  if(r.État==='Essai'){
    const ends=plan?.Essai?.Fin==='Passe au payant'?`${t('Passe au payant')} · ${plan.Nom}`:t('L’abonnement se termine')
    return <section className="sub-notice" data-od-id="trial-notice" role="status">
      <h3>{t('Essai en cours')}</h3>
      <dl className="notice-meta">
        <div><dt>{t('Fin de l’essai')}</dt><dd>{date(r['Fin de l’essai'])}</dd></div>
        <div><dt>{t('Ensuite')}</dt><dd>{ends}</dd></div>
        <div><dt>{t('Plan de repli')}</dt><dd>{repli||t('Aucun')}</dd></div>
      </dl>
      <p>{t('Droits pendant l’essai : réduits ou différents du plan.')}</p>
      <ProductRights rows={trialRows(plan?.Produits||[],plan?.Essai)}/>
    </section>
  }
  if(r.Résiliation||r.État==='Expiré'){
    const ended=r.État==='Expiré',suite=r.Suite||'Règle du plan'
    const after=suite!=='Règle du plan'?suite:repli?`${t('Plan de repli')} : ${repli}`:t('Aucun plan de repli : l’abonnement expire, le client doit choisir un plan gratuit.')
    return <section className="sub-notice" data-od-id="subscription-notice" role="status">
      <h3>{t(ended?'Abonnement expiré':'Résiliation demandée')}</h3>
      <p>{ended?`${t('Expiré le')} ${date(r['Payé jusqu’au'])}.`:`${t('Prend effet le')} ${date(r['Payé jusqu’au'])}.`} {t('Suite')} : {t(after)}</p>
    </section>
  }
  return null
}

// Choix de la suite à la résiliation : la règle du plan, un plan gratuit ou tout arrêter.
export function CancelChoice({r}:{r:Row}){
  const repli=planOf(r.Version)?.['Plan de repli']
  const options=['Règle du plan',...freePlans().map(x=>'Plan gratuit : '+x),'Tout arrêter']
  return <div className="cancel-choice" data-od-id="cancel-follow-up">
    <Label>{t('Suite après résiliation')}<NativeSelect name="Suite" defaultValue="Règle du plan">{options.map(o=><NativeSelectOption key={o} value={o}>{t(o)}</NativeSelectOption>)}</NativeSelect></Label>
    <p className="hint">{t('La résiliation prend effet au terme, le')} {date(r['Payé jusqu’au'])}. {repli?`${t('Par défaut, la règle du plan : plan de repli')} ${repli}.`:t('Par défaut, la règle du plan : sans plan de repli, l’abonnement expire.')}</p>
  </div>
}

const defaultLine=(f:Row):Line&{on:boolean}=>({on:false,value:f.Type==='Oui ou non'?true:f.Type==='Réglage'?'':1,reset:f.Type==='Quota qui se dépense'?'Mois':undefined})
const typed=(f:Row,v:any)=>f.Type==='Oui ou non'?true:f.Type==='Réglage'?String(v):Number(v)

// Éditeur des droits d'un plan (création et nouvelle version) : par produit, chaque fonctionnalité est incluse ou non, puis valorisée. Ajoute l'essai et le plan de repli.
export function RightsEditor({initial,trial,repli,step,offer=false}:{offer?:boolean,step:number,initial:Row[],trial?:Row,repli?:string}){
  const [chosen,setChosen]=useState<string[]>(()=>[...new Set(initial.map(x=>x.Clé))])
  const [lines,setLines]=useState<Record<string,Line&{on:boolean}>>(()=>{const o:Record<string,any>={};for(const x of initial)if(x.Fonctionnalité)o[lineKey(x.Clé,x.Fonctionnalité)]={on:true,value:x.Valeur,reset:x['Remise à zéro']};return o})
  const [trialOn,setTrialOn]=useState(!!trial)
  const [dur,setDur]=useState<number>(trial?.Durée?.Nombre??14)
  const [unit,setUnit]=useState<string>(trial?.Durée?.Unité??'Jour')
  const [ending,setEnding]=useState<string>(trial?.Fin??endings[0])
  const [modes,setModes]=useState<Record<string,{mode:string,value:any}>>(()=>{const o:Record<string,any>={};for(const d of trial?.Différences||[])o[lineKey(d.Clé,d.Fonctionnalité)]={mode:d.Mode,value:d.Valeur};return o})
  const toggle=(key:string)=>setChosen(c=>c.includes(key)?c.filter(x=>x!==key):[...c,key])
  const patchLine=(key:string,f:Row,patch:Record<string,any>)=>setLines(s=>({...s,[lineKey(key,f.Clé)]:{...(s[lineKey(key,f.Clé)]??defaultLine(f)),...patch}}))
  const patchMode=(key:string,f:Row,patch:Record<string,any>)=>setModes(s=>({...s,[lineKey(key,f.Clé)]:{mode:'comme le plan',value:defaultLine(f).value,...s[lineKey(key,f.Clé)],...patch}}))

  // Sortie : lignes de droits, et essai (seulement les différences)
  const rowsOut:Row[]=[]
  for(const key of chosen){
    rowsOut.push({Clé:key})
    for(const f of featuresOf(key)){const l=lines[lineKey(key,f.Clé)];if(!l?.on)continue
      rowsOut.push({Clé:key,Fonctionnalité:f.Clé,Valeur:typed(f,l.value),...(f.Type==='Quota qui se dépense'&&l.reset?{'Remise à zéro':l.reset}:{})})}
  }
  const diffOut:Row[]=[]
  for(const key of chosen)for(const f of featuresOf(key)){const m=modes[lineKey(key,f.Clé)];if(!m||m.mode==='comme le plan')continue
    diffOut.push({Clé:key,Fonctionnalité:f.Clé,Mode:m.mode,...(m.mode==='autre valeur'?{Valeur:typed(f,m.value)}:{})})}
  const essaiOut=trialOn?{Durée:{Nombre:Number(dur),Unité:unit},Fin:ending,Différences:diffOut}:null

  return <div className="rights-editor" data-od-id="rights-editor">
    <input type="hidden" name="Droits" value={JSON.stringify(rowsOut)}/>
    <input type="hidden" name="Essai" value={essaiOut?JSON.stringify(essaiOut):''}/>
    <section hidden={step!==0} data-od-id="plan-products">
      <h4>{offer?'Produits de l’offre':'Produits du plan'} <span>({chosen.length})</span></h4>
      <p className="plan-hint">Sélectionnez les produits à inclure. Vous définirez ensuite les fonctionnalités et leurs quantités.</p>
      <div className="product-options">{db[9].filter(p=>p.État==='Publié'||chosen.includes(p.Clé)).map(p=>
        <Label key={p.Clé} data-od-id={'plan-product-'+p.Clé} data-selected={chosen.includes(p.Clé)}>
          <Checkbox checked={chosen.includes(p.Clé)} onCheckedChange={()=>toggle(p.Clé)}/><span>{p.Nom}</span>
        </Label>)}</div>
    </section>
    <section hidden={step!==1} data-od-id="plan-features">
    <p className="plan-hint">Cochez les fonctionnalités incluses dans {offer?'cette offre':'ce plan'}. Les autres restent désactivées.</p>
    {chosen.map(key=><fieldset key={key} className="rights-product" data-od-id={'rights-edit-'+key}><legend>{productOf(key)?.Nom||key}</legend>
      {!featuresOf(key).length&&<p className="inline-empty">{t('Produit inclus. Aucune quantité à définir.')}</p>}
      {featuresOf(key).map(f=>{const l=lines[lineKey(key,f.Clé)]??defaultLine(f)
        return <div key={f.Clé} className="rights-line">
          <Label className="incl"><Checkbox checked={!!l.on} onCheckedChange={checked=>patchLine(key,f,{on:checked})}/>
            <span className="rights-name">{featureName(f)}<em>{t(f.Type)}{f.Unité?' · '+f.Unité:''}</em></span>
          </Label>
          {l.on&&f.Type!=='Oui ou non'&&<Label className="line-value">{f.Type==='Réglage'?'Réglage':'Quantité'}<Input required type={f.Type==='Réglage'?'text':'number'} min={f.Type==='Réglage'?undefined:0} aria-label={featureName(f)} value={l.value} onChange={e=>patchLine(key,f,{value:e.target.value})}/></Label>}
          {l.on&&f.Type==='Quota qui se dépense'&&<Label className="reset-pick">{t('Remise à zéro')}<NativeSelect value={l.reset} onChange={e=>patchLine(key,f,{reset:e.target.value})}>{resets.map(x=><NativeSelectOption key={x} value={x}>{t(x)}</NativeSelectOption>)}</NativeSelect></Label>}
        </div>})}
    </fieldset>)}
    </section>
    {!offer&&<section hidden={step!==2} data-od-id="plan-trial-settings">
    <fieldset className="rights-trial"><legend>{t('Essai')}</legend>
      <Label className="incl"><Checkbox checked={trialOn} onCheckedChange={checked=>setTrialOn(checked)}/>{t('Proposer un essai gratuit')}</Label>
      {trialOn&&<>
        <div className="fields">
          <Label>{t('Durée')}<Input type="number" min={1} value={dur} onChange={e=>setDur(+e.target.value)}/></Label>
          <Label>{t('Unité')}<NativeSelect value={unit} onChange={e=>setUnit(e.target.value)}>{Object.keys(durations).map(x=><NativeSelectOption key={x} value={x}>{t(x)}</NativeSelectOption>)}</NativeSelect></Label>
          <Label>{t('À la fin')}<NativeSelect value={ending} onChange={e=>setEnding(e.target.value)}>{endings.map(x=><NativeSelectOption key={x} value={x}>{t(x)}</NativeSelectOption>)}</NativeSelect></Label>
        </div>
        <p className="hint">{t('Chaque ligne reprend le plan. Ne saisissez que les différences.')}</p>
        {chosen.flatMap(key=>featuresOf(key).map(f=>{const m=modes[lineKey(key,f.Clé)]??{mode:'comme le plan',value:defaultLine(f).value}
          const opts=f.Type==='Oui ou non'?['comme le plan','retirée']:trialModes
          return <div key={key+f.Clé} className="rights-line trial">
            <span className="rights-name">{productOf(key)?.Nom} · {featureName(f)}</span>
            <NativeSelect aria-label={t('Ligne d’essai')} value={m.mode} onChange={e=>patchMode(key,f,{mode:e.target.value})}>{opts.map(o=><NativeSelectOption key={o} value={o}>{t(o)}</NativeSelectOption>)}</NativeSelect>
            {m.mode==='autre valeur'&&<Input type={f.Type==='Réglage'?'text':'number'} min={f.Type==='Réglage'?undefined:0} aria-label={t('Valeur d’essai')} value={m.value} onChange={e=>patchMode(key,f,{value:e.target.value})}/>}
          </div>}))}
      </>}
    </fieldset>
    <Label className="repli">{t('Plan de repli')}<NativeSelect name="Plan de repli" defaultValue={repli||''}><NativeSelectOption value="">{t('Aucun (l’abonnement expire)')}</NativeSelectOption>{freePlans().map(x=><NativeSelectOption key={x} value={x}>{x}</NativeSelectOption>)}</NativeSelect></Label>
    </section>}
  </div>
}
