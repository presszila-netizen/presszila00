'use client';
import {useRef,useState,type FormEvent} from 'react';
import {categoryOptions,currencies,workspaceCurrency,asCurrency,openAmount,money,type Fields,type Event} from '../domain/books';
import {convertMinor,parseMinor,formatMinor,type Currency} from '../domain/accounting/money';
import {RecordPicker,type InlineSave} from './record-picker';
import {paymentExpenseCode} from '../domain/payment-expenses';

type Row={key:number;amount:string;category:string;type?:string;target?:string;party?:string;source?:string;sourceRate?:string;originalAmount?:string;fee?:string;paymentTax?:string;additionalCharges?:string};
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function TransactionEntry({kind,events,busy,save,cancel,initial={},formId,submitLabel}:{formId?:string;initial?:Fields;submitLabel?:string;kind:'sale'|'expense'|'bill'|'deposit';events:Event[];busy:boolean;save:InlineSave;cancel:()=>void}){
  const deposit=kind==='deposit',sale=kind==='sale',bill=kind==='bill',base=workspaceCurrency(events);
  const input=(k:string,fallback='')=>typeof initial[k]==='string'?String(initial[k]):fallback;
  const [date,setDate]=useState(()=>input('date',day())),[due,setDue]=useState(()=>input('due',day())),[account,setAccount]=useState(input('account')),[billCurrency,setBillCurrency]=useState<Currency>(input('currency',base) as Currency);
  const [saleCurrency,setSaleCurrency]=useState(input('currency')),[accountRate,setAccountRate]=useState(input('accountRate'));
  const [rows,setRows]=useState<Row[]>(()=>Array.isArray(initial.splits)?initial.splits.map((row,key)=>({...row,key})):[{key:0,amount:'',category:''}]),[next,setNext]=useState(rows.length),[details,setDetails]=useState(true);
  const [party,setParty]=useState(input('party')),[campaign,setCampaign]=useState(input('campaign')),[billTo,setBillTo]=useState(input('billTo')),[attachment,setAttachment]=useState(input('attachment'));
  const [title,setTitle]=useState(input('title')),[tags,setTags]=useState(input('tags')),[notes,setNotes]=useState(input('notes')),[tax,setTax]=useState(initial.taxReview===true),[reference,setReference]=useState(input('reference')),[rate,setRate]=useState(input('rate')),[localError,setError]=useState('');
  const [fee,setFee]=useState(input('fee')),[paymentTax,setPaymentTax]=useState(input('paymentTax')),[additionalCharges,setAdditionalCharges]=useState(input('additionalCharges'));
  const extra=useRef<HTMLDivElement>(null);
  const ac=events.find(e=>e.kind==='account'&&e.id===account),bankCurrency=ac?asCurrency(ac):base;
  const currency=bill?billCurrency:sale?(saleCurrency||bankCurrency) as Currency:bankCurrency;
  const crossCurrency=sale&&!!ac&&currency!==bankCurrency;
  const changeAccount=(id:string)=>{
    if(sale&&id!==account){
      if(!saleCurrency&&(rows.some(row=>row.amount.trim())||[fee,paymentTax,additionalCharges].some(value=>value.trim())))setSaleCurrency(currency);
      setRate('');setAccountRate('');
    }
    setAccount(id);
  };
  const changeSaleCurrency=(next:Currency)=>{
    if(next===currency)return;
    if(ac&&currency===bankCurrency&&next===base&&bankCurrency!==base){setAccountRate(rate);setRate('');}
    else if(ac&&currency===base&&next===bankCurrency&&bankCurrency!==base){setRate(accountRate);setAccountRate('');}
    else{setRate('');setAccountRate('');}
    setRows(previous=>previous.map(row=>({...row,amount:''})));
    setFee('');setPaymentTax('');setAdditionalCharges('');
    setSaleCurrency(next);
  };
  const options=(entity:string)=>events.filter(e=>e.kind===entity&&!e.archived).map(e=>({value:e.id,label:e.title+(e.currency?' · '+e.currency:'')}));
  const common={date,base,busy,save};
  const picker=(label:string,entity:string,value:string,onChange:(id:string)=>void,required=false)=><RecordPicker {...common} {...{label,entity,value,onChange,required}} choices={options(entity)}/>;
  const parts=rows.map(r=>{try{return parseMinor(r.amount,currency);}catch{return null;}});
  const invalid=parts.some((n,i)=>rows[i].amount&&(n===null||n<=0n));
  const total=parts.reduce<bigint>((sum,n)=>sum+(n??0n),0n);
  const deduction=(value:string|undefined)=>{try{const n=parseMinor(value||'0',currency);return n<0n?null:n;}catch{return null;}};
  const totalCharges=(items:(bigint|null)[])=>items.reduce<bigint>((sum,n)=>sum+(n??0n),0n);
  const validCharges=(items:(bigint|null)[],gross:bigint|null)=>gross!==null&&gross>0n&&items.every(n=>n!==null)&&totalCharges(items)<gross;
  const saleCharges=[fee,paymentTax,additionalCharges].map(deduction);
  const depositCharges=rows.map(row=>['receipt','advance','sale'].includes(row.type??'')?[row.fee,row.paymentTax,row.additionalCharges].map(deduction):[]);
  const invalidCharges=sale?!validCharges(saleCharges,total):
    deposit&&depositCharges.some((items,i)=>items.length>0&&!validCharges(items,parts[i]));
  const deducted=sale?totalCharges(saleCharges):deposit?depositCharges.reduce((sum,items)=>sum+totalCharges(items),0n):0n;
  let bankReceived:bigint|null=null;
  if(crossCurrency&&!invalid&&!invalidCharges&&total>0n){
    try{const converted=convertMinor(total-deducted,currency,bankCurrency,accountRate);if(converted>0n&&converted<=99999999999999n)bankReceived=converted;}catch{/* Wait until a valid rate is entered. */}
  }
  const update=(key:number,change:Partial<Row>)=>setRows(prev=>prev.map(r=>r.key===key?{...r,...change}:r));
  const submit=(e:FormEvent)=>{e.preventDefault();if(busy)return;
    if(invalid||parts.some(n=>n===null||n<=0n)||rows.some(r=>deposit?!r.type||(r.type==='sale'&&!r.category):!r.category)){setError('Enter a positive amount and choose a category on every row.');return;}
    if(invalidCharges){setError('Enter valid deductions that add up to less than the gross amount.');return;}
    if(crossCurrency&&bankReceived===null){setError('Enter a valid exchange rate that gives a positive amount in the receiving account.');return;}
    setError('');void save(kind,{date,due,account,currency,rate,party,campaign,billTo,attachment,title,tags,notes,taxReview:tax,reference,...(sale?{fee,paymentTax,additionalCharges,accountRate}:{}),
      amount:formatMinor(total,currency),splits:rows.map(({key,...row})=>{void key;return row;})});};
  const upload=async(file?:File)=>{if(!file||busy)return;setError('');
    if(file.size>2097152){setError('Choose a receipt up to 2 MB.');return;}
    const id=await save('document',{date},file,true);if(id)setAttachment(id);};
  return <form id={formId} onSubmit={submit} className="tx-form">
    {deposit&&<p>Choose why the money came in for each part of the deposit.</p>}
    {sale&&<p>Use this for work you delivered and got paid for. For an existing invoice, choose “Payment for an invoice” in Sales.</p>}
    <div className="fields"><label>Date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
    {bill?<label>Bill currency<select value={currency} onChange={e=>setBillCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>:
      picker(deposit?'Paid to account':sale?'Money went into':'Paid from','account',account,changeAccount,true)}
    {sale&&<label>Sale currency<select value={currency} onChange={e=>changeSaleCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c}>{c}</option>)}</select><small>Enter the sale and deductions in this currency. Changing it clears those amounts so you can enter them again.</small></label>}
    {bill&&<label>Pay by<input type="date" min={date} required value={due} onChange={e=>setDue(e.target.value)}/></label>}
    {crossCurrency&&<label>{bankCurrency} for 1 {currency}<input inputMode="decimal" required value={accountRate} onChange={e=>setAccountRate(e.target.value)}/><small>Use the exchange rate applied to this payment.</small></label>}
    {currency!==base&&(!sale||!ac||currency===bankCurrency||bankCurrency!==base)&&<label>{currency} for 1 {base}<input inputMode="decimal" required value={rate} onChange={e=>setRate(e.target.value)}/><small>Use the exchange rate on this date for reports.</small></label>}</div>
    {deposit&&picker('Client','client',party,setParty,rows.some(r=>r.type==='advance'))}
    <fieldset className="split-box"><legend>{deposit?'Deposit details':sale?'What did you sell?':bill?'What is the bill for?':'What did you pay for?'}</legend>
    {rows.map((r,i)=><div className={'split-row'+(deposit?' deposit-row':'')} key={r.key}><label>Amount ({currency})<input aria-label={'Amount for row '+(i+1)} inputMode="decimal" placeholder="0.00" required maxLength={22} value={r.amount} onChange={e=>update(r.key,{amount:e.target.value})}/></label>
      {deposit&&<label>Category<select required value={r.type??''} onChange={e=>update(r.key,{type:e.target.value,target:'',source:'',category:'',party:'',originalAmount:'',sourceRate:'',fee:'',paymentTax:'',additionalCharges:''})}>
        <option value="">Choose why money came in</option><option value="receipt">Payment for an invoice</option><option value="advance">Client advance for future work</option><option value="sale">Paid for delivered work</option><option value="contribution">Money a partner put in</option><option value="transfer">Transfer from another account</option></select></label>}
      {(!deposit||r.type==='sale')&&<RecordPicker {...common} label={deposit?'Sale category':'Category'} required entity={sale||deposit?'sale-category':'expense-category'} value={r.category} onChange={category=>update(r.key,{category})}
        choices={categoryOptions(events,sale||deposit)}/>}
      {deposit&&r.type==='receipt'&&<RecordPicker {...common} label="Invoice" required value={r.target??''} onChange={target=>update(r.key,{target,originalAmount:''})} choices={events.filter(v=>v.kind==='invoice'&&openAmount(events,v)>0n&&(!party||v.party===party)).map(v=>({value:v.id,label:v.number+' · '+v.detail+' · '+money(openAmount(events,v),asCurrency(v))}))}/>}
      {deposit&&r.type==='contribution'&&picker('Partner','partner',r.party??'',party=>update(r.key,{party}),true)}
      {deposit&&r.type==='transfer'&&<RecordPicker {...common} label="From account" entity="account" required value={r.source??''} onChange={source=>update(r.key,{source,originalAmount:'',sourceRate:''})} choices={options('account').filter(o=>o.value!==account)}/>}
      {deposit&&['receipt','advance','sale'].includes(r.type??'')&&(['fee','paymentTax','additionalCharges'] as const).map((field,index)=><label key={field}>{['Fee deducted','Tax deducted','Other charges deducted'][index]} ({currency})<input inputMode="decimal" placeholder="0.00" maxLength={22} value={r[field]??''} onChange={e=>update(r.key,{[field]:e.target.value})}/></label>)}
      {deposit&&(()=>{const other=events.find(v=>v.id===(r.type==='receipt'?r.target:r.type==='transfer'?r.source:undefined));if(!other||other.currency===currency)return null;
        return <><label>{r.type==='receipt'?'Amount paid on invoice':'Amount sent'} ({other.currency})<input required inputMode="decimal" value={r.originalAmount??''} onChange={e=>update(r.key,{originalAmount:e.target.value})}/></label>
        {r.type==='transfer'&&other.currency!==base&&<label>{other.currency} for 1 {base}<input required inputMode="decimal" value={r.sourceRate??''} onChange={e=>update(r.key,{sourceRate:e.target.value})}/></label>}</>;})()}
      {rows.length>1&&<button type="button" className="linkbutton" aria-label={'Remove row '+(i+1)} onClick={()=>setRows(prev=>prev.filter(x=>x.key!==r.key))}>Remove</button>}</div>)}
    <button type="button" className="subbutton" disabled={rows.length>=20} onClick={()=>{setRows(old=>[...old,{key:next,amount:'',category:''}]);setNext(n=>n+1);}}>+ Add split</button></fieldset>
    {!sale&&!deposit&&rows.some(row=>paymentExpenseCode(row.category))&&<p>Only enter a fee or tax here if it was not already recorded as a deduction from a payment.</p>}
    {sale&&<fieldset className="split-box"><legend>Deductions from the payment</legend><div className="fields">
      <label>Fee deducted ({currency})<input inputMode="decimal" placeholder="0.00" maxLength={22} value={fee} onChange={e=>setFee(e.target.value)}/></label>
      <label>Tax deducted ({currency})<input inputMode="decimal" placeholder="0.00" maxLength={22} value={paymentTax} onChange={e=>setPaymentTax(e.target.value)}/></label>
      <label>Other charges deducted ({currency})<input inputMode="decimal" placeholder="0.00" maxLength={22} value={additionalCharges} onChange={e=>setAdditionalCharges(e.target.value)}/></label>
      </div><small>Enter amounts deducted from the sale. They are recorded as expenses.</small></fieldset>}
    <button type="button" className="details-toggle" aria-expanded={details} onClick={()=>{const unfinished=extra.current?.querySelector<HTMLInputElement>('input:invalid');if(unfinished){unfinished.reportValidity();return;}setDetails(!details);}}>{details?'Hide extra details':'Show extra details'}</button>
    {details&&<div ref={extra} className="fields extra-details"><label>{deposit?'Deposit name':sale?'Sale name':'Expense name'}<input maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      {!deposit&&picker(sale?'Client':'Supplier',sale?'client':'supplier',party,setParty)}
      {picker('Campaign','campaign',campaign,setCampaign)}
      {!sale&&!deposit&&picker('Charge this cost to a client','client',billTo,setBillTo)}
      <label>Tags<input value={tags} onChange={e=>setTags(e.target.value)} maxLength={400} placeholder="Separate tags with commas"/></label>
      <label>Payment reference<input value={reference} onChange={e=>setReference(e.target.value)} maxLength={260}/></label>
      {!sale&&!deposit&&<label className="checkbox wide"><input type="checkbox" checked={tax} onChange={e=>setTax(e.target.checked)}/>Mark for 1099 review (US tax)</label>}
      <label className="wide">Notes<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={1000}/></label>
      <div className="attachment wide" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void upload(e.dataTransfer.files[0]);}}>
        <label>Attach a receipt or file<input type="file" disabled={busy} accept="application/pdf,image/jpeg,image/png" onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/></label><small>Choose or drop a PDF, JPG or PNG, up to 2 MB.</small>
        {options('document').length>0&&<RecordPicker {...common} label="Saved file" choices={options('document')} value={attachment} onChange={setAttachment}/>}
      </div></div>}
    {localError&&<p role="alert" className="alert">{localError}</p>}
    <div className="tx-total"><span>{deposit?'Gross deposit':sale?'Gross sale':bill?'Bill total':'Expense total'}</span><strong aria-live="polite">{invalid?'Check amounts':money(total,currency)}</strong></div>
    {(sale||deposit)&&<div className="tx-total"><span>Net received after deductions</span><strong aria-live="polite">{invalid||invalidCharges?'Check amounts':money(total-deducted,currency)}</strong></div>}
    {crossCurrency&&<div className="tx-total"><span>Amount into {bankCurrency} account</span><strong aria-live="polite">{bankReceived===null?'Enter amount and exchange rate':money(bankReceived,bankCurrency)}</strong></div>}
    <div className="form-actions"><button type="submit" disabled={busy} className="primary">{busy?'Saving…':submitLabel??(deposit?'Save deposit':sale?'Save sale':bill?'Save bill':'Save expense')}</button><button type="button" disabled={busy} onClick={cancel} className="secondary">Cancel</button></div>
  </form>;
}
