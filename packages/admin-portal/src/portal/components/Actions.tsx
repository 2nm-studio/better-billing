import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from '@/components/ui/dropdown-menu'
import {Ellipsis,Archive,Armchair,BadgeCheck,BadgeMinus,Ban,Banknote,Blocks,CalendarCheck,CalendarX,Check,CircleDollarSign,ClipboardPen,CloudUpload,CreditCard,FileMinus,FileOutput,FilePenLine,FilePlus,FileText,Gauge,GitBranch,Layers,Link2,ListChecks,PackageOpen,PackagePlus,Pencil,Play,ReceiptText,RefreshCw,Repeat,Replace,Send,ShieldCheck,ShieldOff,Square,StepForward,Tag,Timer,Trash2,Unlink,Unlock,UserMinus,UserRoundMinus,UserRoundPlus,UsersRound,Wallet,X} from 'lucide-react'
import {actions,t} from '../data/model'
import {Button} from './ui/button'
const icons:Record<string,typeof Pencil>={createDestination:Send,updateDestination:Pencil,enableDestination:Play,disableDestination:Square,removeDestination:Trash2,createProduct:PackagePlus,updateProduct:PackageOpen,addFeature:Blocks,publishProduct:CloudUpload,archiveProduct:Archive,createPlan:Layers,archivePlan:Archive,publishPlanVersion:GitBranch,subscribe:UserRoundPlus,renew:RefreshCw,cancel:CalendarX,changePlan:Repeat,addSeats:UserRoundPlus,removeSeats:UserRoundMinus,activatePeriod:CalendarCheck,createOffer:Tag,acceptOffer:BadgeCheck,withdrawOffer:BadgeMinus,consume:Gauge,recordUsage:ClipboardPen,record:Wallet,declare:ReceiptText,startAttempt:CreditCard,claimOverage:CircleDollarSign,reserve:Timer,release:Unlock,confirmUsage:ListChecks,confirm:Check,reject:X,assignSeat:Armchair,releaseSeat:UserRoundMinus,setBeneficiary:UserRoundPlus,removeBeneficiary:UserRoundMinus,setBeneficiaries:UsersRound,removeBeneficiaries:UserMinus,grant:ShieldCheck,revoke:ShieldOff,createDraft:FilePenLine,updateDraft:Pencil,discardDraft:Trash2,issue:Send,void:Ban,replace:Replace,issueCreditNote:FileMinus,issueDebitNote:FilePlus,createQuoteDraft:ClipboardPen,updateQuoteDraft:Pencil,discardQuote:Trash2,issueQuote:Send,cancelQuote:Ban,convertQuote:FileOutput,recordPayment:Banknote,recordAdvance:Wallet,produceDocument:FileText,createSession:Link2,cancelSession:Unlink,renewSession:Link2,start:Play,stop:Square,runStep:StepForward}
const titles:Record<string,string>={updateQuoteDraft:'Modifier',updateDraft:'Modifier',discardDraft:'Abandonner le brouillon',discardQuote:'Abandonner le brouillon',issue:'Émettre la facture',issueQuote:'Émettre le devis',confirm:'Valider',reject:'Rejeter',start:'Lancer un workflow',recordUsage:'Saisir une consommation',cancelSession:'Annuler le lien',renewSession:'Nouveau lien'}
export default function Actions({items,run,detail}:{items:string[],run:(a:string)=>void,detail:boolean}){
if(!items.length)return null
 const first=items[0], Icon=icons[first]||FileText
 return <div className="actions">
 <Button data-od-id={'action-'+first} className="primary" onClick={()=>run(first)}><Icon/>{t(titles[first]||actions[first][0])}</Button>
 {items.length>1&&<DropdownMenu modal={false}>
 <DropdownMenuTrigger className="secondary" aria-label={t('Autres actions')}><Ellipsis/></DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="portal-menu">{items.slice(1).map(a=>{
 const ItemIcon=icons[a]||FileText
 return <DropdownMenuItem key={a} data-od-id={'action-'+a} onClick={()=>run(a)}><ItemIcon/>{t(titles[a]||actions[a][0])}</DropdownMenuItem>
 })}</DropdownMenuContent></DropdownMenu>}
 </div>}

// Depuis la liste : agir sur une ligne sans ouvrir sa fiche.
export function RowActions({items,run}:{items:string[],run:(a:string)=>void}){
 return <span onClick={e=>e.stopPropagation()}><DropdownMenu modal={false}>
 <DropdownMenuTrigger className="row-more" aria-label={t('Actions sur la ligne')}><Ellipsis/></DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="portal-menu">{items.map(a=>{
 const ItemIcon=icons[a]||FileText
 return <DropdownMenuItem key={a} data-od-id={'row-action-'+a} onClick={()=>run(a)}><ItemIcon/>{t(titles[a]||actions[a][0])}</DropdownMenuItem>
 })}</DropdownMenuContent></DropdownMenu></span>}
