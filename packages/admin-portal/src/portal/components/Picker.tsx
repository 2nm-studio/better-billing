import {Label} from '@/components/ui/label'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import React,{useState} from 'react'
import {Combobox, ComboboxInput, ComboboxList, ComboboxItem, ComboboxContent,
 ComboboxEmpty, ComboboxChips, ComboboxChip, ComboboxChipsInput, useComboboxAnchor} from './ui/combobox'
import {fuzzyMatch} from '../lib/fuzzy'
import './picker.css'

export function Picker({id,name,label,items,required,initial,multiple=false,onPick,describe}:any){
 const uid=React.useId()
 const field=id||'picker-'+uid.replace(/[^a-z0-9]/gi,'')
 const anchor=useComboboxAnchor()
 const [value,set]=useState<any>(()=>multiple?String(initial||'').split(',').map(x=>x.trim()).filter(Boolean):initial||null)
 const choices=Array.from(new Set<string>([...(items||[]),...(multiple?value:[value])].filter(Boolean)))
 const placeholder=choices.length?'Rechercher…':'Aucune option disponible'
 return <div className="billing-picker" data-od-id={field}>
  <Label htmlFor={field}>{label}{required?' *':''}</Label>
  <Combobox items={choices} multiple={multiple} required={required} value={value}
   filter={(item:string,q:string)=>fuzzyMatch(item+' '+(describe?.(item)||''),q)}
   onValueChange={v=>{set(v);onPick?.(v)}}>
   {multiple?<ComboboxChips ref={anchor}>
    {value.map((x:string)=><ComboboxChip key={x}>{x}</ComboboxChip>)}
    <ComboboxChipsInput id={field} placeholder={value.length?'Ajouter…':placeholder}/>
   </ComboboxChips>:<ComboboxInput anchorRef={anchor} id={field} placeholder={placeholder} showClear/>}
   <ComboboxContent anchor={anchor} align="start" className="billing-options">
    <ComboboxEmpty>Aucun résultat</ComboboxEmpty>
    <ComboboxList>{(item:string)=>{
     const detail=describe?.(item)
     return <ComboboxItem key={item} value={item}>
      <span className="option-copy"><span>{item}</span>{detail&&<small>{detail}</small>}</span>
     </ComboboxItem>
    }}</ComboboxList>
   </ComboboxContent>
  </Combobox>
  <input type="hidden" name={name} value={multiple?value.join(','):value||''}/>
 </div>
}
export function Amounts(){
const [values,set]=useState(['',''])
return <fieldset><legend>Échéances</legend>{values.map((x,i)=><Label key={i}>Montant {i+1}<Input name={'Tranche '+(i+1)} required type="number" min="0.01" step="0.01" value={x} onChange={e=>set(values.map((v,j)=>i===j?e.target.value:v))}/></Label>)}<Button variant="ghost" size="portal" type="button" onClick={()=>set([...values,''])}>Ajouter une échéance</Button>{values.length>2&&<Button variant="ghost" size="portal" type="button" onClick={()=>set(values.slice(0,-1))}>Retirer la dernière échéance</Button>}<input type="hidden" name="Échéances" value={values.join(',')}/></fieldset>}
