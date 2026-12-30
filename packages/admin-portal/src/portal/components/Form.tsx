import {slug,acceptsUnit} from '../lib/catalogFields'
import {Label} from '@/components/ui/label'
import {Input} from '@/components/ui/input'
import {Checkbox} from '@/components/ui/checkbox'
import {NativeSelect,NativeSelectOption} from '@/components/ui/native-select'
import {Button} from '@/components/ui/button'
import DocumentEditor from './DocumentEditor'
import {order} from '../data/order'
import {Picker,Amounts} from './Picker'
import {DatePicker} from './DatePicker'
import {AppDialog} from './AppDialog'
import React,{useEffect,useRef,useState} from 'react'
import './plan-form.css'
import {db,actions,Row,t,host,money,sourcesOf,unsettled,date} from '../data/model'
import {OneFeature} from './FeatureFields'
import {describeClient} from '../data/directory'
import {execute} from '../data/execute'
import {Details,go} from '../screens/Views'
import {RightsEditor,CancelChoice,ProductRights,TrialBlock,withoutRights} from './Entitlements'
const labels:Row={kind:'Genre',name:'Nom',nameEn:'Nom anglais',key:'Clé',type:'Type',unit:'Unité',price:'Prix',every:'Fréquence',duration:'Durée',installments:'Échéances',visibility:'Visibilité',per:'Par place',existingSubscribers:'Abonnés actuels',planVersionId:'Version',quantity:'Quantité',amount:'Quantité',subscriber:'Client',customer:'Client',recipient:'Client',payer:'Client',validUntil:'Validité',from:'Plan',beneficiary:'Bénéficiaire',beneficiaries:'Bénéficiaires',product:'Produit',feature:'Fonctionnalité',value:'Valeur',endsAt:'Fin',context:'Contexte',issuer:'Émetteur',currency:'Devise',dueOn:'Échéance',taxes:'Taxes',reason:'Motif',paymentId:'Paiement',amountMinor:'Montant',version:'Version',method:'Moyen',provider:'Prestataire',target:'Objet',note:'Note',reference:'Référence',expiresInDays:'Jours',partial:'Partiel',returnUrl:'Adresse de retour',anchorOn:'Référence',workflow:'Workflow',fields:'Champs',input:'Facture',source:'Source',refundMethod:'Moyen de remboursement',releaseMoney:'Libérer l’argent'}
import {Durations} from './Durations'
import {ProductForm} from './ProductForm'
// Pas d'adresse `data:` : au-delà de 2 Mo le navigateur la refuse.
const save=(data:string)=>{const[head='',base64='']=data.split(',')
const bytes=Uint8Array.from(atob(base64),c=>c.codePointAt(0)??0)
const url=URL.createObjectURL(new Blob([bytes],{type:head.slice(5,head.indexOf(';'))}))
const file=document.createElement('a');file.href=url;file.download='document.pdf';file.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}

export default function Form(props:any){
if(props.a==='createProduct')return <ProductForm close={props.close}/>
return actions[props.a][1].includes('lines')?<DocumentEditor {...props}/>:<StandardForm {...props}/>}
function StandardForm({a,r,i,close}:any){

const offer=a==='createOffer'
const plan=offer||a==='createPlan'||a==='publishPlanVersion'
const first=offer?-1:0
const [source,setSource]=useState('')
const base=offer?db[10].find(x=>x.État==='Actif'&&x.Nom+' · '+x.Version===source):r
const cadence=String(base?.Rythme||'').match(/^(?:(\d+)\s+)?(jour|semaine|mois|année)s?$/i)
const unit=cadence?cadence[2][0].toUpperCase()+cadence[2].slice(1).toLowerCase():''
const reviewLabel=offer?'Vérifier l’offre':'Vérifier le plan'
const [step,setStep]=useState(first)
const stages=[...(offer?['Offre']:[]),'Produits','Fonctionnalités','Tarification']
const [title,fields]=actions[a]
// Ce que la fiche donne déjà ne se saisit pas : sans rien d'autre, une seule confirmation.
const given=(f:string)=>!!r&&(f==='key'&&a!=='addFeature'&&a!=='start'||['attemptId','invoiceId','quoteId','offerId','subscriptionId','periodId','planId','stepId','sessionId','productKey'].includes(f.replace('?',''))&&a!=='cancel'&&!(a==='activatePeriod'))
const bare=fields.every(given),[review,R]=useState<Row|undefined>(()=>bare?{v:{},ls:[],ps:[],k:crypto.randomUUID()}:undefined),[error,E]=useState(''),[link,L]=useState(''),[copied,C]=useState(false)
const [products,P]=useState<Row[]>(r?.Produits||[{}]),[partial,B]=useState(''),[object,O]=useState(''),[details,D]=useState(false)
const payable=db[2].find(x=>x.Facture===object)
const plans=db[10].filter(x=>x.État==='Actif').map(x=>x.Nom+' · '+x.Version)
const selects:Row={Genre:['Bien','Service'],Type:['Oui ou non','Maximum en même temps','Quota qui se dépense','Réglage'],Visibilité:['Public','Privé'],Attribution:['Manuelle','Automatique'],Réattribution:['Libre','Fin de période'],'Abonnés actuels':['Conserver la version','Migrer au renouvellement'],'Par place':['Oui','Non'],Rythme:['Jour','Semaine','Mois','Année'],Plan:plans,Workflow:db[16].map(x=>x.Workflow),Partiel:['Libre','Échéances'],Partage:['Par place','Places mises en commun','Par client'],'Remise à zéro':['Jour','Semaine','Mois','Année'],'Moyen de remboursement':['Espèces','Mobile Money','Virement','Autre']}
if(a!=='produceDocument')selects.Version=plans
function input(k:string,required=false,defaultValue:any='',prefix='',kind=''){
const name=prefix+k,opts=selects[k],numeric=['Échéances','Durée','Quantité','Montant','Prix','Prix unitaire','Fréquence','Jours','Taux','Remise','Minimum','Dépassement'].includes(k)||k==='Version'&&!opts
let type=kind||(numeric?'number':['Validité','Échéance'].includes(k)?'date':k==='Fin'?'datetime-local':k==='Adresse de retour'?'url':'text')
const directory=db[1].map(x=>x.Client)
if(k==='Client'&&r&&[11,12].includes(i)&&['setBeneficiaries','removeBeneficiary'].includes(a))return <Label key={name}>Client<Input name={name} readOnly value={r.Client}/></Label>
const invoices=db[2].filter(x=>x.État==='Ouverte').map(x=>x.Facture)
const refs:Row={Émetteur:directory,Client:directory,Bénéficiaire:r&&a==='releaseSeat'?r.Titulaires.map((x:Row)=>x.Bénéficiaire):r&&a==='assignSeat'?directory.filter(name=>!r.Titulaires.some((x:Row)=>x.Bénéficiaire===name)):r&&a==='removeBeneficiary'?db[1].find(x=>x.Client===r.Client)?.Bénéficiaires||[]:directory,Bénéficiaires:directory,Objet:invoices,Facture:invoices,Paiement:unsettled().map(x=>x.Paiement),Produit:db[9].map(x=>x.Clé),Fonctionnalité:db[9].flatMap(x=>x.Fonctionnalités?.map((f:Row)=>f.Clé)||[]),Devise:['XAF','EUR'],Taxes:Object.keys(host.taxes||{}),Plan:plans,Workflow:selects.Workflow,Version:selects.Version,Source:r?.Facture?[r.Facture]:r?.Reçu?[r.Reçu]:r?.Client?sourcesOf(r.Client):[]}

const fieldId=(a==='createSession'?'payment-link':a.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))+'-'+(({Client:'client',Bénéficiaire:'beneficiary',Produit:'product',Fonctionnalité:'feature',Objet:'object',Devise:'currency'} as Record<string,string>)[k]||k.normalize('NFD').replace(/[^a-zA-Z0-9]/g,'').toLowerCase())
if(k==='Clé')return <Label key={name}>{t(k)}{required?' *':''}<Input name={name} data-od-id={fieldId} required={required} defaultValue={defaultValue} onBlur={e=>{e.currentTarget.value=slug(e.currentTarget.value)}}/></Label>
if(refs[k])return <Picker id={prefix?undefined:fieldId} key={name} name={name} label={t(k)} required={required} initial={defaultValue} onPick={k==='Objet'?(value:string|null)=>O(value||''):undefined} items={refs[k]} multiple={['Taxes','Bénéficiaires'].includes(k)} describe={['Client','Bénéficiaire','Bénéficiaires','Émetteur'].includes(k)?(v:string)=>describeClient(v,db,host):undefined}/>
if(type==='date'||type==='datetime-local')return <DatePicker key={name} label={t(k)} name={name} required={required} defaultValue={defaultValue} time={type==='datetime-local'}/>
return <Label key={name} className={k==='Adresse de retour'?'wide':undefined}>{t(k==='Jours'?'Expiration en jours':k==='Taux'?'Remise (%)':k==='Note'&&a==='reject'?'Motif':k)}{required?' *':''}{opts?<NativeSelect name={name} required={required} defaultValue={defaultValue} onChange={e=>{if(k==='Partiel')B(e.target.value)}}><NativeSelectOption value="">—</NativeSelectOption>{opts.map((x:string)=><NativeSelectOption key={x} value={x}>{t(x)}</NativeSelectOption>)}</NativeSelect>:<Input name={name} type={type} required={required} defaultValue={defaultValue} min={numeric?(['Échéances','Durée','Quantité','Fréquence','Jours'].includes(k)?1:0):undefined} step={numeric?(['Échéances','Durée','Quantité','Fréquence','Jours'].includes(k)?1:0.01):undefined} max={k==='Taux'?100:undefined} pattern={k==='Devise'?'[A-Z]{3}':undefined}/>}</Label>}
function group(k:string,data:Row[],set:any,keys:string[],required:boolean){
return <fieldset><legend>{t(k)}</legend>{data.map((x,n)=><div key={n} className="fields">{keys.map(key=>input(key.replace('?',''),!key.endsWith('?')&&required,x[key.replace('?','')]??(key==='Quantité'?1:''),k+n+'|'))}{data.length>1&&<Button variant="ghost" size="portal" type="button" onClick={()=>set(data.slice(0,-1))}>{t('Retirer la dernière ligne')}</Button>}</div>)}<Button variant="ghost" size="portal" type="button" className="secondary" onClick={()=>set([...data,{}])}>{t(k==='Lignes'?'Ajouter une ligne':'Ajouter un produit')}</Button></fieldset>}
function field(raw:string){
let k=raw.replace('?',''),required=k===raw,label=labels[k]
if(a==='cancel'&&k==='subscriptionId')return <CancelChoice key="suite" r={r}/>
if(k==='input')return <>{(host.workflowFields||[{name:'Facture',required:true,type:'text'}]).map((x:Row)=>input(x.name,x.required,'','',x.type))}</>
if(a==='produceDocument'&&k==='type'||a==='start'&&k==='key'||a==='grant'&&k==='key'||k==='workflow'&&r||a==='stop'||k==='key'&&a!=='start'&&r&&a!=='addFeature')return null
if(a==='addFeature'){if(k==='key')return <OneFeature key="feature"/>;if(['name','nameEn','type','unit'].includes(k))return null}
switch(k){
case 'products':return plan?<RightsEditor step={step} offer={offer} key={source||'rights'} initial={base?.Produits||[]} trial={r?.Essai} repli={r?.['Plan de repli']}/>:group('Produits',products,P,['Produit','Fonctionnalité?','Valeur?','Partage?','Remise à zéro?','Dépassement?','Devise?'],required)
case 'durations':return <Durations key={'durations-'+source} initial={base?.Durées}/>
case 'discount':return <fieldset><legend>{t('Remise globale')}</legend>{input('Remise')}{input('Taux')}{input('Libellé')}</fieldset>
case 'seats':return <>{input('Attribution')}{input('Réattribution')}</>
case 'every':if(offer)return <>{input('Fréquence',false,base?.Fréquence??cadence?.[1]??1)}{input('Rythme',false,unit)}</>
return <>{input('Fréquence',required,base?.Fréquence??(required?1:''))}{input('Rythme',required,unit)}</>
case 'price':return <>{input('Prix',required,base?.Prix)}{input('Devise',required,base?.Devise||'XAF')}</>
case 'releaseMoney':return Number(r?.Payé)>0?<Label className="wide"><Checkbox name="releaseMoney" value="oui" required/> {t('Je confirme : les')} {money(r.Payé,r.Devise)} {t('encaissés sur cette facture sont libérés et redeviennent disponibles pour')} {r.Client}.</Label>:null
case 'partial':return <>{input('Partiel')}{payable&&<dl className="wide object-detail">{[['Client',payable.Client],['Total',money(payable.Total,payable.Devise)],['Reste dû',money(payable['Reste dû'],payable.Devise)],['Échéance',payable.Échéance?date(payable.Échéance):'—']].map(([label,value])=><div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>}{partial==='Libre'?input('Minimum'):partial?<Amounts/>:null}</>
}
if(k==='invoiceId'&&!r)return input('Facture',true)
return label?input(label,required,k==='workflow'?db[16][0].Workflow:k==='currency'?r?.Devise||'XAF':k==='quantity'?1:k==='source'?(r?.Facture||r?.Reçu||sourcesOf(r?.Client||'')[0]||''):k==='amountMinor'&&a==='recordRefund'?String(Number(r?.['Trop-perçu']||r?.Disponible||0)||''):k==='key'&&a==='addFeature'?'':r?.[label]??'','',k==='anchorOn'?'date':''):null}
function submit(e:React.FormEvent<HTMLFormElement>){
e.preventDefault();E('')
if(!review){
if(plan){
 const form=e.currentTarget
 if(offer&&step===-1){
  const data=new FormData(form)
  if(!data.get('Client'))return E('Sélectionnez un client.')
  if(!data.get('Validité'))return E('Indiquez une date de validité.')
  if(!base)return E('Sélectionnez un plan de départ.')
  setStep(0);return
 }
 for(const el of form.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input,select')){
  if(el.getClientRects().length && !el.reportValidity())return
 }
 if(!JSON.parse(String(new FormData(form).get('Droits')||'[]')).length)return E('Sélectionnez au moins un produit.')
 if(step<2){setStep(step+1);return}
}
const keyInput=e.currentTarget.querySelector<HTMLInputElement>('input[name="Clé"]')
if(keyInput){
 keyInput.value=slug(keyInput.value)
 if(!keyInput.value)return E(t('Indiquez une clé contenant au moins une lettre ou un chiffre.'))
 if(a==='addFeature'&&r?.Fonctionnalités?.some((f:Row)=>f.Clé===keyInput.value))return E(t('Cette clé de fonctionnalité existe déjà.'))
}
let v:Row={},groups:Row={}
new FormData(e.currentTarget).forEach((x,k)=>{if(!x)return
let [p,l]=k.split('|');if(l)(groups[p]??={})[l]=x;else v[k]=x})
let ls=Object.keys(groups).filter(k=>k.startsWith('Lignes')).map(k=>groups[k]),ps=Object.keys(groups).filter(k=>k.startsWith('Produits')).map(k=>groups[k])
if(v.Droits!=null){ps=JSON.parse(v.Droits);delete v.Droits}
if(v.Essai)v.Essai=JSON.parse(v.Essai)
const durations=Object.keys(groups).filter(k=>k.startsWith('Durées')).map(k=>groups[k])
if(durations.length)v.Durées=durations
if(offer&&base){
 v.Prix??=base.Prix
 v.Devise??=base.Devise
 v.Fréquence??=base.Fréquence??cadence?.[1]??1
 v.Rythme??=unit
}
if(plan&&v.Prix!=null)v.Prix=Number(v.Prix)
if([v,...ls].some(x=>x.Remise&&x.Taux))return E(t('Choisissez une remise fixe ou un taux.'))
if(v.Devise==='XAF'&&[v,...ls].some(x=>['Montant','Prix','Prix unitaire','Remise'].some(k=>x[k]&&!Number.isInteger(+x[k]))))return E(t('Les montants en XAF doivent être entiers.'))
if(groups.issuer)v['Coordonnées émetteur']=groups.issuer
if(groups.recipient)v['Coordonnées destinataire']=groups.recipient
document.querySelector(".form-body")?.scrollTo(0,0);R({v,ls,ps,k:crypto.randomUUID()});return}
execute(a,i,r,review.v,review.ls,review.k,review.ps).then(result=>{
if(result.url?.startsWith('data:')){save(result.url);close();return}
if(result.url){L(result.url);return}
close();go(result.target,result.row)
}).catch((err:Error)=>E(err.message))}
const ordered=order(a,fields)
let controls=plan?[]:ordered.map(field)
const back=()=>{E('');if(review&&!bare)R(undefined);else if(plan&&step>first)setStep(step-1);else close()}
React.useLayoutEffect(()=>{
 if(!plan)return
 const heading=document.querySelector<HTMLElement>('.plan-heading')
 heading?.closest('.form-body')?.scrollTo(0,0)
 heading?.focus({preventScroll:true})
},[step,review,plan])
const renderGroup=(keys:string[])=>ordered.filter(x=>keys.includes(x.replace('?',''))).map(x=><React.Fragment key={x}>{field(x)}</React.Fragment>)
const footerNode=<>{error&&<p role="alert" className="error">{error}</p>}{!link&&<footer data-od-id={a==='publishPlanVersion'?'plan-version-actions':'form-actions'}><Button variant="ghost" size="portal" type="button"  className="secondary" onClick={back}>{t(review&&!bare||plan&&step>first?'Retour':'Annuler')}</Button><Button variant="ghost" size="portal" type="submit" className="primary">{t(review?'Confirmer':plan&&step===2?reviewLabel:'Continuer')}</Button></footer>}</>
return <AppDialog open noValidate={plan} className={plan?"plan-dialog":undefined} onClose={close} title={t(title)} onSubmit={submit} footer={footerNode}>
{link?<div className="review"><p>{t('Ce lien ne sera plus affiché après fermeture.')}</p><p>{link}</p><Button variant="ghost" size="portal" className="primary" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(link);C(true)}catch{E(t('Sélectionnez le lien pour le copier.'))}}}>{t(copied?'Copié':'Copier le lien')}</Button></div>:<>
{r&&<div className="review">{[Object.values(r)[0],r.Référence,r.Montant&&new Intl.NumberFormat('fr').format(r.Montant)+' '+r.Devise].filter(Boolean).join(' · ')}</div>}
{plan?<div className="plan-flow" hidden={!!review} data-od-id={offer?'offer-creation':'plan-creation'}>
 <ol className="plan-steps" aria-label="Étapes de configuration">{stages.map((name,n)=><li key={name} aria-current={step-first===n?'step':undefined} data-done={n<step-first}><span>{n+1}</span>{name}</li>)}</ol>
 <h3 className="plan-heading" tabIndex={-1}>{step===-1?'Définir l’offre':[offer?'Composer l’offre':'Composer le plan','Configurer les fonctionnalités','Définir le tarif'][step]}</h3>
 {offer?<div hidden={step!==-1} data-od-id="offer-details">
  <div className="fields">
   {renderGroup(['subscriber','validUntil'])}
   <div className="wide"><Picker id="offer-source" name="Plan" label="Plan de départ" items={plans} required onPick={(value:string|null)=>setSource(value||'')}
    describe={(value:string)=>{const item=db[10].find(x=>x.Nom+' · '+x.Version===value);return item?money(item.Prix,item.Devise):''}}/></div>
   <p className="wide plan-hint">Le plan de départ préremplit les produits, les fonctionnalités et le tarif. Vous pourrez les modifier pour cette offre.</p>
   <Label className="wide">Nom de l’offre (facultatif)<Input name="Nom"/></Label>
  </div>
 </div>:<div hidden={step!==0}><div className="fields">{renderGroup(['name','visibility'])}</div></div>}
 <div key={'pricing-'+source} hidden={step!==2}>
  <div className="fields">{renderGroup(['price'])}{renderGroup(['every'])}</div>
  {renderGroup(['durations'])}
  {ordered.some(x=>/^(per|seats|existingSubscribers)/.test(x))&&<section className="plan-extra"><h4>{a==='createPlan'?'Gestion des places':'Abonnements en cours'}</h4><div className="fields">{renderGroup(['per','seats','existingSubscribers'])}</div></section>}
 </div>
 {field('products')}
</div>:<div style={review?{display:'none'}:{}} className="fields">{controls.map((x,j)=><React.Fragment key={j}>{x}</React.Fragment>)}{!controls.some(Boolean)&&<p className="wide">{t('Confirmer cette opération sur la fiche sélectionnée ?')}</p>}</div>}
{review&&plan&&<div className="plan-review" data-od-id={offer?'offer-review':'plan-review'}>
 <h3 className="plan-heading" tabIndex={-1}>{reviewLabel}</h3>
 <Details r={withoutRights(review.v)}/>
 <ProductRights rows={review.ps}/>
 {review.v.Essai&&<TrialBlock r={review.v} rows={review.ps}/>}
</div>}
{review&&!plan&&<div className="review"><p>{t(a==='confirm'?'Le paiement sera marqué comme réussi.':a==='reject'?'Le paiement sera rejeté et le motif conservé.':'Action à confirmer')}{' · '}{t(title)}</p><Details r={{...review.v,...(review.ls.length?{Lignes:review.ls}:{}),...(review.ps.length?{Produits:review.ps}:{})}}/></div>}
</>}
</AppDialog>}