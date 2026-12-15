'use client';
import {useCompanyBooks} from './company-books';
import {isAudit} from '../domain/record-changes';
import {useState,type FormEvent} from 'react';
import {RecordPicker,type InlineSave} from './record-picker';
import {convertMinor,parseMinor,formatMinor} from '../domain/accounting/money';
import {activeDraft,asCurrency,balance,cashCode,campaigns,categoryOptions,currencies,money,openAmount,refundableSaleAmount,workspaceCurrency,type Event,type Fields} from '../domain/books';
import {paymentExpenseCode} from '../domain/payment-expenses';
import {AmountInput} from './amount-input';

export const actions:Record<string,string>={
  'time-entry':'Log time','custom-invoice':'Custom invoice','show-invoice':'Invoice details','invoice-payment':'Add payment',deposit:'Add deposit',sale:'Add sale', 'charge-client':'Invoice a client for a cost',setup:'Create test books',client:'Add client',supplier:'Add supplier',partner:'Add partner',campaign:'Create campaign','campaign-status':'Update campaign',
  invoice:'Issue invoice',draft:'Save invoice draft','issue-draft':'Issue saved draft',receipt:'Payment for an invoice',advance:'Money received in advance','apply-advance':'Use an advance on an invoice',
  credit:'Issue credit note',refund:'Refund advance','sale-refund':'Record sale refund',bill:'Add unpaid bill',expense:'Add expense','bill-payment':'Pay supplier bill',
  account:'Add account',opening:'Record opening balance',transfer:'Transfer funds',contribution:'Money a partner put in',drawings:'Money a partner took out',
  'partner-expense':'Record partner-paid expense',reimbursement:'Reimburse partner',statement:'Add statement line',match:'Match statement line','period-lock':'Set period lock',
  'sale-category':'Add income category','expense-category':'Add expense category',
  'payment-expense-name':'Rename payment category',
};
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
type Choice={value:string;label:string};
type Field={key:string;label:string;kind?:'select'|'date'|'amount'|'long'|'check';choices?:Choice[];optional?:boolean;hint?:string;entity?:string};
const text=(key:string,label:string,optional=false):Field=>({key,label,optional});
const amt=(key:string,label:string,optional=false):Field=>({key,label,kind:'amount',optional});
const pick=(key:string,label:string,choices:Choice[],optional=false,entity?:string):Field=>({key,label,kind:'select',choices,optional,entity});
const choices=(values:readonly string[]):Choice[]=>values.map(value=>({value,label:value}));
const asDate=(key:string,label:string):Field=>({key,label,kind:'date'});
function fieldList(kind:string,events:Event[],v:Record<string,string|boolean>,company:boolean):Field[]{
  const c=workspaceCurrency(events),rows=(type:string)=>events.filter(e=>e.kind===type&&!e.archived),which=(key:string)=>events.find(e=>e.id===v[key]);
  const list=(type:string)=>rows(type).map(e=>({value:e.id,label:e.title+(e.currency?' · '+e.currency:'')}));
  const open=(type:string)=>rows(type).filter(e=>openAmount(events,e)>0n).map(e=>({value:e.id,label:[e.number,e.title,money(openAmount(events,e),asCurrency(e))].filter(Boolean).join(' · ')}));
  const acc=()=>pick('account','Account',list('account'),false,'account'),party=(type:string)=>pick('party',type[0].toUpperCase()+type.slice(1),list(type),false,type);
  const currencyPicker=()=>pick('currency','Currency',choices(currencies)),cmp=()=>pick('campaign','Campaign',list('campaign'),true,'campaign');
  const rate=(code:unknown,key='rate'):Field[]=>code&&code!==c?[{...amt(key,`${code} per 1 ${c}`),hint:'Use the exchange rate on this date.'}]:[];
  const evidence=()=>text('reference','Receipt or bank reference');
  const d=asDate('date','Date'),a=which('account'),inv=which('target');
  if(kind==='setup')return [text('title',company?'Business name':'Test business name'),pick('currency','Main currency for reports',choices(['USD','PKR'])),asDate('date','Starting date'),
    {key:'legal',label:company?'Legal or billing details for invoices':'Legal or billing details for test invoices',kind:'long',optional:true},{key:'instructions',label:company?'Payment instructions':'Test payment instructions',kind:'long',optional:true},
    {key:'samples',label:'Include a fictional client, supplier and unpaid invoice of 300 in my chosen currency',kind:'check',optional:true}];
  if(['client','supplier','partner','campaign','account'].includes(kind))return [text('title',kind==='account'?'Account name':'Name'),...(kind==='account'?[currencyPicker()]:[]),...(kind==='partner'?[text('partnerRole','Role title (optional)',true)]:[]),{...text('detail','Notes or contact details',true),kind:'long'},d];
  if(kind==='sale-category'||kind==='expense-category')return [text('title','Category name'),pick('parentCategory','Parent category',categoryOptions(events,kind==='sale-category').filter(c=>!paymentExpenseCode(c.value)),true),d];
  if(kind==='payment-expense-name')return [text('title','Category name')];
  if(kind==='time-entry')return [d,text('title','Work done'),amt('minutes','Minutes worked'),pick('party','Client',list('client'),true,'client'),cmp()];
  if(kind==='campaign-status')return [pick('target','Campaign',list('campaign'),false,'campaign'),pick('status','Delivery stage',choices(campaigns)),text('reference','Delivery link or reference',true),d];
  if(kind==='draft'||kind==='invoice')return [party('client'),text('title','Invoice title'),currencyPicker(),...rate(v.currency),d,asDate('due','Due date'),cmp(),
    {...text('terms','Invoice terms',true),kind:'long'},...(kind==='invoice'?[{key:'confirmed',label:'I confirm that the service has been delivered.',kind:'check'} as Field]:[])];
  if(kind==='issue-draft')return [pick('target','Draft',rows('draft').filter(e=>activeDraft(events,e)).map(e=>({value:e.id,label:e.title}))),d,{key:'confirmed',label:'I confirm that the service has been delivered.',kind:'check'}];
  if(kind==='receipt'||kind==='advance')return [kind==='receipt'?pick('target','Open invoice',open('invoice')):party('client'),acc(),pick('method','Payment method',choices(['Card','Bank transfer','Cash','PayPal','Other']),true),
    amt('amount',kind==='receipt'?'Amount paid towards invoice ('+(inv?.currency??c)+')':'Amount received before fees ('+(a?.currency??c)+')'),
    ...(kind==='receipt'&&a&&inv&&inv.currency!==a.currency?[amt('received','Actual gross received ('+a.currency+')')]:[]),amt('fee','Payment fee deducted ('+(a?.currency??c)+')',true),
    amt('paymentTax','Tax deducted ('+(a?.currency??c)+')',true),amt('additionalCharges','Other charges deducted ('+(a?.currency??c)+')',true),
    ...rate(a?.currency),evidence(),d];
  if(kind==='apply-advance')return [pick('destination','Available advance',open('advance')),pick('target','Open invoice',open('invoice')),amt('amount','Amount to use'),d];
  if(kind==='sale-refund'){
    const sale=inv?.kind==='sale'?inv:undefined,source=sale?asCurrency(sale):undefined,bank=a?asCurrency(a):undefined,cross=!!source&&!!bank&&source!==bank;
    const available=rows('sale').filter(s=>refundableSaleAmount(events,s)>0n||s.id===v.target);
    return [pick('target','Sale to refund',available.map(s=>({value:s.id,label:[s.date,s.title,events.find(e=>e.id===s.party)?.title,money(refundableSaleAmount(events,s),asCurrency(s))+' available'].filter(Boolean).join(' · ')}))),
      pick('account','Refund paid from',list('account'),false,'account'),amt('amount','Refund amount'+(source?' ('+source+')':'')),
      ...(cross?[{...amt('accountRate',bank+' for 1 '+source),hint:'Use the exchange rate applied to this refund.'}]:[]),
      ...(bank&&bank!==c&&!(cross&&source===c)?rate(bank):[]),text('reference','Refund reference or note',true),d];
  }
  if(kind==='credit'||kind==='refund')return [pick('target',kind==='credit'?'Open invoice':'Unused advance',open(kind==='credit'?'invoice':'advance')),
    ...(kind==='refund'?[acc(),...rate(a?.currency)]:[]),amt('amount','Amount'),text('reference','Reason and reference'),d];
  if(kind==='charge-client'){
    const costs=events.filter(e=>['bill','expense'].includes(e.kind)&&e.billTo&&!events.some(i=>i.kind==='invoice'&&i.billedExpense===e.id));
    return [pick('target','Cost to charge',costs.map(e=>({value:e.id,label:e.title+' · '+(events.find(p=>p.id===e.billTo)?.title??'')+' · '+money(e.amount!,asCurrency(e))}))),d,asDate('due','Payment due'),...rate(inv?.currency),{key:'confirmed',label:'The work is complete and I want to issue this invoice.',kind:'check'}];
  }
  if(kind==='bill-payment')return [pick('target','Open bill',open('bill')),acc(),amt('amount','Amount paid'),...rate(a?.currency),evidence(),d];
  if(kind==='transfer'){
    const dest=which('destination'),same=!!a&&!!dest&&a.currency===dest.currency;
    let carriesBook=false;
    if(same&&a){try{const amount=parseMinor(String(v.amount||'0'),asCurrency(a)),fee=parseMinor(String(v.fee||'0'),asCurrency(a));
      const through=events.filter(e=>e.date<=String(v.date));carriesBook=amount>0n&&fee===0n&&balance(through,cashCode(a.id),asCurrency(a))>=amount&&balance(through,cashCode(a.id))>0n;
    }catch{/* Wait for a valid transfer amount. */}}
    const sourceRates=same&&carriesBook?[]:rate(a?.currency).map(field=>same?{...field,hint:'Enter the rate if there is a fee or the transfer is more than the available balance.'}:field);
    return [pick('account','From account',list('account'),false,'account'),pick('destination','To account',list('account'),false,'account'),
      amt('amount','Amount sent before fees ('+(a?.currency??c)+')'),{...amt('received','Actual amount received ('+(dest?.currency??c)+')'),...(same?{hint:'The same amount is received when both accounts use the same currency.'}:{})},amt('fee','Actual source fee',true),
      ...sourceRates,...(a?.currency!==dest?.currency?rate(dest?.currency,'destinationRate'):[]),evidence(),d];
  }
  if(['opening','contribution','drawings','partner-expense','reimbursement'].includes(kind))return [...(kind==='opening'?[]:[party('partner')]),...(kind==='partner-expense'?[]:[acc()]),
    amt('amount','Amount ('+(a?.currency??c)+')'),...rate(a?.currency),evidence(),d];
  if(kind==='statement')return [acc(),pick('status','Direction',[{value:'in',label:'Money in'},{value:'out',label:'Money out'}]),amt('amount','Statement amount'),evidence(),d];
  if(kind==='match')return [pick('target','Unmatched statement line',rows('statement').filter(s=>!events.some(e=>e.kind==='match'&&e.target===s.id)).map(s=>({value:s.id,label:s.title+' · '+s.status+' · '+money(s.amount!,asCurrency(s))}))),
    pick('destination','Existing account movement',events.filter(e=>!isAudit(e)&&(e.kind==='deposit'||e.journal?.some(l=>l.account_id.startsWith('cash/')&&(!e.parentDeposit||e.kind==='transfer'&&l.side==='credit')))).map(e=>({value:e.id,label:[e.date,e.title,e.reference].filter(Boolean).join(' · ')}))),d];
  if(kind==='period-lock')return [asDate('due','Lock all postings through'),text('reason','Reason for closing or reopening'),d];
  return [];
}

export function EntryForm({kind,events,busy,onSave,onCancel,initialTarget='',initial={},formId,submitLabel}:{formId?:string;initial?:Fields;submitLabel?:string;initialTarget?:string;kind:string;events:Event[];busy:boolean;onSave:InlineSave;onCancel?:()=>void}){
  const company=useCompanyBooks();
  const base=workspaceCurrency(events),now=today();
  const target=events.find(e=>e.id===initialTarget);
  const [v,setV]=useState<Record<string,string|boolean>>({date:now,due:now,target:initialTarget,account:kind==='sale-refund'?target?.account??'':'',currency:kind==='setup'&&company?'':base,title:kind==='setup'?(company?'PRESSZILA':'PRESSZILA Test Books'):'',samples:!company,fee:'0.00',amount:kind==='receipt'&&target?formatMinor(openAmount(events,target),asCurrency(target)):'',...Object.fromEntries(Object.entries(initial).filter(([,v])=>typeof v==='string'||typeof v==='boolean'))});
  const [lines,setLines]=useState([{description:'',quantity:'1',unit:''}]);
  const fields=fieldList(kind,events,v,company).filter(f=>!company||f.key!=='samples');
  const change=(k:string,val:string|boolean)=>setV(old=>{
    if(kind==='sale-refund'&&k==='target'&&val!==old.target){const sale=events.find(e=>e.kind==='sale'&&e.id===val);return {...old,target:val,account:sale?.account??'',amount:'',accountRate:'',rate:''};}
    if(kind==='sale-refund'&&k==='account'&&val!==old.account)return {...old,account:val,accountRate:'',rate:''};
    if(kind==='transfer'){
      const next={...old,[k]:val},source=events.find(e=>e.kind==='account'&&e.id===next.account),dest=events.find(e=>e.kind==='account'&&e.id===next.destination);
      const oldSource=events.find(e=>e.kind==='account'&&e.id===old.account),oldDest=events.find(e=>e.kind==='account'&&e.id===old.destination);
      const same=!!source&&!!dest&&source.currency===dest.currency,wasSame=!!oldSource&&!!oldDest&&oldSource.currency===oldDest.currency;
      if(same&&['account','destination','amount'].includes(k))next.received=String(next.amount??'');
      if(!same&&wasSame&&['account','destination'].includes(k))next.received='';
      if(['account','destination'].includes(k)&&val!==old[k]){next.rate='';next.destinationRate='';}
      return next;
    }
    return {...old,[k]:val};
  });
  const invoice=kind==='invoice'||kind==='draft';
  const payment=kind==='receipt'||kind==='advance';
  const receiving=events.find(e=>e.kind==='account'&&e.id===v.account);
  const transferDestination=kind==='transfer'?events.find(e=>e.kind==='account'&&e.id===v.destination):undefined;
  const sameTransferCurrency=kind==='transfer'&&!!receiving&&!!transferDestination&&asCurrency(receiving)===asCurrency(transferDestination);
  const paymentCurrency=receiving?asCurrency(receiving):base;
  const paymentInvoice=events.find(e=>e.kind==='invoice'&&e.id===v.target);
  const grossText=kind==='receipt'&&receiving&&paymentInvoice&&asCurrency(paymentInvoice)!==paymentCurrency?v.received:v.amount;
  let netReceived:bigint|null=null;
  if(payment&&typeof grossText==='string'&&grossText){
    try{
      const gross=parseMinor(grossText,paymentCurrency);
      const charges=['fee','paymentTax','additionalCharges'].map(key=>parseMinor(String(v[key]||'0'),paymentCurrency));
      if(gross>0n&&charges.every(n=>n>=0n)&&charges.reduce((sum,n)=>sum+n,0n)<gross)netReceived=gross-charges.reduce((sum,n)=>sum+n,0n);
    }catch{/* The server validates incomplete amounts on submission. */}
  }
  const refundSale=kind==='sale-refund'?events.find(e=>e.kind==='sale'&&e.id===v.target):undefined;
  let refundPaid:bigint|null=null;
  if(refundSale&&receiving&&typeof v.amount==='string'){
    try{const n=parseMinor(v.amount,asCurrency(refundSale));const converted=asCurrency(refundSale)===paymentCurrency?n:convertMinor(n,asCurrency(refundSale),paymentCurrency,String(v.accountRate??''));if(n>0n&&converted>0n)refundPaid=converted;}catch{/* Wait for valid refund amounts and exchange rate. */}
  }
  let invoiceTotal:bigint|null=0n;
  if(invoice){try{for(const line of lines){const q=Number(line.quantity);if(!Number.isInteger(q)||q<1||q>999)throw Error();const unit=parseMinor(line.unit||'0',base);if(unit<0n)throw Error();invoiceTotal+=BigInt(q)*unit;}}catch{invoiceTotal=null;}}
  function submit(e:FormEvent){e.preventDefault();if(busy)return;const values:Fields={};
    for(const f of fields)values[f.key]=v[f.key]??(f.kind==='check'?false:'');
    if(kind==='payment-expense-name')values.date=now;
    if(invoice)values.items=lines;void onSave(kind,values);}
  return <form id={formId} onSubmit={submit} className="entry-form">
    {sameTransferCurrency&&<p>Both accounts use {asCurrency(receiving!)}. With enough balance and no fee, the existing book value follows the money and no new exchange rate is needed.</p>}
    {kind==='sale-refund'&&<p>Record money already returned to a client. The original payment fee, tax and other deductions stay recorded as expenses.</p>}
    {refundSale&&<p>Available to refund: <strong>{money(refundableSaleAmount(events,refundSale),asCurrency(refundSale))}</strong></p>}
    <div className="fields">{fields.map(f=>f.entity?<RecordPicker key={f.key} label={f.label} choices={f.choices??[]} entity={f.entity} value={String(v[f.key]??'')} required={!f.optional} busy={busy} date={String(v.date)} base={base} save={onSave} onChange={val=>change(f.key,val)}/>:<label key={f.key} className={f.kind==='long'||f.kind==='check'?'wide':''}>
      {f.kind==='check'?<span className="checkbox"><input type="checkbox" required={!f.optional} checked={!!v[f.key]} onChange={e=>change(f.key,e.target.checked)}/>{f.label}</span>:
        <><span>{f.label}{f.optional?' (optional)':''}</span>{f.kind==='select'?<select required={!f.optional} value={String(v[f.key]??'')} onChange={e=>change(f.key,e.target.value)}>
          <option value="">{f.optional?'None':'Choose…'}</option>{f.choices?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:
          f.kind==='long'?<textarea rows={2} maxLength={1000} value={String(v[f.key]??'')} onChange={e=>change(f.key,e.target.value)}/>:
          f.kind==='amount'?<AmountInput required={!f.optional} readOnly={sameTransferCurrency&&f.key==='received'} maxLength={45} value={String(v[f.key]??'')} onChange={value=>change(f.key,value)}/>:
          <input required={!f.optional} type={f.kind==='date'?'date':'text'} maxLength={260} value={String(v[f.key]??'')} onChange={e=>change(f.key,e.target.value)}/>}
          {f.hint&&<small>{f.hint}</small>}
          {f.kind==='select'&&!f.optional&&!f.choices?.length&&<small>{f.label==='Cost to charge'?'No costs are waiting to be invoiced. Choose a client under “Charge this cost to a client” when adding an expense.':'No matching records are available to choose.'}</small>}</>}
    </label>)}</div>
    {invoice&&<fieldset className="lineitems"><legend>Line items</legend>{lines.map((l,i)=><div className="line" key={i}>
      {(['description','quantity','unit'] as const).map((k,j)=><label key={k}>{['Description','Quantity','Price each'][j]}{k==='unit'?<AmountInput required aria-label={'Price each for line '+(i+1)} maxLength={22} value={l.unit} onChange={value=>setLines(old=>old.map((r,n)=>n===i?{...r,unit:value}:r))}/>:
        <input required aria-label={['Description','Quantity','Price each'][j]+' for line '+(i+1)} type={k==='quantity'?'number':'text'} min={k==='quantity'?1:undefined} max={k==='quantity'?999:undefined} maxLength={k==='description'?350:22}
        value={l[k]} onChange={e=>setLines(old=>old.map((r,n)=>n===i?{...r,[k]:e.target.value}:r))}/>}</label>)}
      {lines.length>1&&<button type="button" className="linkbutton" onClick={()=>setLines(old=>old.filter((_,n)=>n!==i))}>Remove</button>}</div>)}
      <button type="button" className="subbutton" disabled={lines.length>=20} onClick={()=>setLines(old=>[...old,{description:'',quantity:'1',unit:''}])}>Add line item</button></fieldset>}
    {invoice&&<div className="tx-total"><span>Invoice total</span><strong aria-live="polite">{invoiceTotal===null?'Check amounts':money(invoiceTotal,String(v.currency) as typeof base)}</strong></div>}
    {payment&&<div className="tx-total"><span>Net received after deductions</span><strong aria-live="polite">{netReceived===null?'Enter valid amounts':money(netReceived,paymentCurrency)}</strong></div>}
    {kind==='sale-refund'&&<div className="tx-total"><span>Refund paid from account</span><strong aria-live="polite">{refundPaid===null?'Enter refund details':money(refundPaid,paymentCurrency)}</strong></div>}
    <div className="form-actions"><button className="primary" disabled={busy}>{busy?'Saving…':submitLabel??actions[kind]}</button>{onCancel&&<button className="secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>}</div>
  </form>;
}
