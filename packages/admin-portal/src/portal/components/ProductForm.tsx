import {slug,acceptsUnit} from '../lib/catalogFields'
import {useLayoutEffect,useRef,useState,type FormEvent} from 'react'
import {Plus,Trash2} from 'lucide-react'
import {AppDialog} from './AppDialog'
import {Button} from './ui/button'
import {Input} from './ui/input'
import {Label} from './ui/label'
import {NativeSelect,NativeSelectOption} from './ui/native-select'
import {CatalogFeatures,featureTypes} from './Entitlements'
import {can,db,t} from '../data/model'
import {execute} from '../data/execute'
import {Details,go} from '../screens/Views'
import './product-form.css'

const stages=['Produit','Fonctionnalités','Récapitulatif']
const blank=(id:number)=>({id,Clé:'',Nom:'','Nom anglais':'',Type:'',Unité:''})
export function ProductForm({close}:{close:()=>void}){
 const [step,setStep]=useState(0)
 const [product,setProduct]=useState({Nom:'',Genre:'',Clé:''})
 const [manualKey,setManualKey]=useState(false)
 const editable=can('addFeature')
 const [rows,setRows]=useState(()=>editable?[blank(0)]:[])
 const nextId=useRef(1)
 const heading=useRef<HTMLHeadingElement>(null)
 const [error,setError]=useState('')
 const info={Nom:product.Nom.trim(),Genre:product.Genre,Clé:slug(product.Clé)}
 const features=rows.map(f=>({Clé:slug(f.Clé),Type:f.Type,...(f.Nom.trim()?{Nom:f.Nom.trim()}:{}),...(f['Nom anglais'].trim()?{'Nom anglais':f['Nom anglais'].trim()}:{}),...(acceptsUnit(f.Type)&&f.Unité.trim()?{Unité:f.Unité.trim()}:{})}))
 function move(n:number){setError('');setStep(n)}
 useLayoutEffect(()=>{
  heading.current?.closest('.form-body')?.scrollTo(0,0)
  heading.current?.focus({preventScroll:true})
 },[step])
 function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(step===0){
   if(!info.Nom||!info.Clé||!info.Genre)return setError('Renseignez le nom, le genre et la clé du produit.')
   if(db[9].some(p=>p.Clé===info.Clé))return setError('Cette clé de produit existe déjà.')
   return move(1)
  }
  if(step===1){
   const keys=new Set<string>()
   for(const [i,f] of features.entries()){
    if(!f.Clé||!f.Type)return setError('Indiquez la clé et le type de la fonctionnalité n° '+(i+1)+'.')
    if(keys.has(f.Clé))return setError('La clé « '+f.Clé+' » est utilisée plusieurs fois.')
    keys.add(f.Clé)
   }
   return move(2)
  }
  create().catch((err:Error)=>setError(err.message))
 }
 async function create(){
  const result=await execute('createProduct',9,{},info,[],crypto.randomUUID())
  for(const f of features)await execute('addFeature',9,result.row!,f,[],crypto.randomUUID())
  close()
  go(result.target,result.row)
 }
 const footer=<>{error&&<p role="alert" className="error">{t(error)}</p>}
 <footer data-od-id="product-actions">
  <Button data-od-id="product-back" variant="ghost" size="portal" className="secondary" type="button" onClick={()=>step?move(step-1):close()}>{t(step?'Retour':'Annuler')}</Button>
  <Button data-od-id="product-next" variant="ghost" size="portal" className="primary" type="submit">{t(['Continuer','Vérifier le produit','Créer le produit'][step])}</Button>
 </footer></>
 return <AppDialog open noValidate title={t('Créer un produit')} className="plan-dialog" onClose={close} onSubmit={submit} footer={footer}>
 <div className="plan-flow product-flow" data-od-id="product-creation" onChange={()=>setError('')}>
  <ol className="plan-steps" aria-label="Étapes de création">{stages.map((s,i)=><li key={s} data-done={i<step} aria-current={step===i?'step':undefined}><span>{i+1}</span>{t(s)}</li>)}</ol>
  <h3 className="plan-heading" data-od-id="product-heading" ref={heading} tabIndex={-1}>{t(['Informations du produit','Définir les fonctionnalités','Vérifier le produit'][step])}</h3>
  {step===0&&<div className="fields" data-od-id="product-basics">
   <Label className="wide">Nom *<Input data-od-id="product-name" name="Nom" required value={product.Nom} onChange={e=>setProduct({...product,Nom:e.target.value,Clé:manualKey?product.Clé:slug(e.target.value)})}/></Label>
   <Label>Genre *<NativeSelect data-od-id="product-kind" name="Genre" required value={product.Genre} onChange={e=>setProduct({...product,Genre:e.target.value})}>
    <NativeSelectOption value="" disabled>Choisir un genre</NativeSelectOption>
    {['Bien','Service'].map(g=><NativeSelectOption key={g} value={g}>{t(g)}</NativeSelectOption>)}
   </NativeSelect></Label>
   <Label>Clé du produit *<Input data-od-id="product-key" name="Clé" required value={product.Clé} onChange={e=>{setManualKey(true);setProduct({...product,Clé:e.target.value})}} onBlur={e=>{const key=slug(e.target.value);setManualKey(!!key&&manualKey);setProduct({...product,Clé:key||slug(product.Nom)})}}/></Label>
  </div>}
  {step===1&&<section data-od-id="product-features-editor">
   <p className="plan-hint">{editable?'Les quantités et les valeurs seront définies dans chaque plan.':'Vous n’avez pas les droits pour ajouter des fonctionnalités.'}</p>
   {rows.map((f,i)=>{
    function update(patch:Partial<typeof f>){setRows(rows.map(row=>row===f?{...row,...patch}:row))}
    return <div key={f.id} className="fields product-feature" data-od-id={'product-feature-'+f.id}>
     <Label>Clé de la fonctionnalité *<Input required data-od-id={'feature-key-'+f.id} value={f.Clé} onBlur={e=>update({Clé:slug(e.target.value)})} onChange={e=>update({Clé:e.target.value})}/></Label>
     <Label>Nom (facultatif)<Input data-od-id={'feature-name-'+f.id} value={f.Nom} onChange={e=>update({Nom:e.target.value})}/></Label>
     <Label>Nom anglais (facultatif)<Input data-od-id={'feature-name-en-'+f.id} value={f['Nom anglais']} onChange={e=>update({'Nom anglais':e.target.value})}/></Label>
     <Label>Type *<NativeSelect required data-od-id={'feature-type-'+f.id} value={f.Type} onChange={e=>update({Type:e.target.value,Unité:acceptsUnit(e.target.value)?f.Unité:""})}>
      <NativeSelectOption value="" disabled>Choisir un type</NativeSelectOption>
      {featureTypes.map(x=><NativeSelectOption key={x.id} value={x.type}>{t(x.type)}</NativeSelectOption>)}
     </NativeSelect></Label>
     <Label>Unité (facultatif)<Input data-od-id={'feature-unit-'+f.id} disabled={!acceptsUnit(f.Type)} value={f.Unité} onChange={e=>update({Unité:e.target.value})}/></Label>
     <Button type="button" variant="ghost" size="icon" aria-label={'Retirer la fonctionnalité '+(i+1)} data-od-id={'remove-feature-'+f.id} onClick={()=>{setRows(rows.filter(x=>x!==f));setError('')}}><Trash2/></Button>
     {f.Type&&<small>{t(featureTypes.find(x=>x.type===f.Type)!.hint)}</small>}
    </div>
   })}
   {editable&&<Button variant="ghost" size="portal" className="secondary" type="button" data-od-id="add-product-feature" onClick={()=>{setRows([...rows,blank(nextId.current++)]);setError('')}}><Plus/>Ajouter une fonctionnalité</Button>}
  </section>}
  {step===2&&<div className="plan-review" data-od-id="product-review">
   <Details r={info}/><CatalogFeatures features={features}/>
   <p className="plan-hint">Le produit sera créé en brouillon.</p>
  </div>}
 </div></AppDialog>
}
