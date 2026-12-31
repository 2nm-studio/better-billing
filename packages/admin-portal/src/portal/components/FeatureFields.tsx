import {useState,type ReactNode} from 'react'
import {acceptsUnit,slug} from '../lib/catalogFields'
import {Input} from './ui/input'
import {Label} from './ui/label'
import {featureTypes,TypeIcon} from './Entitlements'
import {t} from '../data/model'
import './feature-fields.css'

export const noFeature={Type:'',Nom:'','Nom anglais':'',Clé:'',Unité:'',cléSaisie:false}
export type Feature=typeof noFeature

// La clé suit le nom tant qu'elle n'a pas été saisie à la main ; vidée, elle le suit de nouveau.
const named=(f:Feature,Nom:string):Feature=>({...f,Nom,Clé:f.cléSaisie?f.Clé:slug(Nom)})
const rekeyed=(f:Feature,typed:string):Feature=>{const Clé=slug(typed);return {...f,Clé:Clé||slug(f.Nom),cléSaisie:!!Clé&&f.cléSaisie}}

export function FeatureFields({value:f,onChange,legend,action,id,locked=false}:{value:Feature,onChange:(f:Feature)=>void,legend:string,action?:ReactNode,id:string,locked?:boolean}){
 return <fieldset className="feature-set" data-od-id={'feature-'+id}>
  <legend>{legend}</legend>
  {action}
  {locked
   ?<p className="wide feature-kind"><TypeIcon type={f.Type}/>{t(f.Type)}</p>
   :<div className="wide type-cards" role="radiogroup" aria-label={t('Que voulez-vous vendre ?')}>
    <span className="question">{t('Que voulez-vous vendre ?')}</span>
    {featureTypes.map(x=><label key={x.id} className="type-card">
     <input type="radio" required name={id==='add'?'Type':'type-'+id} value={x.type} checked={f.Type===x.type} onChange={()=>onChange({...f,Type:x.type,Unité:acceptsUnit(x.type)?f.Unité:''})}/>
     <TypeIcon type={x.type}/>
     <span><b>{t(x.type)}</b><small>{t(x.hint)}</small></span>
    </label>)}
   </div>}
  <Label className={acceptsUnit(f.Type)?undefined:'wide'}>{t('Nom')}<Input name="Nom" value={f.Nom} onChange={e=>onChange(named(f,e.target.value))}/></Label>
  {acceptsUnit(f.Type)&&<Label>{t('Compté en')}<Input name="Unité" placeholder={t('bulletin, personne, Go…')} value={f.Unité} onChange={e=>onChange({...f,Unité:e.target.value})}/></Label>}
  {/* Un champ replié et vide s'ouvre au lieu de bloquer l'envoi sans rien dire. */}
  <details className="wide more" open={locked||undefined} onInvalidCapture={e=>{e.currentTarget.open=true}}>
   <summary>{t('Plus d’options')}</summary>
   <Label>{t('Nom anglais')}<Input name="Nom anglais" placeholder={f.Nom} value={f['Nom anglais']} onChange={e=>onChange({...f,'Nom anglais':e.target.value})}/></Label>
   <Label>{t('Clé')} *<Input name="Clé" required disabled={locked} value={f.Clé} onChange={e=>onChange({...f,Clé:e.target.value,cléSaisie:true})} onBlur={e=>onChange(rekeyed(f,e.target.value))}/></Label>
  </details>
 </fieldset>
}

/** L'ajout d'une seule fonctionnalité à un produit existant. */
export function OneFeature(){
 const [feature,set]=useState<Feature>(noFeature)
 return <FeatureFields id="add" legend={t('Fonctionnalité')} value={feature} onChange={set}/>
}
