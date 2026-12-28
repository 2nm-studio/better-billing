import {useState,type FormEvent} from 'react'
import {Pencil} from 'lucide-react'
import {AppDialog} from './AppDialog'
import {FeatureFields,noFeature,type Feature} from './FeatureFields'
import {Button} from './ui/button'
import {execute} from '../data/execute'
import {t,type Row} from '../data/model'

/** Le nom et l'unité d'une fonctionnalité existante ; sa clé et son type sont fixés. */
export function FeatureEditor({product,feature}:{product:Row,feature:Row}){
 const [value,set]=useState<Feature|null>(null)
 const [error,setError]=useState('')
 const close=()=>{set(null);setError('')}
 function open(){
  set({...noFeature,Type:feature.Type,Clé:feature.Clé,cléSaisie:true,Nom:feature.Nom||'','Nom anglais':feature['Nom anglais']||'',Unité:feature.Unité||''})
 }
 function save(e:FormEvent){
  e.preventDefault()
  execute('updateFeature',9,product,value!,[],crypto.randomUUID()).then(close).catch((err:Error)=>setError(err.message))
 }
 const footer=<>{error&&<p role="alert" className="error">{t(error)}</p>}
  <footer><Button variant="ghost" size="portal" className="secondary" type="button" onClick={close}>{t('Annuler')}</Button>
  <Button variant="ghost" size="portal" className="primary" type="submit">{t('Enregistrer')}</Button></footer></>
 return <>
  <Button type="button" variant="ghost" size="icon" aria-label={t('Modifier')+' '+(feature.Nom||feature.Clé)} onClick={open}><Pencil/></Button>
  {value&&<AppDialog open title={t('Modifier une fonctionnalité')} onClose={close} onSubmit={save} footer={footer}>
   <FeatureFields id="edit" locked legend={t('Fonctionnalité')} value={value} onChange={set}/>
  </AppDialog>}
 </>
}
