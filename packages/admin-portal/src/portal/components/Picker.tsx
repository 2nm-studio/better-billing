import {Label} from '@/components/ui/label'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import React,{useState} from 'react'
import {Trash2} from 'lucide-react'
import {InputGroup,InputGroupAddon,InputGroupButton,InputGroupInput} from './ui/input-group'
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
const [rows,set]=useState(()=>[0,1].map(id=>({id,value:''})))
return <fieldset><legend>Échéances</legend>{rows.map((row,i)=><div key={row.id} className="installment">
 <Label htmlFor={'installment-'+row.id}>Montant {i+1}</Label>
 <InputGroup>
  <InputGroupInput id={'installment-'+row.id} name={'Tranche '+(i+1)} required type="number" min="0.01" step="0.01" value={row.value} onChange={e=>{const value=e.target.value;set(all=>all.map(x=>x.id===row.id?{...x,value}:x))}}/>
  <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" aria-label={'Supprimer l’échéance '+(i+1)} title={rows.length>2?'Supprimer':'Il faut au moins deux échéances'} disabled={rows.length<=2} onClick={()=>set(all=>all.filter(x=>x.id!==row.id))}><Trash2/></InputGroupButton></InputGroupAddon>
 </InputGroup>
</div>)}<Button variant="ghost" size="portal" type="button" onClick={()=>set(all=>[...all,{id:all.at(-1)!.id+1,value:''}])}>Ajouter une échéance</Button><input type="hidden" name="Échéances" value={rows.map(x=>x.value).join(',')}/></fieldset>}
