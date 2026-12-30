import {Banknote,CreditCard,Landmark,Smartphone,Wallet} from 'lucide-react'
import type {Row} from '../data/model'
import './method-mark.css'

const icons:Record<string,typeof Wallet>={bank:Landmark,card:CreditCard,cash:Banknote,mobile_money:Smartphone}

/** Le logo du moyen, sinon l’icône de sa catégorie. */
export function MethodMark({r}:{r:Row}){
 const Icon=icons[r._?.family]??Wallet
 return <span className="method-mark">{r._?.logo?<img src={r._.logo} alt=""/>:<Icon aria-hidden="true"/>}</span>
}
