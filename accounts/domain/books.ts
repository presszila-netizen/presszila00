import {companyLogo,logoMime,suppliedLogo} from './brand';
import {directoryKinds,editableRows,references,isAudit,projectRecords,describeRecord,changeStamp} from './record-changes';
import {accents,invoiceAmounts} from './invoice-math';
import { CURRENCY_SCALE,convertMinor,convertMinorInverse,divideRoundHalfEven,formatMinor,groupDecimal,parseMinor,parseRate,type Currency } from './accounting/money';
import { entry,issuedInvoice,settleForeignReceivable,transferBetweenAccounts,type ValuedAmount } from './accounting/builders';
import { validateJournal, type PostingLine } from './accounting/posting';
import {isPaymentExpense,paymentExpenseCategoryKey,paymentExpenseCode,paymentExpenseLabel} from './payment-expenses';

export const currencies=Object.keys(CURRENCY_SCALE) as Currency[];
export const campaigns=['Inquiry','Quoted','Booked','Content pending','Drafting','Client review','Submitted','Published','Completed','On hold','Cancelled','Refunded'];
export const categories=['Publication fees','Writers and editors','Design and freelancers','Campaign delivery','Software','Marketing','Hosting','Payroll','Bank charges','Other overhead'];
export const saleCategories=['PR placements','Campaign services','Branding','Retainers','Other services'];
export function categoryOptions(events:Event[],sale:boolean,includeArchived=false){
  const kind=sale?'sale-category':'expense-category';
  const custom=events.filter(e=>e.kind===kind);
  const customized=new Set(custom.map(e=>e.categoryKey??e.title));
  const defaults=(sale?saleCategories:categories).filter(title=>!customized.has(title)).map(title=>({value:title,title,parent:'',archived:false}));
  const all=[...defaults,...custom.map(e=>({value:e.categoryKey??e.title,title:e.title,parent:e.parentCategory??'',archived:!!e.archived}))];
  const byKey=new Map(all.map(c=>[c.value,c]));
  const label=(key:string,seen=new Set<string>()):string=>{
    const item=byKey.get(key);if(!item||seen.has(key))return key;
    seen.add(key);
    return item.parent?label(item.parent,seen)+' / '+item.title:item.title;
  };
  const options=all.filter(item=>includeArchived||!item.archived).map(item=>({value:item.value,label:label(item.value)}));
  return sale?options:[...options,{value:paymentExpenseCategoryKey,label:paymentExpenseLabel(events)}];
}
export function categoryNames(events:Event[],sale:boolean){
  return categoryOptions(events,sale).map(item=>item.value);
}
export function categoryLabel(events:Event[],sale:boolean,key:string){
  if(!sale&&paymentExpenseCode(key))return paymentExpenseLabel(events);
  return categoryOptions(events,sale,true).find(item=>item.value===key)?.label??key;
}
export type Item={itemName?:string;description:string;quantity:number;unit:string};
export type Event={
  id:string;kind:string;date:string;title:string;companyBooks?:boolean;recordedBy?:string; currency?:Currency; amount?:string; fee?:string; paymentTax?:string; additionalCharges?:string; accountRate?:string; number?:string;
  party?:string; target?:string; account?:string; destination?:string; due?:string; status?:string; campaign?:string;
  reference?:string; terms?:string; instructions?:string; legal?:string; detail?:string; category?:string; categoryKey?:string; parentCategory?:string;
  splits?:{category:string;amount:string}[]; notes?:string; tags?:string[]; billTo?:string; taxReview?:boolean; attachment?:string; billedExpense?:string;
  sender?:string; billingAddress?:string; partnerRole?:string; accent?:keyof typeof accents; logo?:string; logoAsset?:boolean; previousDraft?:string; parentDeposit?:string;
  subtotal?:string; discount?:string; tax?:string; taxPercent?:string; wantedNumber?:string;
  archived?:boolean;edition?:string;originalKind?:string;changes?:Partial<Pick<Event,'title'|'date'|'currency'|'detail'|'partnerRole'|'status'|'minutes'|'party'|'campaign'|'account'|'amount'|'reference'|'target'|'categoryKey'|'parentCategory'>>;
  changeBefore?:Fields;replaces?:string;method?:string;minutes?:number;items?:Item[]; journal?:PostingLine[]; object?:string; mime?:string; bytes?:number; digest?:string;
};
export type Fields=Record<string,unknown>;
export class BookError extends Error {status:number;constructor(message:string,status=422){super(message);this.status=status;}}
const fail=(m:string):never=>{throw new BookError(m);};
const obj=(v:unknown):v is Fields=>!!v&&typeof v==='object'&&!Array.isArray(v);
const str=(f:Fields,k:string,max=200,required=true)=>{
  const v=f[k];if((v===undefined||v===null||v==='')&&!required)return '';
  if(typeof v!=='string'||v.trim().length>max||!v.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v)) return fail('Check the '+k+' field.');
  return v.trim();
};
const option=(v:string,choices:readonly string[])=>choices.includes(v)?v:fail('Choose a supported option.');
const dateValue=(v:string)=>/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?v:fail('Enter a valid date.');
const currency=(v:string)=>option(v,currencies) as Currency;
const minor=(v:string,c:Currency,zero=false)=>{
  let n:bigint;try{n=parseMinor(v,c);}catch{return fail('Enter an amount with up to two decimal places.');}
  if(n<(zero?0n:1n)||n>99999999999999n) return fail('Enter a positive amount within the test limit.');
  return n;
};
export const money=(n:bigint|string,c:Currency)=>c+' '+groupDecimal(formatMinor(BigInt(n),c));
export const workspaceCurrency=(events:Event[]):Currency=>events[0]?.currency??'USD';
export const cashCode=(id:string)=>'cash/'+id;
export const asCurrency=(e:Event):Currency=>e.currency??'USD';
const cashAccounts={receivable:'ar',revenue:'revenue',deferred:'advances'};
const fxAccounts={fxGain:'fx-gain',fxLoss:'fx-loss'};
function scaleRate(n:bigint,d:bigint){const x=divideRoundHalfEven(n*10n**18n,d);return (x/10n**18n)+'.'+(x%10n**18n).toString().padStart(18,'0');}

function value(n:bigint,c:Currency,base:Currency,date:string,quote:string):ValuedAmount{
  if(c===base)return {amountMinor:n,functionalMinor:n,currency:c,rate:'1',rateDate:date,rateSource:'Functional currency'};
  if(!quote)return fail('Enter original currency units per one '+base+'.');
  try{parseRate(quote);}catch{return fail('Enter a positive transaction exchange rate.');}
  const translated=convertMinorInverse(n,c,base,quote);
  // The rounded book amount may land exactly on a half-cent. Store its effective
  // rate so journal validation reproduces that amount; keep the supplied quote separately.
  return {amountMinor:n,functionalMinor:translated,currency:c,rate:translated?scaleRate(translated,n):'0.000000000000000001',rateDate:date,rateSource:'Manual: '+quote+' '+c+' per '+base};
}
export function balance(events:Event[],id:string,original?:Currency){
  return events.reduce((sum,e)=>sum+(e.journal??[]).reduce((n,l)=>l.account_id!==id||(original&&l.currency!==original)?n:n+(l.side==='debit'?1n:-1n)*BigInt(original?l.amount_minor:l.functional_minor),0n),0n);
}
export const openAmount=(events:Event[],doc:Event)=>{
  const reducers:Record<string,string[]>={invoice:['receipt','apply-advance','credit'],bill:['bill-payment'],advance:['apply-advance','refund']};
  return BigInt(doc.amount??'0')-events.filter(e=>reducers[doc.kind]?.includes(e.kind)&&(doc.kind==='advance'&&e.kind==='apply-advance'?e.destination===doc.id:e.target===doc.id)).reduce((n,e)=>n+BigInt(e.amount??'0'),0n);
};
export const refundableSaleAmount=(events:Event[],sale:Event)=>
  BigInt(sale.amount??'0')-events.filter(e=>e.kind==='sale-refund'&&e.target===sale.id).reduce((sum,e)=>sum+BigInt(e.amount??'0'),0n);
function allocated(events:Event[],doc:Event,n:bigint,code:string,date:string):ValuedAmount{
  const remaining=openAmount(events,doc);
  if(n<=0n||n>remaining) return fail('Amount exceeds the open balance.');
  const original=doc.journal?.find(l=>l.account_id===code);
  if(!original)return fail('The source journal is unavailable.');
  const spent=events.filter(e=>!isAudit(e)&&(e.target===doc.id || (doc.kind==='advance'&&e.kind==='apply-advance'&&e.destination===doc.id)))
    .flatMap(e=>e.journal??[]).filter(l=>l.account_id===code&&l.side!==original.side).reduce((t,l)=>t+BigInt(l.functional_minor),0n);
  const carrying=divideRoundHalfEven((BigInt(original.functional_minor)-spent)*n,remaining);
  // Allocate the remaining historical carrying amount exactly, including the last minor unit.
  return {currency:asCurrency(doc),amountMinor:n,functionalMinor:carrying,rate:carrying?scaleRate(carrying,n):'0.000000000000000001',rateDate:date,rateSource:'Allocated from '+(doc.number??doc.title)+' at its historical carrying value'};
}
function withCarrying(v:ValuedAmount,n:bigint,carrying:bigint):ValuedAmount{
  return {...v,amountMinor:n,functionalMinor:carrying,rate:carrying?scaleRate(carrying,n):'0.000000000000000001',rateSource:v.rateSource+' · allocated'};
}
function paymentParts(gross:ValuedAmount,fee:bigint,tax:bigint,charges:bigint){
  const deductions=fee+tax+charges;
  if(deductions>=gross.amountMinor)return fail('Payment fee, tax and extra charges must add up to less than the gross amount.');
  if(!deductions)return [gross,undefined,undefined,undefined];
  let cumulative=0n,carried=0n;
  return [gross.amountMinor-deductions,fee,tax,charges].map(n=>{
    if(!n)return undefined;
    cumulative+=n;
    const next=divideRoundHalfEven(gross.functionalMinor*cumulative,gross.amountMinor);
    const part=withCarrying(gross,n,next-carried);
    carried=next;
    return part;
  });
}
export function activeDraft(events:Event[],e:Event){
  return e.kind==='draft'&&!events.some(x=>x.previousDraft===e.id||((x.kind==='invoice'||x.originalKind==='invoice')&&x.target===e.id));
}
function balanceFx(lines:PostingLine[],base:Currency,date:string){
  const debit=lines.reduce((n,l)=>n+(l.side==='debit'?1n:-1n)*BigInt(l.functional_minor),0n);
  if(debit!==0n)lines.push(entry(debit>0n?'fx-gain':'fx-loss',debit>0n?'credit':'debit',value(debit>0n?debit:-debit,base,base,date,'')));
  return lines;
}
/** Value-only entries use the reporting currency and never change a foreign account's cash balance. */
function valueAdjustment(code:string,signed:bigint,base:Currency,date:string,reason:string):PostingLine{
  const v=value(signed<0n?-signed:signed,base,base,date,'');
  v.rateSource=reason;
  return {...entry(code,signed>0n?'debit':'credit',v,'Book value only; no account-currency money moved'),valuation_only:true};
}
/** Use the existing average book value when money leaves a foreign account or settles an overdraft. */
function carryForeignCash(events:Event[],event:Event,lines:PostingLine[],base:Currency,date:string){
  const source=events.find(row=>row.kind==='account'&&row.id===event.account),destination=events.find(row=>row.kind==='account'&&row.id===event.destination);
  const sameTransfer=event.kind==='transfer'&&source&&destination&&asCurrency(source)===asCurrency(destination);
  const through=events.filter(row=>row.date<=date),states=new Map<string,{native:bigint;book:bigint}>();
  for(const line of [...lines]){
    if(!line.account_id.startsWith('cash/')||line.valuation_only)continue;
    if(sameTransfer&&line.account_id===cashCode(source.id))continue;
    const account=events.find(row=>row.kind==='account'&&cashCode(row.id)===line.account_id);
    if(!account||asCurrency(account)===base||line.currency!==asCurrency(account))continue;
    const code=line.account_id,c=asCurrency(account),state=states.get(code)??{native:balance(through,code,c),book:balance(through,code)};
    const sign=line.side==='debit'?1n:-1n,amount=BigInt(line.amount_minor);
    // A same-currency transfer may already carry a different value into the destination.
    const transferValue=sameTransfer&&line.account_id===cashCode(destination.id)?lines.filter(other=>other.account_id===line.account_id&&other.valuation_only)
      .reduce((sum,other)=>sum+(other.side==='debit'?1n:-1n)*BigInt(other.functional_minor),0n):0n;
    const spot=BigInt(line.functional_minor)+sign*transferValue;
    let change=0n;
    if(state.native!==0n&&state.native*sign<0n&&state.native*state.book>=0n){
      const available=state.native<0n?-state.native:state.native,book=state.book<0n?-state.book:state.book,covered=available<amount?available:amount;
      const carrying=divideRoundHalfEven(book*covered,available),coveredSpot=divideRoundHalfEven(spot*covered,amount);
      change=sign*(carrying-coveredSpot);
      if(change){
        const reason='Exchange difference when foreign cash was used';
        lines.push(valueAdjustment(code,change,base,date,reason));
        lines.push(valueAdjustment(change>0n?'fx-gain':'fx-loss',-change,base,date,reason));
      }
    }
    states.set(code,{native:state.native+sign*amount,book:state.book+sign*spot+change});
  }
}
/** A transfer between accounts in the same foreign currency carries the source account's book value. */
function carrySameCurrencyTransfer(events:Event[],event:Event,lines:PostingLine[],base:Currency,date:string){
  if(event.kind!=='transfer'||!event.account||!event.destination)return;
  const source=events.find(row=>row.kind==='account'&&row.id===event.account),destination=events.find(row=>row.kind==='account'&&row.id===event.destination);
  if(!source||!destination||asCurrency(source)===base||asCurrency(source)!==asCurrency(destination))return;
  const through=events.filter(row=>row.date<=date),code=cashCode(source.id),available=balance(through,code,asCurrency(source)),book=balance(through,code);
  const out=lines.find(line=>line.account_id===code&&!line.valuation_only&&line.side==='credit');
  const into=lines.find(line=>line.account_id===cashCode(destination.id)&&!line.valuation_only&&line.side==='debit');
  if(!out||!into||available<=0n||book<0n)return;
  const total=BigInt(out.amount_minor),principal=BigInt(into.amount_minor),covered=available<total?available:total;
  const spot=BigInt(out.functional_minor),coveredSpot=divideRoundHalfEven(spot*covered,total);
  const carried=divideRoundHalfEven(book*covered,available)+spot-coveredSpot;
  const transferred=divideRoundHalfEven(carried*principal,total);
  const sourceChange=spot-carried,destinationChange=transferred-BigInt(into.functional_minor);
  if(sourceChange)lines.push(valueAdjustment(code,sourceChange,base,date,'Source book value carried with a same-currency transfer'));
  if(destinationChange)lines.push(valueAdjustment(cashCode(destination.id),destinationChange,base,date,'Book value carried with a same-currency transfer'));
  const difference=-(sourceChange+destinationChange);
  if(difference)lines.push(valueAdjustment(difference>0n?'fx-loss':'fx-gain',difference,base,date,'Exchange difference on the transfer fee'));
}
function addClosingCashAdjustments(events:Event[],event:Event,lines:PostingLine[],base:Currency,date:string){
  const through=events.filter(row=>row.date<=date);
  const ids=[...new Set(lines.filter(line=>line.account_id.startsWith('cash/')&&!line.valuation_only).map(line=>line.account_id.slice(5)))];
  // For a same-currency transfer, carry the source value to its destination before checking either account.
  if(event.kind==='transfer'&&event.account)ids.sort((a,b)=>(a===event.account?0:1)-(b===event.account?0:1));
  const signed=(line:PostingLine)=>BigInt(line.functional_minor)*(line.side==='debit'?1n:-1n);
  for(const id of ids){
    const account=events.find(row=>row.kind==='account'&&row.id===id);
    if(!account||asCurrency(account)===base)continue;
    const code=cashCode(id),c=asCurrency(account),before=balance(through,code,c);
    const native=before+lines.filter(line=>line.account_id===code&&line.currency===c&&!line.valuation_only)
      .reduce((sum,line)=>sum+BigInt(line.amount_minor)*(line.side==='debit'?1n:-1n),0n);
    if(before===0n||native!==0n)continue;
    const remaining=balance(through,code)+lines.filter(line=>line.account_id===code).reduce((sum,line)=>sum+signed(line),0n);
    if(!remaining)continue;
    const reason='Exchange difference when the '+c+' account balance reached zero';
    lines.push(valueAdjustment(code,-remaining,base,date,reason));
    let exchange=remaining;
    const destination=event.kind==='transfer'&&event.account===id?events.find(row=>row.kind==='account'&&row.id===event.destination):undefined;
    if(destination&&asCurrency(destination)===c){
      const amount=BigInt(event.amount??'0'),fee=BigInt(event.fee??'0');
      if(amount>0n&&amount+fee>0n){
        const carried=divideRoundHalfEven(remaining*amount,amount+fee);
        if(carried)lines.push(valueAdjustment(cashCode(destination.id),carried,base,date,'Book value carried with a same-currency transfer'));
        exchange-=carried;
      }
    }
    if(exchange)lines.push(valueAdjustment(exchange>0n?'fx-loss':'fx-gain',exchange,base,date,reason));
  }
  return lines;
}
function invoiceItems(raw:unknown,c:Currency){
  if(!Array.isArray(raw)||raw.length<1||raw.length>20)return fail('Enter one to twenty invoice lines.');
  let total=0n;
  const items=raw.map(item=>{
    if(!obj(item))return fail('Check the invoice lines.');
    const description=str(item,'description',350),quantity=Number(item.quantity),price=minor(str(item,'unit',22),c);
    if(!Number.isInteger(quantity)||quantity<1||quantity>999)return fail('Quantity must be between 1 and 999.');
    total+=BigInt(quantity)*price;
    return {itemName:str(item,'itemName',120,false)||undefined,description,quantity,unit:price.toString()};
  });
  if(total>99999999999999n)return fail('Invoice total exceeds the test limit.');
  return {items,total};
}
export function prepare(events:Event[],kind:string,f:Fields,id:string):Event[]{
  const date=dateValue(str(f,'date',10)),base=workspaceCurrency(events);
  const find=(type:string,key:string)=>events.find(e=>e.kind===type&&e.id===key&&!e.archived)??fail('Choose an existing '+type+'.');
  const ref=(type:string,key:string)=>find(type,str(f,key,110));
  const optional=(type:string,key:string)=>{const v=str(f,key,110,false);return v?find(type,v).id:undefined;};
  const account=(key='account')=>ref('account',key);
  const note=(key:string,max=400)=>str(f,key,max,false);
  const categoryParent=(categoryKind:string,parent:string,key:string,existingParent='')=>{
    if(!parent)return '';
    const sale=categoryKind==='sale-category';
    if(!sale&&paymentExpenseCode(parent))return fail('Choose another parent category.');
    if(!categoryNames(events,sale).includes(parent)&&parent!==existingParent)return fail('Choose an available parent category.');
    const seen=new Set([key]);
    let current=parent;
    while(current){
      if(seen.has(current))return fail('A category cannot be its own parent or a child of itself.');
      seen.add(current);
      current=events.find(e=>e.kind===categoryKind&&(e.categoryKey??e.title)===current)?.parentCategory??'';
    }
    return parent;
  };
  const stamp=(e:Omit<Event,'id'|'date'>):Event=>({...e,id,date});
  const posted=(e:Event,lines:PostingLine[])=>{
    const lock=events.findLast(row=>row.kind==='period-lock')?.due;
    if(lock&&date<=lock)return fail('This posting period is locked.');
    carrySameCurrencyTransfer(events,e,lines,base,date);
    carryForeignCash(events,e,lines,base,date);
    addClosingCashAdjustments(events,e,lines,base,date);
    validateJournal({companyId:'private-test-workspace',actorId:'signed-in-operator',sourceType:e.kind,sourceId:id,idempotencyKey:id,postingDate:date,description:e.title,lines});
    return [{...e,journal:lines}];
  };
  const after=(doc:Event)=>{if(date<doc.date)fail('The date must be on or after the source document.');};
  if(kind==='setup'){
    if(events.length)return fail('This workspace already exists.');
    const c=option(str(f,'currency',3),['USD','PKR']) as Currency;
    const start=stamp({kind,title:str(f,'title'),currency:c,legal:note('legal',1200),instructions:note('instructions',1200)});
    const initial:Event[]=[start,...['Bank','Cash','PayPal ledger'].map((title,i)=>({id:id+'-a'+i,kind:'account',date,title,currency:c}))];
    if(f.samples===true){
      initial.push({id:id+'-client',kind:'client',date,title:'Sample client'},{id:id+'-supplier',kind:'supplier',date,title:'Sample publisher'});
      initial.push(...prepare(initial,'invoice',{date,due:date,party:id+'-client',title:'Sample delivered PR placement',currency:c,
        items:[{description:'Delivered placement',quantity:1,unit:'300.00'}],confirmed:true},id+'-invoice'));
    }
    return initial;
  }
  if(!events.length)return fail('Create your test books first.');
  if(events.some(e=>e.id===id||(e.kind==='record-delete'&&e.target===id)))return fail('This record identifier is already in use.');
  if(kind==='cash-revaluation'){
    const a=account(),c=asCurrency(a),code=cashCode(a.id);
    if(c===base)return fail('Choose an account in a different currency from the reporting currency.');
    if(events.some(row=>row.date>date&&row.journal?.some(line=>line.account_id===code)))return fail('Choose a date on or after this account’s latest movement.');
    const through=events.filter(row=>row.date<=date),native=balance(through,code,c),book=balance(through,code);
    const quote=note('rate',45);
    let target=0n;
    if(native!==0n){
      try{target=convertMinorInverse(native,c,base,quote);}catch{return fail('Enter a positive exchange rate.');}
    }
    const change=target-book;
    if(!change)return fail('The book value already matches this rate.');
    const reason=native===0n?'Exchange adjustment for a zero account balance':'Exchange adjustment at '+quote+' '+c+' per '+base;
    return posted(stamp({kind,title:'Exchange adjustment · '+a.title,account:a.id,currency:base,amount:String(change<0n?-change:change),reference:reason}),[
      valueAdjustment(code,change,base,date,reason),valueAdjustment(change>0n?'fx-gain':'fx-loss',-change,base,date,reason),
    ]);
  }
  if(kind==='payment-expense-name'){
    const title=str(f,'title',80);
    if(title.includes('/')||categoryOptions(events,false,true).some(category=>category.value.toLowerCase()===title.toLowerCase())||
      events.some(e=>e.kind==='expense-category'&&e.title.toLowerCase()===title.toLowerCase()))
      return fail('Choose a different expense category name without a slash.');
    return [stamp({kind,title})];
  }
  if(kind==='company-logo'){
    if(typeof f.expectedLogo!=='string'||f.expectedLogo!==companyLogo(events))throw new BookError('The company logo changed. Refresh and review it before saving.',409);
    if(typeof f.logo!=='string')return fail('Choose a logo or confirm removal.');
    const logo=str(f,'logo',110,false);
    const image=logo&&logo!==suppliedLogo?find('document',logo):undefined;
    if(image&&(!image.logoAsset||!logoMime(image.mime)||!image.object))return fail('Upload a PNG or JPG in Company logo settings.');
    return [stamp({kind,title:logo?'Company logo updated':'Company logo removed',logo,object:image?.object,mime:image?.mime})];
  }
  if(['record-edit','record-delete','record-archive','record-restore','undo-entry','correct-entry'].includes(kind)){
    const target=str(f,'target',110),r=events.find(e=>e.id===target);
    if(!r||isAudit(r))return fail('This record is no longer available. Open the latest version.');
    if(f.expected!==changeStamp(r))throw new BookError('This record changed. Reopen it to see the latest details.',409);
    const reason=str(f,'reason',350),directory=directoryKinds.includes(r.kind),used=events.some(e=>references(e,r));
    const info={target,detail:reason,changeBefore:describeRecord(r)};
    if(kind==='record-archive'||kind==='record-restore'){
      if(!directory||!!r.archived===(kind==='record-archive'))return fail('This change is unavailable for this record.');
      return [stamp({...info,kind,title:(kind==='record-archive'?'Archived ':'Restored ')+r.title})];
    }
    if(kind==='record-delete'){
      if(!(directory||editableRows.includes(r.kind)||r.kind==='match'||(r.kind==='draft'&&activeDraft(events,r))))return fail('Use the correction option for this record.');
      if(used)return fail('Other entries use this record. Archive it or remove its links first.');
      const builtIn=(r.kind==='sale-category'?saleCategories:r.kind==='expense-category'?categories:[]).includes(r.categoryKey??'');
      if(builtIn)return [stamp({...info,kind:'record-archive',title:'Removed '+r.title})];
      return [stamp({...info,kind,title:'Deleted '+r.title,previousDraft:r.previousDraft})];
    }
    if(kind==='record-edit'){
      if(!(directory||editableRows.includes(r.kind))||!obj(f.values))return fail('This record cannot be edited here.');
      const v=f.values;let changes:Event['changes'];
      if(directory){
        const title=str(v,'title',r.kind==='document'?160:200),detail=str(v,'detail',400,false);
        if(r.kind==='document'&&/[/\\]/.test(title))return fail('Choose a file name without slashes.');
        const curr=r.kind==='account'?currency(str(v,'currency',3)):undefined;
        if(used&&r.kind==='account'&&curr!==r.currency)return fail('This account already has entries. Its currency is fixed.');
        if(r.kind.endsWith('-category')){
          const others=events.filter(e=>e.id!==r.id);
          const names=categoryOptions(others,r.kind==='sale-category',true);
          if(title.includes('/')||title.length>80||names.some(n=>n.value!==(r.categoryKey??r.title)&&n.value.toLowerCase()===title.toLowerCase())||
             others.some(e=>e.kind===r.kind&&e.title.toLowerCase()===title.toLowerCase())||
             (r.kind==='expense-category'&&title.toLowerCase()===paymentExpenseLabel(events).toLowerCase()))return fail('Choose a different category name, up to 80 characters without a slash.');
        }
        if(events.some(e=>e.id!==r.id&&e.kind===r.kind&&e.title.toLowerCase()===title.toLowerCase()&&e.currency===curr))return fail('That name is already in use.');
        changes={title,detail,...(r.kind==='partner'&&v.partnerRole!==undefined?{partnerRole:str(v,'partnerRole',50,false)}:{}),...(curr?{currency:curr}:{}),
          ...(r.kind.endsWith('-category')?{categoryKey:r.categoryKey??r.title,parentCategory:categoryParent(r.kind,v.parentCategory===undefined?(r.parentCategory??''):str(v,'parentCategory',80,false),r.categoryKey??r.title,r.parentCategory??'')}:{})};
      }else{
        if(used)return fail('Remove the linked match before editing this line.');
        const [revised]=prepare(events,r.kind,v,id+':validation');
        changes={...describeRecord(revised),target:revised.target};
      }
      return [stamp({...info,kind,title:'Edited '+r.title,changes})];
    }
    if(r.parentDeposit)return fail('Open the whole deposit to correct its parts together.');
    if(!r.journal&&r.kind!=='deposit')return fail('Choose a posted entry.');
    if(r.kind==='invoice'&&kind==='correct-entry')return fail('Use a credit note or void the invoice before issuing a replacement.');
    const originals=[r,...events.filter(e=>e.parentDeposit===r.id&&!isAudit(e))],ids=new Set(originals.map(o=>o.id));
    const dependents=events.filter(e=>!ids.has(e.id)&&!isAudit(e)&&originals.some(o=>references(e,o)));
    if(dependents.length)return fail('First undo the linked payment, invoice or statement match: '+dependents[0].title+'.');
    // The last payment may include a rounding remainder. Undo allocations in reverse order.
    const settles=(o:Event)=>['receipt','apply-advance','credit','refund','bill-payment'].includes(o.kind);
    for(const original of originals.filter(settles)){
      const documents=[original.target,original.kind==='apply-advance'?original.destination:undefined].filter(Boolean);
      const later=events.slice(events.findIndex(e=>e.id===original.id)+1).find(e=>!ids.has(e.id)&&settles(e)&&documents.some(d=>e.target===d||e.destination===d));
      if(later)return fail('First undo the later payment or credit on the same document: '+later.title+'.');
    }
    const lock=events.findLast(e=>e.kind==='period-lock')?.due;
    if(lock&&originals.some(o=>o.date<=lock))return fail('This entry is in a closed period. Reopen the period before correcting it.');
    const changes:Event[]=[stamp({...info,kind:'record-undo',title:'Undid '+r.title})];
    for(const [i,original] of originals.entries())if(original.journal){
      const reversal:Event={id:id+':reverse'+i,kind:'entry-reversal',title:'Reversal of '+original.title,date:original.date,target:original.id,account:original.account,campaign:original.campaign,party:original.party,detail:reason,
        journal:original.journal.map(l=>({...l,side:l.side==='debit'?'credit':'debit'}))};
      changes.push(reversal);
    }
    const projected=projectRecords([...events,...changes]);
    if(kind==='correct-entry'){
      if(!obj(f.values))return fail('Enter the corrected details.');
      const revised=prepare(projected,r.kind,f.values,id+':new');
      changes.push(...revised.map(e=>({...e,replaces:r.id})));
    }
    const afterRecords=projectRecords([...events,...changes]);
    for(const p of new Set(originals.filter(o=>o.kind==='partner-expense').map(o=>o.party))){
      if(balance(afterRecords,'partner-payable/'+p)>0n)return fail('Undo the partner reimbursement before changing its expense.');
    }
    return changes;
  }
  if(['client','supplier','partner','campaign','account','expense-category','sale-category'].includes(kind)){
    const title=str(f,'title'),c=kind==='account'?currency(str(f,'currency',3)):undefined;
    if(kind.endsWith('-category')&&f.defaultCategory!==undefined){
      const key=str(f,'defaultCategory',80),defaults=kind==='sale-category'?saleCategories:categories;
      if(title!==key||!defaults.includes(key)||events.some(e=>e.kind===kind&&(e.categoryKey??e.title)===key))return fail('This built-in category is already managed or is unavailable.');
      return [stamp({kind,title:key,categoryKey:key})];
    }
    if(kind.endsWith('-category') && (title.length>80 || title.includes('/') || categoryOptions(events,kind==='sale-category',true).some(item=>item.value.toLowerCase()===title.toLowerCase()) || events.some(e=>e.kind===kind&&e.title.toLowerCase()===title.toLowerCase()) || (kind==='expense-category'&&title.toLowerCase()===paymentExpenseLabel(events).toLowerCase())))return fail('Choose a different category name, up to 80 characters without a slash.');
    if(events.some(e=>e.kind===kind&&e.title.toLowerCase()===title.toLowerCase()&&e.currency===c))return fail('This name already exists.');
    return [stamp({kind,title,currency:c,detail:note('detail'),...(kind==='partner'?{partnerRole:note('partnerRole',50)}:{}),...(kind.endsWith('-category')?{parentCategory:categoryParent(kind,note('parentCategory',80),title)}:{}),status:kind==='campaign'?campaigns[0]:undefined})];
  }
  if(kind==='time-entry'){
    const minutes=Number(f.minutes);
    if(!Number.isSafeInteger(minutes)||minutes<1||minutes>1440)return fail('Enter a whole number of minutes between 1 and 1,440.');
    return [stamp({kind,title:str(f,'title'),minutes,party:optional('client','party'),campaign:optional('campaign','campaign')})];
  }
  if(kind==='campaign-status'){
    const p=ref('campaign','target');return [stamp({kind,title:p.title,target:p.id,status:option(str(f,'status'),campaigns),reference:note('reference')})];
  }
  if(kind==='period-lock')return [stamp({kind,title:'Period lock updated',due:dateValue(str(f,'due',10)),detail:str(f,'reason',350)})];
  if(kind==='draft'||kind==='invoice'||kind==='issue-draft'){
    let doc:Event,sourceRate='';
    if(kind==='issue-draft'){
      const d=ref('draft','target');after(d);
      if(events.some(e=>(e.kind==='invoice'||e.originalKind==='invoice')&&e.target===d.id))return fail('This draft has already been issued.');
      if(events.some(e=>e.previousDraft===d.id))return fail('Open the latest version of this draft.');
      doc={...d,kind:'invoice',id,date,target:d.id};sourceRate=d.reference??'';
    }else{
      const party=ref('client','party'),c=currency(str(f,'currency',3)),due=dateValue(str(f,'due',10));sourceRate=note('rate');
      const {items,total}=invoiceItems(f.items,c);
      let amounts;try{amounts=invoiceAmounts(total,note('discount',22),note('taxPercent',6),c);}catch(error){return fail(error instanceof Error?error.message:'Check discount and tax.');}
      if(amounts.total>99999999999999n)return fail('Invoice total exceeds the test limit.');
      const previous=optional('draft','previousDraft');
      if(previous&&events.some(e=>e.previousDraft===previous||((e.kind==='invoice'||e.originalKind==='invoice')&&e.target===previous)))return fail('This draft was updated or issued. Open the latest version.');
      const wantedNumber=note('invoiceNumber',50);
      if(wantedNumber&&!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,49}$/.test(wantedNumber))return fail('Use letters, numbers, dots, dashes, slashes or underscores in the invoice number.');
      const defaultLogo=companyLogo(events);
      const logo=f.logo===undefined?(previous?find('draft',previous).logo:defaultLogo):str(f,'logo',110,false)||undefined;
      if(logo&&logo!==suppliedLogo){
        const image=events.find(e=>e.id===logo&&e.kind==='document');
        if(!image||!logoMime(image.mime)||(image.archived&&logo!==defaultLogo&&(!previous||find('draft',previous).logo!==logo)))return fail('Choose a saved PNG or JPG for the logo.');
      }
      doc=stamp({kind,title:str(f,'title'),party:party.id,due,currency:c,items,amount:String(amounts.total),subtotal:String(total),
        discount:String(amounts.discount),tax:String(amounts.tax),taxPercent:note('taxPercent',6)||'0',wantedNumber,previousDraft:previous,
        target:kind==='invoice'?previous:undefined,campaign:optional('campaign','campaign'),sender:note('sender',200)||events[0].title,
        accent:option(note('accent',20)||'Blue',Object.keys(accents)) as keyof typeof accents,logo,billingAddress:note('billingAddress',1000),
        terms:note('terms',1000),notes:note('notes',1000),legal:f.legal===undefined?events[0].legal:note('legal',1200),
        instructions:f.instructions===undefined?events[0].instructions:note('instructions',1200),detail:party.title,reference:sourceRate});
    }
    if(doc.due!<date)return fail('Due date must be on or after issue date.');
    const valued=value(BigInt(doc.amount!),asCurrency(doc),base,date,sourceRate);
    if(kind==='draft')return [doc];
    if(f.confirmed!==true)return fail('Confirm that the service has been delivered.');
    const used=new Set(events.filter(e=>e.kind==='invoice'||e.originalKind==='invoice').map(e=>e.number?.toLowerCase()));
    if(doc.wantedNumber&&used.has(doc.wantedNumber.toLowerCase()))return fail('An issued invoice already has this number.');
    let next=used.size+1;
    do{doc.number=doc.wantedNumber||(events[0]?.companyBooks?'PZ-':'TEST-')+String(next++).padStart(5,'0');}while(used.has(doc.number.toLowerCase()));
    const tax=BigInt(doc.tax??'0');
    if(!tax)return posted(doc,issuedInvoice(cashAccounts,valued,true));
    const portion=(n:bigint,m:bigint)=>withCarrying(valued,n,m);
    const taxBase=divideRoundHalfEven(valued.functionalMinor*tax,valued.amountMinor);
    return posted(doc,[entry('ar','debit',valued),entry('revenue','credit',portion(valued.amountMinor-tax,valued.functionalMinor-taxBase)),entry('tax-payable','credit',portion(tax,taxBase))]);
  }
  if(kind==='sale-refund'){
    const sale=ref('sale','target');after(sale);
    const a=account(),c=asCurrency(sale),bankCurrency=asCurrency(a),n=minor(str(f,'amount',22),c);
    const remaining=refundableSaleAmount(events,sale);
    if(n>remaining)return fail('Refund exceeds the remaining amount of this sale.');
    const income=(sale.journal??[]).filter(line=>line.account_id.startsWith('income/')&&line.side==='credit');
    if(!income.length)return fail('The original sale journal is unavailable.');
    const original=income.reduce((sum,line)=>sum+BigInt(line.functional_minor),0n);
    const returned=events.filter(e=>e.kind==='sale-refund'&&e.target===sale.id)
      .flatMap(e=>e.journal??[]).filter(line=>line.account_id==='sales-credits'&&line.side==='debit')
      .reduce((sum,line)=>sum+BigInt(line.functional_minor),0n);
    if(returned>original)return fail('The earlier refunds cannot be reconciled with this sale.');
    const carrying=divideRoundHalfEven((original-returned)*n,remaining);
    const salesReturn:ValuedAmount={currency:c,amountMinor:n,functionalMinor:carrying,
      rate:carrying?scaleRate(carrying,n):'0.000000000000000001',rateDate:date,rateSource:'Original sale value · refund'};
    const cross=c!==bankCurrency,accountRate=cross?str(f,'accountRate',45):'';
    let paid=n;
    if(cross){
      try{paid=convertMinor(n,c,bankCurrency,accountRate);}catch{return fail('Enter a positive exchange rate for the refund.');}
      if(paid<=0n||paid>99999999999999n)return fail('The converted refund must be positive and within the transaction limit.');
    }
    const quote=cross&&c===base?accountRate:note('rate');
    const cash=value(paid,bankCurrency,base,date,quote);
    return posted(stamp({kind,title:'Sale refund · '+sale.title.slice(0,185),target:sale.id,party:sale.party,campaign:sale.campaign,
      account:a.id,currency:c,amount:String(n),reference:note('reference',260),...(cross?{accountRate}:{})}),
      balanceFx([entry('sales-credits','debit',salesReturn),entry(cashCode(a.id),'credit',cash)],base,date));
  }
  if(kind==='receipt'||kind==='advance'){
    const inv=kind==='receipt'?ref('invoice','target'):null,party=inv?.party??ref('client','party').id;
    if(inv)after(inv);
    const a=account(),c=asCurrency(a),source=inv?asCurrency(inv):c,n=minor(str(f,'amount',22),source);
    const received=source===c?n:minor(str(f,'received',22),c),fee=minor(note('fee')||'0',c,true),
      paymentTax=minor(note('paymentTax')||'0',c,true),additionalCharges=minor(note('additionalCharges')||'0',c,true);
    const quote=note('rate'),v=(num:bigint)=>value(num,c,base,date,quote),reference=str(f,'reference',260),target=inv?.id;
    const valued=inv?allocated(events,inv,n,'ar',date):v(n);
    const gross=v(received),[cash,feePart,taxPart,chargesPart]=paymentParts(gross,fee,paymentTax,additionalCharges);
    const deductions=fee+paymentTax+additionalCharges;
    const combined=deductions?withCarrying(gross,deductions,gross.functionalMinor-cash!.functionalMinor):undefined;
    const lines=settleForeignReceivable({cash:cashCode(a.id),receivable:inv?'ar':'advances',fees:'fees',...fxAccounts},
      {receivable:valued,cash:cash!,fee:combined},base,date);
    if(combined){
      const index=lines.findIndex(line=>line.account_id==='fees');
      const costLines:PostingLine[]=[];
      if(feePart)costLines.push(entry('fees','debit',feePart));
      if(taxPart)costLines.push(entry('payment-tax','debit',taxPart));
      if(chargesPart)costLines.push(entry('payment-extra-charges','debit',chargesPart));
      lines.splice(index,1,...costLines);
    }
    return posted(stamp({kind,title:inv?'Invoice receipt':'Customer advance',party,target,account:a.id,currency:source,amount:String(n),fee:String(fee),paymentTax:String(paymentTax),additionalCharges:String(additionalCharges),method:note('method')?option(note('method'),['Card','Bank transfer','Cash','PayPal','Other']):undefined,reference,campaign:inv?.campaign}),lines);
  }
  if(kind==='apply-advance'){
    const inv=ref('invoice','target'),advance=ref('advance','destination');after(inv);after(advance);
    if(advance.party!==inv.party||advance.currency!==inv.currency)return fail('Choose an advance and invoice for the same client and currency.');
    const n=minor(str(f,'amount',22),asCurrency(inv));
    return posted(stamp({kind,title:'Advance applied',party:inv.party,currency:inv.currency,amount:String(n),target:inv.id,destination:advance.id}),
      balanceFx([entry('advances','debit',allocated(events,advance,n,'advances',date)),entry('ar','credit',allocated(events,inv,n,'ar',date))],base,date));
  }
  if(kind==='credit'||kind==='refund'){
    const doc=ref(kind==='credit'?'invoice':'advance','target');after(doc);
    const c=asCurrency(doc),n=minor(str(f,'amount',22),c),reference=str(f,'reference',260);
    const a=kind==='refund'?account():null;
    if(a&&a.currency!==c)return fail('Choose a refund account in the advance currency.');
    const carried=allocated(events,doc,n,kind==='credit'?'ar':'advances',date);
    const lines=kind==='credit'?[entry('sales-credits','debit',carried),entry('ar','credit',carried)]:
      balanceFx([entry('advances','debit',carried),entry(cashCode(a!.id),'credit',value(n,c,base,date,note('rate')))],base,date);
    if(kind==='credit'&&BigInt(doc.tax??'0')>0n){
      const total=BigInt(doc.amount!),tax=BigInt(doc.tax!),prior=events.filter(e=>e.kind==='credit'&&e.target===doc.id).reduce((sum,e)=>sum+BigInt(e.amount!),0n);
      const allocatedTax=(credited:bigint)=>divideRoundHalfEven(credited*tax,total);
      const oldTax=allocatedTax(prior),newTax=allocatedTax(prior+n),share=newTax-oldTax;
      if(share){
        const taxBase=BigInt(doc.journal!.find(l=>l.account_id==='tax-payable')!.functional_minor);
        const taxCarrying=divideRoundHalfEven(taxBase*newTax,tax)-divideRoundHalfEven(taxBase*oldTax,tax);
        const revenueCarry=carried.functionalMinor>taxCarrying?carried.functionalMinor-taxCarrying:0n;
        lines.splice(0,1,entry('tax-payable','debit',withCarrying(carried,share,taxCarrying)));
        if(n>share)lines.push(entry('sales-credits','debit',withCarrying(carried,n-share,revenueCarry)));
        balanceFx(lines,base,date);
      }
    }
    return posted(stamp({kind,title:kind==='credit'?'Invoice credit note':'Advance refund',target:doc.id,party:doc.party,campaign:doc.campaign,account:a?.id,currency:c,amount:String(n),reference}),lines);
  }
  if(kind==='charge-client'){
    const source=events.find(e=>e.id===f.target&&['expense','bill'].includes(e.kind));
    if(!source?.billTo)return fail('Select a cost marked to charge to a client.');
    if(events.some(e=>e.kind==='invoice'&&e.billedExpense===source.id))return fail('This cost is already on an invoice.');
    after(source);
    const [invoice]=prepare(events,'invoice',{date,due:f.due,party:source.billTo,title:source.title,currency:source.currency,
      confirmed:f.confirmed,rate:f.rate,campaign:source.campaign,items:[{description:source.title,quantity:1,unit:formatMinor(BigInt(source.amount!),asCurrency(source))}]},id);
    return [{...invoice,billedExpense:source.id}];
  }
  if(kind==='deposit'){
    const dest=account(),c=asCurrency(dest),rate=note('rate'),title=note('title')||'Money deposited';
    const raw=f.splits;if(!Array.isArray(raw)||raw.length<1||raw.length>20)return fail('Use one to twenty deposit rows.');
    const party=optional('client','party'),campaign=optional('campaign','campaign'),reference=note('reference',260)||title,attachment=optional('document','attachment');
    const tags=[...new Set(note('tags',400).split(',').map(t=>t.trim()).filter(Boolean))];
    if(tags.length>12||tags.some(t=>t.length>50))return fail('Use up to twelve short tags.');
    const parts:Event[]=[],splits:{category:string;amount:string}[]=[];let total=0n,net=0n;
    for(const [i,row] of raw.entries()){
      if(!obj(row))return fail('Check each deposit row.');
      const type=option(str(row,'type'),['receipt','advance','sale','contribution','transfer']),amount=str(row,'amount',22),n=minor(amount,c);
      const fields:Fields={date,account:dest.id,party,rate,amount,reference,title,campaign:f.campaign};
      if(['receipt','advance','sale'].includes(type)){
        fields.fee=str(row,'fee',22,false);fields.paymentTax=str(row,'paymentTax',22,false);fields.additionalCharges=str(row,'additionalCharges',22,false);
      }
      let label:string;
      if(type==='receipt'){
        const invoice=find('invoice',str(row,'target',110));
        if(party&&invoice.party!==party)return fail('This invoice belongs to another client.');
        fields.target=invoice.id;label='Invoice payment · '+invoice.number;
        if(asCurrency(invoice)!==c){fields.received=amount;fields.amount=str(row,'originalAmount',22);}
      }else if(type==='advance'){label='Client advance';}
      else if(type==='sale'){fields.category=str(row,'category',80);label='Paid sale · '+fields.category;}
      else if(type==='contribution'){fields.party=str(row,'party',110);label='Partner contribution';}
      else{
        const source=find('account',str(row,'source',110));fields.account=source.id;fields.destination=dest.id;fields.received=amount;
        fields.amount=source.currency===c?amount:str(row,'originalAmount',22);fields.destinationRate=rate;fields.rate=source.currency===c?rate:row.sourceRate;
        label='Transfer from '+source.title;
      }
      const [child]=prepare([...events,...parts],type,fields,id+':'+(i+1));
      parts.push({...child,parentDeposit:id});splits.push({category:label,amount:String(n)});total+=n;
      net+=n-BigInt(child.fee??0)-BigInt(child.paymentTax??0)-BigInt(child.additionalCharges??0);
    }
    if(total>99999999999999n||minor(str(f,'amount',22),c)!==total)return fail('The rows must add up to the deposit total.');
    return [stamp({kind,title,account:dest.id,party,campaign,currency:c,amount:String(net),notes:note('notes',1000),tags,reference,attachment,splits}),...parts];
  }
  if(kind==='bill'||kind==='expense'||kind==='sale'){
    const sale=kind==='sale',a=kind==='bill'?null:account(),bankCurrency=a?asCurrency(a):undefined;
    const c=sale&&note('currency',3)?currency(note('currency',3)):bankCurrency??currency(str(f,'currency',3));
    const crossCurrency=sale&&bankCurrency!==c,accountRate=crossCurrency?str(f,'accountRate',45):'';
    if(crossCurrency){try{parseRate(accountRate);}catch{return fail('Enter a positive exchange rate for the receiving account.');}}
    const party=optional(sale?'client':'supplier','party'),billTo=sale?undefined:optional('client','billTo');
    const raw=f.splits===undefined?[{category:f.category,amount:f.amount}]:f.splits;
    if(!Array.isArray(raw)||!raw.length||raw.length>20)return fail('Use between one and twenty amount rows.');
    const allowed=categoryNames(events,sale);
    const splits=raw.map(row=>{
      if(!obj(row))return fail('Check each amount and category.');
      const choice=str(row,'category',80);
      // Keep accepting the older, saved tax and extra-charge keys for corrections.
      const category=!sale&&paymentExpenseCode(choice)?choice:option(choice,allowed),n=minor(str(row,'amount',22),c);
      return {category,amount:String(n)};
    });
    const total=splits.reduce((sum,row)=>sum+BigInt(row.amount),0n);
    if(total>99999999999999n || (f.amount!==undefined&&minor(str(f,'amount',22),c)!==total))return fail('The amounts must add up to the transaction total.');
    const quote=note('rate');
    const saleValue=(n:bigint):ValuedAmount=>{
      if(crossCurrency&&bankCurrency===base){
        return {amountMinor:n,functionalMinor:convertMinor(n,c,base,accountRate),currency:c,rate:accountRate,rateDate:date,rateSource:'Manual: '+accountRate+' '+base+' per '+c};
      }
      return value(n,c,base,date,quote);
    };
    const gross=saleValue(total);
    let used=0n,carried=0n;
    const lines=splits.map(({category,amount})=>{
      const n=BigInt(amount),v=saleValue(n);
      used+=n;
      const cumulative=divideRoundHalfEven(gross.functionalMinor*used,total);
      const share=cumulative-carried;carried=cumulative;
      if(v.functionalMinor!==share){
        v.functionalMinor=share;v.rate=share?scaleRate(share,n):'0.000000000000000001';
        v.rateSource+=' · split rounding';
      }
      return entry(sale?'income/'+category:paymentExpenseCode(category)??'cost/'+category,sale?'credit':'debit',v);
    });
    const fee=sale?minor(note('fee')||'0',c,true):0n,paymentTax=sale?minor(note('paymentTax')||'0',c,true):0n,
      additionalCharges=sale?minor(note('additionalCharges')||'0',c,true):0n;
    if(sale){
      const [cash,...costParts]=paymentParts(gross,fee,paymentTax,additionalCharges);
      let [feePart,taxPart,chargesPart]=costParts;
      let bankCash=cash!;
      if(crossCurrency){
        const received=convertMinor(cash!.amountMinor,c,bankCurrency!,accountRate);
        if(received<=0n||received>99999999999999n)return fail('The converted amount received must be positive and within the transaction limit.');
        let carrying=cash!.functionalMinor;
        if(bankCurrency===base){
          // The account is in reporting currency, so its balance must equal the actual converted receipt.
          carrying=received;
          const totalCosts=gross.functionalMinor-received,deductions=fee+paymentTax+additionalCharges;
          if(totalCosts<0n)return fail('Check the exchange rate and deducted amounts.');
          let used=0n,allocated=0n;
          [feePart,taxPart,chargesPart]=[fee,paymentTax,additionalCharges].map(n=>{
            if(!n)return undefined;
            used+=n;
            const next=divideRoundHalfEven(totalCosts*used,deductions),part=withCarrying(gross,n,next-allocated);
            allocated=next;return part;
          });
        }
        bankCash={currency:bankCurrency!,amountMinor:received,functionalMinor:carrying,
          rate:carrying?scaleRate(carrying,received):'0.000000000000000001',rateDate:date,
          rateSource:'Converted at '+accountRate+' '+bankCurrency+' per '+c};
      }
      lines.push(entry(cashCode(a!.id),'debit',bankCash));
      if(feePart)lines.push(entry('fees','debit',feePart));
      if(taxPart)lines.push(entry('payment-tax','debit',taxPart));
      if(chargesPart)lines.push(entry('payment-extra-charges','debit',chargesPart));
    }else lines.push(entry(a?cashCode(a.id):'ap','credit',gross));
    const due=kind==='bill'?dateValue(str(f,'due',10)):undefined;
    if(due&&due<date)return fail('Choose a due date on or after the bill date.');
    const tags=[...new Set(note('tags',400).split(',').map(t=>t.trim()).filter(Boolean))];
    if(tags.length>12||tags.some(t=>t.length>50))return fail('Use up to twelve tags, each under 51 characters.');
    return posted(stamp({kind,title:note('title',200)||splits[0].category,party,account:a?.id,currency:c,amount:String(total),
      category:splits.length===1?splits[0].category:'Split',splits,due,campaign:optional('campaign','campaign'),reference:note('reference',260),
      ...(sale?{fee:String(fee),paymentTax:String(paymentTax),additionalCharges:String(additionalCharges),...(crossCurrency?{accountRate}:{})}:{}),
      notes:note('notes',1000),tags,billTo,taxReview:!sale&&f.taxReview===true,attachment:optional('document','attachment')}),lines);
  }
  if(kind==='bill-payment'){
    const bill=ref('bill','target'),a=account();after(bill);
    if(a.currency!==bill.currency)return fail('Choose an account in the bill currency.');
    const c=asCurrency(bill),n=minor(str(f,'amount',22),c);
    return posted(stamp({kind,title:'Bill settlement',party:bill.party,target:bill.id,account:a.id,currency:c,amount:String(n),reference:str(f,'reference',260)}),
      balanceFx([entry('ap','debit',allocated(events,bill,n,'ap',date)),entry(cashCode(a.id),'credit',value(n,c,base,date,note('rate')))],base,date));
  }
  if(kind==='transfer'){
    const source=account(),dest=account('destination');if(source.id===dest.id)return fail('Choose two different accounts.');
    const sc=asCurrency(source),dc=asCurrency(dest),n=minor(str(f,'amount',22),sc),fee=minor(note('fee')||'0',sc,true);
    const actual=minor(str(f,'received',22),dc);if(sc===dc&&n!==actual)return fail('The two transfer amounts must match for the same currency.');
    let sourceQuote=note('rate'),derived=false;
    if(sc===dc&&sc!==base&&!sourceQuote){
      const through=events.filter(row=>row.date<=date),available=balance(through,cashCode(source.id),sc),book=balance(through,cashCode(source.id));
      if(fee||available<n||book<=0n)return fail('Enter an exchange rate when a fee is charged or the account balance does not cover this transfer.');
      sourceQuote=scaleRate(available,book);derived=true;
      try{parseRate(sourceQuote);}catch{return fail('Enter a valid exchange rate for this transfer.');}
    }
    const destQuote=sc===dc?sourceQuote:note('destinationRate');
    const sourceValue=value(n+fee,sc,base,date,sourceQuote),destValue=value(actual,dc,base,date,destQuote);
    if(derived){sourceValue.rateSource='Derived from the source account book value';destValue.rateSource=sourceValue.rateSource;}
    const lines=transferBetweenAccounts({source:cashCode(source.id),destination:cashCode(dest.id),fees:'fees',...fxAccounts},
      {source:sourceValue,destination:destValue,fee:fee?value(fee,sc,base,date,sourceQuote):undefined},base,date);
    return posted(stamp({kind,title:'Account transfer',account:source.id,destination:dest.id,currency:sc,amount:String(n),fee:String(fee),reference:str(f,'reference',260)}),lines);
  }
  if(['opening','contribution','drawings','partner-expense','reimbursement'].includes(kind)){
    const partner=kind==='opening'?undefined:ref('partner','party'),a=kind==='partner-expense'?null:account(),c=a?asCurrency(a):base;
    const n=minor(str(f,'amount',22),c),v=value(n,c,base,date,note('rate')),cash=a?cashCode(a.id):'',pay='partner-payable/'+partner?.id;
    if(kind==='opening'&&events.some(e=>e.kind==='opening'&&e.account===a?.id))return fail('This account already has an opening balance.');
    if(kind==='reimbursement'&&-balance(events,pay)<v.functionalMinor)return fail('Reimbursement exceeds the partner payable.');
    const pair:Record<string,string[]>={opening:[cash,'opening-equity'],contribution:[cash,'capital/'+partner?.id],drawings:['drawings/'+partner?.id,cash],
      'partner-expense':['cost/Partner-paid expenses',pay],reimbursement:[pay,cash]};
    const [dr,cr]=pair[kind];
    return posted(stamp({kind,title:kind.replaceAll('-',' '),party:partner?.id,account:a?.id,currency:c,amount:String(n),reference:str(f,'reference',260)}),
      [entry(dr,'debit',v),entry(cr,'credit',v)]);
  }
  if(kind==='statement'){
    const a=account(),c=asCurrency(a),amount=minor(str(f,'amount',22),c);
    return [stamp({kind,title:str(f,'reference',260),account:a.id,currency:c,amount:String(amount),status:option(str(f,'status'),['in','out'])})];
  }
  if(kind==='match'){
    const s=ref('statement','target'),target=str(f,'destination',110),record=events.find(e=>e.id===target);
    if(!record||isAudit(record))return fail('Choose a recorded account movement.');
    const isDeposit=record.kind==='deposit',groupMember=record.parentDeposit&&events.find(e=>e.id===record.parentDeposit);
    if(groupMember&&groupMember.account===s.account)return fail('Match the whole deposit to the statement.');
    const valid=isDeposit?s.status==='in'&&s.amount===record.amount&&s.currency===record.currency&&s.account===record.account:
      record.journal?.some(l=>l.account_id===cashCode(s.account!)&&l.currency===s.currency&&l.side===(s.status==='in'?'debit':'credit')&&l.amount_minor===s.amount);
    if(!valid)return fail('Account, direction, currency and amount must match.');
    if(events.some(e=>e.kind==='match'&&(e.target===s.id||(e.destination===target&&e.account===s.account))))return fail('This statement line or account movement is already matched.');
    return [stamp({kind,title:'Statement matched',target:s.id,destination:target,account:s.account,reference:s.title})];
  }
  return fail('This action is unavailable.');
}
export function accountKind(code:string){
  if(code.startsWith('cash/')||code==='ar')return 'Asset';
  if(code==='ap'||code==='tax-payable'||code==='advances'||code.startsWith('partner-payable/'))return 'Liability';
  if(code.startsWith('income/')||code==='revenue'||code==='sales-credits'||code==='fx-gain')return 'Income';
  if(isPaymentExpense(code)||code==='fx-loss'||code.startsWith('cost/'))return 'Expense';
  return 'Equity';
}
const labels:Record<string,string>={'tax-payable':'Tax payable',ar:'Accounts receivable',ap:'Accounts payable',advances:'Customer advances',revenue:'Earned service revenue',fees:'Payment fees and manual deductions','payment-tax':'Payment taxes','payment-extra-charges':'Additional payment charges','fx-gain':'Exchange gains','fx-loss':'Exchange losses','sales-credits':'Sales credits','opening-equity':'Opening equity'};
export function accountName(events:Event[],code:string){
  if(labels[code])return labels[code];
  const [part,id]=code.split('/');
  if(part==='cost'||part==='income')return categoryLabel(events,part==='income',id);
  const name=events.find(e=>e.id===id)?.title??id;
  return part==='cash'?name:`${part.replaceAll('-',' ')} · ${name}`;
}
export function financials(events:Event[]){
  const map=new Map<string,bigint>();
  for(const e of events)for(const l of e.journal??[])map.set(l.account_id,(map.get(l.account_id)??0n)+(l.side==='debit'?1n:-1n)*BigInt(l.functional_minor));
  let cash=0n,income=0n,expenses=0n,assets=0n,liabilities=0n,equity=0n;
  for(const [code,n] of map){
    if(code.startsWith('cash/'))cash+=n;
    const kind=accountKind(code);
    if(kind==='Income')income-=n;else if(kind==='Expense')expenses+=n;else if(kind==='Asset')assets+=n;else if(kind==='Liability')liabilities-=n;else equity-=n;
  }
  return {map,cash,income,expenses,profit:income-expenses,assets,liabilities,equity:equity+income-expenses,ar:map.get('ar')??0n,ap:-(map.get('ap')??0n)};
}
