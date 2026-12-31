import {Button} from '@/components/ui/button'
import React from 'react'
import {Card} from './ui/card'

import {ArrowUpRight,Clock3,RefreshCw,TriangleAlert,Files,Users,FileText,Workflow,FileMinus,FilePlus,Timer,CalendarClock,Receipt,UserRoundCheck,CreditCard,Package,Tag,ShieldCheck,Repeat,CheckCheck,CopyCheck,FileWarning,CalendarX,Link2Off,ListRestart,ClipboardCheck} from 'lucide-react'
import {names,t} from '../data/model'
import {go} from '../screens/Views'
const icons=[Clock3,FileWarning,RefreshCw,TriangleAlert,FileText,Workflow,Users,CopyCheck,CalendarClock,Files,CheckCheck,ClipboardCheck,Receipt,FileMinus,FilePlus,Receipt,CreditCard,Link2Off,Package,Tag,Repeat,CalendarX,UserRoundCheck,ShieldCheck,Timer,ListRestart,UserRoundCheck,CalendarX]
export default function Stats({cards}:{cards:any[]}){

return <div className="stats">{cards.map(({id,label,n,i,index,extra},j)=>{
const Icon=icons[index]
return <div key={id} style={{animationDelay:Math.min(5,j)*45+"ms"}}><Card className="box stat"><Button variant="ghost" size="portal" data-od-id={'metric-'+id} onClick={()=>go(i,undefined,'stat-'+id)}><span><Icon/>{t(label)}<ArrowUpRight/></span><b>{n}</b><em>{t(names[i])}{extra?' · '+t(names[extra]):''}</em></Button></Card></div>})}</div>}
