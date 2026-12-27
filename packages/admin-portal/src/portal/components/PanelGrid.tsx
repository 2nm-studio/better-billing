import {Button} from '@/components/ui/button'
import React,{useLayoutEffect,useRef,useState} from 'react'
import GridLayout,{type Layout,verticalCompactor} from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import {GripHorizontal,Maximize2,Minimize2} from 'lucide-react'
import './panel-grid.css'
type Block={id:string,label:string,stat?:boolean,node:React.ReactNode}
type Props={items:Block[],storage:string,edit:boolean,reset:number}
function read(key:string):Layout{try{return JSON.parse(localStorage.getItem(key)||'[]')}catch{return []}}
export default function PanelGrid(props:Props){
const ref=useRef<HTMLDivElement>(null),[width,set]=useState(0)
useLayoutEffect(()=>{const el=ref.current!,measure=()=>set(el.clientWidth||Math.max(300,window.innerWidth-340))
measure();const observer=new ResizeObserver(measure);observer.observe(el);return()=>observer.disconnect()},[])
const cols=width>=960?4:width>=610?2:1
return <div ref={ref} className="panel-host">{width>0&&<Board {...props} width={width} cols={cols} key={cols+'-'+props.reset}/>}</div>}
function Board({items,storage,edit,width,cols}:Props&{width:number,cols:number}){
const key=storage+'.grid.'+cols
const [saved,set]=useState<Layout>(()=>read(key))
const [message,say]=useState('')
const next:Layout[number][]=[]
for(const item of items){
 const old=saved.find(l=>l.i===item.id),stat=!!item.stat,queue=item.id==='queue'
 const minW=stat?1:Math.min(2,cols),minH=stat?3:queue?8:cols===1?7:6
 const w=stat?1:Math.min(cols,Math.max(minW,old?.w??(queue?cols:minW))),h=stat?3:Math.max(minH,old?.h||0)
 let x=old?.x??0,y=old?.y??0
 if(!old){
 const reserved=saved.filter(l=>items.some(b=>b.id===l.i))
 while([...next,...reserved].some(l=>x<l.x+l.w&&x+w>l.x&&y<l.y+l.h&&y+h>l.y)){if(++x+w>cols){x=0;y++}}
 }
 next.push({i:item.id,x,y,w,h,minW,minH,maxH:stat?3:14,maxW:stat?1:cols,isResizable:edit&&!stat})
}
function commit(layout:Layout){
const values=layout.map(({i,x,y,w,h})=>({i,x,y,w,h}))
set(values);try{localStorage.setItem(key,JSON.stringify(values))}catch{say('Disposition temporaire, stockage local indisponible.')}
}
function toggleSize(id:string){
const item=next.find(l=>l.i===id)!
const large=item.w===cols&&item.h>item.minH!
item.x=0;item.w=large?item.minW!:cols;item.h=item.minH!+(large?0:3)
for(const other of next)if(other!==item&&other.y>=item.y&&other.y<item.y+item.h)other.y+=item.h
commit(verticalCompactor.compact(next,cols))
}
function keyboard(e:React.KeyboardEvent,id:string){
if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
e.preventDefault()
if(e.shiftKey&&items.find(item=>item.id===id)?.stat)return
const a=next.find(l=>l.i===id)!,horizontal=['ArrowLeft','ArrowRight'].includes(e.key),delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1
if(e.shiftKey&&a.isResizable){
 if(horizontal)a.w=Math.max(a.minW!,Math.min(cols-a.x,a.w+delta))
 else a.h=Math.max(a.minH!,Math.min(14,a.h+delta))
 say('Largeur '+a.w+', hauteur '+a.h)
}else{
 const sorted=[...next].sort((a,b)=>a.y-b.y||a.x-b.x),idx=sorted.indexOf(a)
 const b=sorted[idx+delta];if(!b)return
 sorted.splice(idx,1);sorted.splice(idx+delta,0,a)
 let x=0,y=0,height=0
 for(const l of sorted){if(x+l.w>cols){x=0;y+=height;height=0}l.x=x;l.y=y;x+=l.w;height=Math.max(height,l.h)}
 say('Position '+(idx+delta+1)+' sur '+next.length)
}
commit(next)
}
return <><span aria-live="polite" className="sr-only">{message}</span><GridLayout width={width} className={edit?'arranging':'reading'} layout={next} gridConfig={{cols,rowHeight:44,margin:[16,16],containerPadding:[0,0]}} dragConfig={{enabled:edit,handle:'.move-block'}} resizeConfig={{enabled:edit,handles:['se']}} onDragStop={commit} onResizeStop={commit}>
{items.map(b=><div key={b.id} className={'panel-block '+(b.stat?'number-block':'chart-block')} data-od-id={'block-'+b.id}>
<div className="block-content" inert={edit}>{b.node}</div>
{edit&&<Button variant="ghost" size="portal" className="move-block" data-od-id={'move-'+b.id} aria-label={'Déplacer '+b.label} onKeyDown={e=>keyboard(e,b.id)}><GripHorizontal/></Button>}
{edit&&!b.stat&&(()=>{const item=next.find(l=>l.i===b.id)!,big=item.w===cols&&item.h>item.minH!
return <Button variant="ghost" size="portal" className="size-control" data-od-id={'size-'+b.id} onClick={()=>toggleSize(b.id)}>{big?<Minimize2/>:<Maximize2/>}{big?'Réduire':'Agrandir'}</Button>})()}
</div>)}</GridLayout></>}
