import {Label} from '@/components/ui/label'
import {Input} from '@/components/ui/input'
import {Checkbox} from '@/components/ui/checkbox'
import {NativeSelect,NativeSelectOption} from '@/components/ui/native-select'
import {Button} from '@/components/ui/button'
import React,{useRef,useState,useEffect} from 'react'
import {Check,Copy,Plus,Trash2,X,ChevronDown,ArrowRight,AlertCircle} from 'lucide-react'
import {actions,db,host,money,options,Row,t,date} from '../data/model'
import {execute,totals} from '../data/execute'
import {missingDetails} from '../data/directory'
import {go} from '../screens/Views'
import {Picker} from './Picker'
import {DatePicker} from './DatePicker'
import {AppDialog} from './AppDialog'
import './document-editor.css'

const fields=['Nom','E-mail','Téléphone','Identifiant fiscal','Adresse']
function snapshot(name:string,initial?:Row){
const source=initial||db[1].find(x=>x.Client===name)||{}
return Object.fromEntries(fields.map(k=>[k,source[k]||(k==='Nom'?name.replace(/[\u2062\u2063]/g,''):'')]))
}
const directory=db[1].map(x=>x.Client)
const codes=Object.keys(host.taxes||{})
function describe(name:string){
 const x=db[1].find(x=>x.Client===name)
 return x?[x.Libellé||x.Genre,x.Identifiant].join(' · '):''
}
function compact(x:Row){return Object.fromEntries(Object.entries(x).filter(([,v])=>v!==''&&v!=null))}
export default function DocumentEditor({a,i,r,close}:any){
const correction=['issueCreditNote','issueDebitNote'].includes(a),quote=i===3
const seq=useRef(0)
const [invoice,select]=useState<Row|undefined>(r),[review,show]=useState(false),[error,report]=useState('')
const [open,toggle]=useState(''),[lineOpen,expand]=useState<number>(),[release,setRelease]=useState(false)
const paid=a==='replace'&&Number(r?.Payé)>0
const currency=r?.Devise||'XAF',recipient=r?.Client||'',issuer=r?.Émetteur||host.name||'Better Billing'
const [v,set]=useState<Row>({Client:recipient,Émetteur:issuer,Devise:currency,Échéance:r?.Échéance,Validité:r?.Validité,Remise:r?.Remise,Taux:r?.Taux,Libellé:r?.Libellé,Taxes:r?.CodesTaxes,Contexte:r?.Contexte})
const [contacts,put]=useState<Row>({Client:snapshot(recipient,r?.Destinataire),Émetteur:snapshot(issuer,r?.['Coordonnées émetteur'])})
const [lines,update]=useState<Row[]>(()=>((!correction&&r?.Lignes?.length)?r.Lignes:[{}]).map((x:Row,n:number)=>({Quantité:1,...x,id:n})))
const unit=correction?invoice?.Devise||currency:v.Devise
const due=quote?'Validité':'Échéance',title=t(actions[a][0])
const invoices=db[2].filter(x=>options(2,x).includes(a))
useEffect(()=>{seq.current=lines.length},[])
function change(k:string,value:any){
 set(old=>({...old,[k]:value}))
 if(k==='Client'||k==='Émetteur')put(old=>({...old,[k]:snapshot(value||'')}))
}
function patch(id:number,values:Row){update(old=>old.map(x=>x.id===id?{...x,...values}:x))}
function insert(n:number,copy=false){
 const id=seq.current++
 update(old=>[...old.slice(0,n+1),{...(copy?old[n]:{Quantité:1}),id},...old.slice(n+1)])
 requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('#desc-'+id)?.focus())
}
function input(x:Row,k:string,n:number){
 const text=k==='Description',qty=k==='Quantité'
 return <Label><span>{k}</span><Input id={text?'desc-'+x.id:undefined} data-od-id={'line-'+x.id+'-'+(text?'description':qty?'quantity':'price')} type={text?'text':'number'} aria-label={k+' · ligne '+(n+1)} required min={text?undefined:qty?1:0} step={text?undefined:qty||unit==='XAF'?1:0.01} placeholder={text?'Produit ou prestation':'0'} value={x[k]??''} onChange={e=>patch(x.id,{[k]:e.target.value})} onKeyDown={e=>{
 if(e.key!=='Enter'||e.nativeEvent.isComposing)return
 e.preventDefault()
 if(!e.currentTarget.reportValidity())return
 if(text||qty)e.currentTarget.closest('.entry')?.querySelectorAll<HTMLInputElement>('input')[text?1:2]?.focus()
 else if(n===lines.length-1)insert(n)
 else document.querySelector<HTMLInputElement>('#desc-'+lines[n+1].id)?.focus()
 }}/></Label>
}
function extras(x:Row,apply:(changes:Row)=>void){
 const rate=x.Taux!=null
 return <div className="extra-fields"><Label>Remise<NativeSelect value={rate?'rate':'fixed'} onChange={e=>apply({Taux:e.target.value==='rate'?'':undefined,Remise:undefined})}><NativeSelectOption value="fixed">Montant ({unit})</NativeSelectOption><NativeSelectOption value="rate">Pourcentage</NativeSelectOption></NativeSelect></Label>
 <Label>{rate?'Taux (%)':'Montant'}<Input type="number" min="0" max={rate?100:undefined} step={rate||unit!=='XAF'?0.01:1} value={x[rate?'Taux':'Remise']??''} onChange={e=>apply({[rate?'Taux':'Remise']:e.target.value})}/></Label>
 <Label>Libellé<Input value={x.Libellé||''} onChange={e=>apply({Libellé:e.target.value})}/></Label>
 {codes.length>0&&<Picker name="tax" label="Taxes" items={codes} initial={x.Taxes} multiple onPick={(items:string[])=>apply({Taxes:items.join(',')})}/>}</div>
}
const ls=lines.map(({id,Total,...x})=>compact({...x,Description:x.Description?.trim()}))
const values:Row=correction?{Motif:v.Motif?.trim()}:compact({...v,'Coordonnées destinataire':compact(contacts.Client),'Coordonnées émetteur':compact(contacts.Émetteur),releaseMoney:paid&&release?'oui':undefined})
const genre=db[1].find(x=>x.Client===v.Client)?.Genre
const gaps=!correction&&v.Client?missingDetails({...contacts.Client,Genre:genre},host):[]
let bill:Row={},warning=''
try{bill=totals(ls.map(x=>({...x,'Prix unitaire':x['Prix unitaire']||0,Quantité:x.Quantité||0})),values,unit)}catch(e:any){warning=e.message}
function submit(e:React.FormEvent){
 e.preventDefault();report('')
 if(warning)return
 if(paid&&!release)return report('Confirmez la libération de l’argent encaissé avant de remplacer cette facture.')
 if(correction&&(!invoice||!values.Motif))return report('Sélectionnez la facture et précisez le motif.')
 if(!correction&&!v.Client)return report('Choisissez un destinataire.')
 if(ls.some(x=>!x.Quantité||!x.Description||!x['Prix unitaire']&&x['Prix unitaire']!==0))return report('Complétez la description et le prix de chaque ligne.')
 if(unit==='XAF'&&[values,...ls].some(x=>['Prix unitaire','Remise'].some(k=>x[k]&&!Number.isInteger(+x[k]))))return report('Les montants en XAF doivent être entiers.')
 if(!review){show(true);document.querySelector('.form-body')?.scrollTo(0,0);return}
 execute(a,correction?2:i,correction?invoice:r,values,ls,crypto.randomUUID()).then(result=>{close();go(result.target,result.row)}).catch((e:Error)=>report(e.message))
}
function party(k:string){return <Picker name={k} label={k==='Client'?'Destinataire':'Émetteur'} items={directory} required={k==='Client'} describe={describe} initial={v[k]} onPick={(name:string)=>change(k,name)}/>}
const footerNode=<>{(error||warning)&&<p role="alert" className="error">{warning||error}</p>}
<footer><div aria-live="polite">Total <b>{bill.Lignes?money(bill.Total,unit):'—'}</b></div><Button variant="ghost" size="portal" className="secondary" type="button" onClick={()=>{report('');review?show(false):close()}}>{review?'Modifier':'Annuler'}</Button><Button variant="ghost" size="portal" type="submit" className="primary" disabled={!!warning}>{review?'Confirmer':'Vérifier'}{review?<Check/>:<ArrowRight/>}</Button></footer></>
return <AppDialog open onClose={close} title={review?'Vérifier le document':title} onSubmit={submit} className="doc-editor" data-od-id="document-editor" footer={footerNode}>
<div hidden={review}>
{correction?<div className="doc-meta correction">{r?<div>Facture <b>{r.Facture}</b></div>:<Picker name="invoice" label="Facture à corriger" items={invoices.map(x=>x.Facture)} required describe={(id:string)=>invoices.find(x=>x.Facture===id)?.Client} onPick={(id:string)=>select(invoices.find(x=>x.Facture===id))}/>}
<Label>Motif *<Input required value={v.Motif||''} onChange={e=>change('Motif',e.target.value)}/></Label>
{invoice&&<p>{invoice.Client} · Facture de {money(invoice.Total,unit)}</p>}</div>:<div className="doc-meta">{party('Client')}<DatePicker label={quote?'Valable jusqu’au':'Échéance'} value={v[due]||''} onChange={x=>change(due,x)}/>
<Label>Devise<NativeSelect value={unit} onChange={e=>change('Devise',e.target.value)}>{[...new Set([currency,'XAF','EUR'])].map(c=><NativeSelectOption key={c}>{c}</NativeSelectOption>)}</NativeSelect></Label></div>}
<div className="line-labels"><span>Description</span><span>Quantité</span><span>Prix unitaire</span><span>Montant</span><span>Actions</span></div>
{lines.map((x,n)=><div className="doc-line" key={x.id} data-od-id={'document-line-'+x.id}>
<div className="entry">{['Description','Quantité','Prix unitaire'].map(k=><React.Fragment key={k}>{input(x,k,n)}</React.Fragment>)}<strong>{bill.Lignes?money(bill.Lignes[n].Total,unit):'—'}</strong>
<div className="row-actions"><Button variant="ghost" size="portal" type="button" title="Dupliquer la ligne" aria-label={'Dupliquer la ligne '+(n+1)} onClick={()=>insert(n,true)}><Copy/></Button><Button variant="ghost" size="portal" type="button" title="Supprimer la ligne" aria-label={'Supprimer la ligne '+(n+1)} disabled={lines.length===1} onClick={()=>{update(lines.filter(l=>l.id!==x.id));if(lineOpen===x.id)expand(undefined)}}><Trash2/></Button></div></div>
<div className="line-tools"><Button variant="ghost" size="portal" className="link" type="button" aria-expanded={lineOpen===x.id} aria-controls={'line-more-'+x.id} onClick={()=>expand(lineOpen===x.id?undefined:x.id)}>{lineOpen===x.id?'Masquer les options':'Remise, taxes et libellé'}<ChevronDown/></Button></div>
{lineOpen===x.id&&<div className="line-more" id={'line-more-'+x.id} role="region" aria-label={'Options de la ligne '+(n+1)}><h3>Options de la ligne {n+1}</h3>{extras(x,values=>patch(x.id,values))}<Label>Source<Input value={x.Source||''} onChange={e=>patch(x.id,{Source:e.target.value})}/></Label></div>}</div>)}
<Button variant="ghost" size="portal" type="button" className="link add-line" data-od-id="add-line" onClick={()=>insert(lines.length-1)}><Plus/>Ajouter une ligne</Button>
{!correction&&<><div className="doc-links">{[['discount',codes.length?'Remise et taxes':'Remise globale'],['contacts','Coordonnées'],['context','Contexte']].map(([id,label])=><Button variant="ghost" size="portal" className="link" type="button" key={id} aria-expanded={open===id} onClick={()=>toggle(open===id?'':id)}>{label}<ChevronDown/></Button>)}</div>
{open==='discount'&&extras(v,values=>set({...v,...values}))}
{open==='context'&&<Label>Contexte<Input value={v.Contexte||''} onChange={e=>change('Contexte',e.target.value)}/></Label>}
{open==='contacts'&&<div className="doc-parties">{['Client','Émetteur'].map(k=><div key={k}>{k==='Émetteur'?party(k):<b>{v.Client||'Destinataire'}</b>}{fields.map(f=><Label key={f}>{f}<Input name={(k==='Client'?'recipient':'issuer')+'|'+f} value={contacts[k][f]} onChange={e=>put({...contacts,[k]:{...contacts[k],[f]:e.target.value}})}/></Label>)}</div>)}</div>}</>}
</div>
{review&&<div className="doc-review"><h2>{title}</h2><p>{correction?invoice?.Facture+' · '+invoice?.Client+' · '+v.Motif:v.Client+(v[due]?' · '+due+' '+date(v[due]):'')}</p>
{bill.Lignes?.map((x:Row,n:number)=><div key={n}><span>{x.Description}<em>{x.Quantité} × {money(+x['Prix unitaire'],unit)}</em></span><b>{money(x.Total,unit)}</b></div>)}</div>}
{review&&gaps.length>0&&<p className="notice" role="status"><AlertCircle aria-hidden="true"/><span>{t('Destinataire incomplet')} : {gaps.join(', ')}. {a==='createDraft'||a==='updateDraft'||a==='replace'?t('Le brouillon reste enregistrable ; l’émission de la facture sera refusée tant que ces champs manquent.'):t('Le devis reste enregistrable ; ces champs restent à compléter.')}</span></p>}
{review&&paid&&<Label className="wide release"><Checkbox checked={release} onCheckedChange={checked=>setRelease(checked)}/> <span>{t('Je confirme : les')} {money(r.Payé,unit)} {t('encaissés sur cette facture sont libérés et redeviennent disponibles pour')} {r.Client}, {t('puis appliqués à la nouvelle facture dans la limite de son total.')}</span></Label>}
{bill.Lignes&&<div className="doc-sums">{[['Brut','Sous-total'],['Remises','Remises'],['Taxes','Taxes']].map(([key,label])=><div key={key}><span>{label}</span><b>{money((key==='Remises'?-1:1)*bill[key],unit)}</b></div>)}</div>}

</AppDialog>}
