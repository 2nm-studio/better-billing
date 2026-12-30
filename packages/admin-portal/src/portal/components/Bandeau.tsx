import {Button} from '@/components/ui/button'
import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from '@/components/ui/dropdown-menu'
import './bandeau.css'
import React,{useLayoutEffect,useRef,useState} from 'react'
import {LayoutDashboard,Users,Files,CreditCard,Layers,ShieldCheck,History,Ellipsis,ChevronDown,Radio} from 'lucide-react'
import {allowed,names,ids,t} from '../data/model'
import {go} from '../screens/Views'
export const groups:[string,number[]][]=[['Vue d’ensemble',[0]],['Annuaire',[1]],['Facturation',[2,3,4,5,19]],['Paiements',[6,7,23]],['Offres et abonnements',[9,10,11,12]],['Accès',[13,14,15]],['Webhooks',[20,8,21,22]],['Suivi',[16,17,18]]]
const symbols=[LayoutDashboard,Users,Files,CreditCard,Layers,ShieldCheck,Radio,History,Ellipsis]

export function fitGroups(widths:number[],more:number,gap:number,available:number){
 const total=widths.reduce((sum,w)=>sum+w,0)+Math.max(0,widths.length-1)*gap
 if(total<=available)return widths.map(()=>true)
 let left=available-more
 return widths.map(width=>{
  if(width+gap>left)return false
  left-=width+gap
  return true
 })
}

export default function Bandeau({current,icons}:{current:number,icons:React.ElementType[]}){
 const nav=useRef<HTMLElement>(null)
 const [fit,setFit]=useState<boolean[]>([])
 const entries=groups.map(([title,items],id)=>({id,title,links:items.filter(allowed),dropdown:items.length>1}))
  .filter(g=>g.links.length)
 const signature=entries.map(g=>g.id+':'+t(g.title)).join('|')
 useLayoutEffect(()=>{
  const bar=nav.current!
  const buttons=Array.from(bar.querySelectorAll<HTMLElement>(':scope > div > button'))
  const measure=()=>{
   const css=getComputedStyle(bar)
   const available=bar.getBoundingClientRect().width-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)
   if(!(available>0))return
   const widths=buttons.map(b=>b.getBoundingClientRect().width)
   const more=widths.pop()!
   const next=fitGroups(widths,more,parseFloat(css.columnGap)||0,available)
   setFit(old=>old.length===next.length&&old.every((v,i)=>v===next[i])?old:next)
  }
  measure()
  const observer=new ResizeObserver(measure)
  observer.observe(bar)
  buttons.forEach(button=>observer.observe(button))
  window.addEventListener('resize',measure)
  return ()=>{observer.disconnect();window.removeEventListener('resize',measure)}
 },[signature,current])
 const overflow=entries.filter((_,i)=>fit[i]===false)
 const more={id:groups.length,title:'Plus',links:overflow.flatMap(g=>g.links),dropdown:true}
 return <nav ref={nav} className="band-menu" aria-label={t("Navigation principale")} data-od-id="band-menu">
 {[...entries,more].map((group,index)=>{
  const {id,title,links,dropdown}=group
  const isMore=group===more
  const hidden=isMore?!overflow.length:fit[index]===false
  const Icon=symbols[id]
  const props={'data-od-id':isMore?'group-more':'group-'+id,className:links.includes(current)?'selected':''}
  return <div key={id} data-more={isMore||undefined} data-measure={hidden||undefined} aria-hidden={hidden||undefined} inert={hidden}>
   {dropdown?<DropdownMenu modal={false} key={title+current} disabled={hidden}>
    <DropdownMenuTrigger {...props}><Icon/>{t(title)}<ChevronDown/></DropdownMenuTrigger>
    {!hidden&&<DropdownMenuContent align={isMore||index>=entries.length-3?'end':'start'} className="portal-menu">
     {(isMore?overflow:[group]).map(section=><React.Fragment key={section.id}>
      {isMore&&section.dropdown&&<span className="band-label">{t(section.title)}</span>}
      {section.links.map(j=><DropdownMenuItem key={j} aria-current={j===current?'page':undefined} data-od-id={'band-'+ids[j]} onClick={()=>go(j)}>{React.createElement(icons[j])}{t(names[j])}</DropdownMenuItem>)}
     </React.Fragment>)}
    </DropdownMenuContent>}
   </DropdownMenu>:<Button variant="ghost" size="portal" {...props} onClick={()=>go(links[0])}><Icon/>{t(title)}</Button>}
  </div>
 })}</nav>
}
