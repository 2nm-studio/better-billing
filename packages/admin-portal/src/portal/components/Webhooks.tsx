import {useState,type FormEvent} from 'react'
import {Copy} from 'lucide-react'
import {AppDialog} from './AppDialog'
import {Button} from './ui/button'
import {Checkbox} from './ui/checkbox'
import {Input} from './ui/input'
import {Label} from './ui/label'
import {State} from '../screens/Views'
import {execute} from '../data/execute'
import {db,host,t,type Row} from '../data/model'
import './webhooks.css'

/** Les adresses viennent du code : on les copie chez le prestataire. */
export function Addresses(){
 const [copied,set]=useState('')
 const rows=db[20]
 if(!rows.length)return <State s="vide" title="Aucune adresse de réception" hint="Branchez un prestataire sur le plugin webhooks."/>
 const copy=(url:string)=>navigator.clipboard.writeText(url).then(()=>set(url))
 return <section className="box addresses">
  <p>{t('Collez chaque adresse chez le prestataire correspondant.')}</p>
  <ul>{rows.map((r:Row)=><li key={r.Adresse}><span><b>{r.Prestataire}</b><code>{r.Adresse}</code>
    {!r.Adresse.startsWith('http')&&<small>{t('Chemin seul : réglez publicUrl pour obtenir l’adresse complète.')}</small>}</span>
   <Button type="button" variant="ghost" size="portal" className="secondary" onClick={()=>copy(r.Adresse)}><Copy/>{t(copied===r.Adresse?'Copiée':'Copier')}</Button></li>)}</ul>
 </section>
}

/** Ajouter ou modifier une destination ; son secret de signature reste dans l'application. */
export function DestinationForm({a,r,close}:{a:string,r?:Row,close:()=>void}){
 const edit=a==='updateDestination'
 const [url,setUrl]=useState<string>(edit?r!.Adresse:'')
 const [chosen,setChosen]=useState<string[]>(edit?r!._.events:[])
 const [error,setError]=useState('')
 function save(e:FormEvent){
  e.preventDefault()
  if(!chosen.length)return setError('Choisissez au moins un événement.')
  execute(a,21,edit?r!:{},{Adresse:url,Événements:chosen},[],crypto.randomUUID()).then(close).catch((err:Error)=>setError(err.message))
 }
 const footer=<>{error&&<p role="alert" className="error">{t(error)}</p>}
  <footer><Button variant="ghost" size="portal" className="secondary" type="button" onClick={close}>{t('Annuler')}</Button>
  <Button variant="ghost" size="portal" className="primary" type="submit">{t('Enregistrer')}</Button></footer></>
 return <AppDialog open title={t(edit?'Modifier la destination':'Ajouter une destination')} onClose={close} onSubmit={save} footer={footer}>
  <div className="destination-fields">
   <Label htmlFor="destination-url">{t('Adresse')}</Label>
   <Input id="destination-url" type="url" required pattern="https://.*" placeholder="https://" value={url} onChange={e=>setUrl(e.target.value)}/>
   <fieldset><legend>{t('Événements')}</legend>{(host.eventTypes||[]).map((event:Row)=><Label key={event.type}>
     <Checkbox checked={chosen.includes(event.type)} onCheckedChange={on=>setChosen(on?[...chosen,event.type]:chosen.filter(x=>x!==event.type))}/>{t(event.title)}
    </Label>)}</fieldset>
   <p className="hint">{t('Le secret de signature ne se règle pas ici : votre application le fournit à webhooks({ secret }).')}</p>
  </div>
 </AppDialog>
}
