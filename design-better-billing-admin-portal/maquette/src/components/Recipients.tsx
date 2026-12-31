import {Button} from '@/components/ui/button'
import React from 'react'
import {UsersRound,UserRoundMinus,UserRoundPlus,ChevronRight} from 'lucide-react'
import {allowed,db,Row,can} from '../data/model'
import {go} from '../screens/Views'
export function Recipients({r,run}:{r:Row,run:(a:string)=>void}){
const customer=db[1].find(x=>x.Client===r.Client)
if(!customer||!allowed(1)||!allowed(13))return null
const people:string[]=customer.Bénéficiaires||[]
return <section className="box recipients" data-od-id="customer-beneficiaries"><header><h2>Bénéficiaires <small>{people.length}</small></h2>
<div className="recipient-actions">{can('setBeneficiaries')&&<Button variant="ghost" size="portal" className="link" onClick={()=>run('setBeneficiaries')}><UserRoundPlus/>Ajouter</Button>}{people.length>0&&can('removeBeneficiary')&&<Button variant="ghost" size="portal" className="link" onClick={()=>run("removeBeneficiary")}><UserRoundMinus/>Retirer</Button>}</div></header>
{!people.length&&<p className="inline-empty">Aucun bénéficiaire pour {r.Client}. {can('setBeneficiaries')?'Choisissez une personne dans l’annuaire pour lui associer des droits.':''}</p>}
{people.map(name=>{const person=db[1].find(x=>x.Client===name)
return <div key={name}>{person?<Button variant="ghost" size="portal" onClick={()=>go(1,person)}><UsersRound/>{name}<ChevronRight/></Button>:<span>{name}</span>}
</div>})}</section>}
