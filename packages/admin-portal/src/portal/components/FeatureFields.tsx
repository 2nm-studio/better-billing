import {useState,type ReactNode} from 'react'
import {acceptsUnit,slug} from '../lib/catalogFields'
import {Input} from './ui/input'
import {Label} from './ui/label'
import {NativeSelect,NativeSelectOption} from './ui/native-select'
import {featureTypes} from './Entitlements'
import {t} from '../data/model'
import './feature-fields.css'

export const noFeature={Type:'',Nom:'','Nom anglais':'',Clé:'',Unité:'',cléSaisie:false}
export type Feature=typeof noFeature

// La clé suit le nom tant qu'elle n'a pas été saisie à la main ; vidée, elle le suit de nouveau.
const named=(f:Feature,Nom:string):Feature=>({...f,Nom,Clé:f.cléSaisie?f.Clé:slug(Nom)})
const rekeyed=(f:Feature,typed:string):Feature=>{const Clé=slug(typed);return {...f,Clé:Clé||slug(f.Nom),cléSaisie:!!Clé&&f.cléSaisie}}

export function FeatureFields({value:f,onChange,legend,action,id,locked=false}:{value:Feature,onChange:(f:Feature)=>void,legend:string,action?:ReactNode,id:string,locked?:boolean}){
 const hint=featureTypes.find(x=>x.type===f.Type)?.hint
 return <fieldset className="feature-set" data-od-id={'feature-'+id}>
  <legend>{legend}</legend>
  {action}
  <Label className="wide">{t('Type')} *<NativeSelect name="Type" required disabled={locked} value={f.Type} onChange={e=>onChange({...f,Type:e.target.value,Unité:acceptsUnit(e.target.value)?f.Unité:''})}>
   <NativeSelectOption value="" disabled>{t('Choisir un type')}</NativeSelectOption>
   {featureTypes.map(x=><NativeSelectOption key={x.id} value={x.type}>{t(x.type)}</NativeSelectOption>)}
  </NativeSelect>{hint&&<small>{t(hint)}</small>}</Label>
  <Label>{t('Nom')}<Input name="Nom" value={f.Nom} onChange={e=>onChange(named(f,e.target.value))}/></Label>
  <Label>{t('Nom anglais')}<Input name="Nom anglais" placeholder={f.Nom} value={f['Nom anglais']} onChange={e=>onChange({...f,'Nom anglais':e.target.value})}/></Label>
  <Label className={acceptsUnit(f.Type)?undefined:'wide'}>{t('Clé')} *<Input name="Clé" required disabled={locked} value={f.Clé} onChange={e=>onChange({...f,Clé:e.target.value,cléSaisie:true})} onBlur={e=>onChange(rekeyed(f,e.target.value))}/></Label>
  {acceptsUnit(f.Type)&&<Label>{t('Unité')}<Input name="Unité" value={f.Unité} onChange={e=>onChange({...f,Unité:e.target.value})}/></Label>}
 </fieldset>
}

/** L'ajout d'une seule fonctionnalité à un produit existant. */
export function OneFeature(){
 const [feature,set]=useState<Feature>(noFeature)
 return <FeatureFields id="add" legend={t('Fonctionnalité')} value={feature} onChange={set}/>
}
