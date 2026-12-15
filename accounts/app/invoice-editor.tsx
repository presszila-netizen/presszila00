'use client';
import {useState,type FormEvent} from 'react';
import {asCurrency,currencies,money,prepare,workspaceCurrency,type Event} from '../domain/books';
import {formatMinor,parseMinor,type Currency} from '../domain/accounting/money';
import {companyLogo,suppliedLogo} from '../domain/brand';
import {accents,invoiceAmounts} from '../domain/invoice-math';
import {invoiceView} from '../domain/invoice-view';
import {RecordPicker,type InlineSave} from './record-picker';
import {InvoiceSheet} from './invoice-sheet';
import {AmountInput} from './amount-input';
import {today} from './forms';

export function InvoiceEditor({events,draft,busy,save,close,show}:{events:Event[];draft?:Event;busy:boolean;save:InlineSave;close:()=>void;show:(id:string)=>void}){
  const base=workspaceCurrency(events),c=draft?asCurrency(draft):base,company=events[0];
  const [fields,setFields]=useState<Record<string,string>>({date:draft?.date??today(),due:draft?.due??today(),currency:c,rate:draft?.reference??'',title:draft?.title??'',party:draft?.party??'',campaign:draft?.campaign??'',
    sender:draft?.sender??company.title,legal:draft?.legal??company.legal??'',billingAddress:draft?.billingAddress??'',instructions:draft?.instructions??company.instructions??'',terms:draft?.terms??'',notes:draft?.notes??'',
    accent:draft?.accent??'Blue',logo:draft?(draft.logo??''):companyLogo(events),invoiceNumber:draft?.wantedNumber??'',discount:draft?formatMinor(BigInt(draft.discount??'0'),c):'',taxPercent:draft?.taxPercent??''});
  const [items,setItems]=useState(draft?.items?.map((r,key)=>({key,itemName:r.itemName??'',description:r.description,quantity:String(r.quantity),unit:formatMinor(BigInt(r.unit),c)}))??[{key:0,itemName:'',description:'',quantity:'1',unit:''}]);
  const [confirmed,setConfirmed]=useState(false),[preview,setPreview]=useState<Event|null>(null),[error,setError]=useState('');
  const currency=fields.currency as Currency,change=(key:string,val:string)=>setFields(f=>({...f,[key]:val}));
  const picker=(label:string,entity:string,key:string,required=false)=><RecordPicker label={label} entity={entity} required={required} choices={events.filter(e=>e.kind===entity&&!e.archived).map(e=>({label:e.title,value:e.id}))} value={fields[key]} onChange={v=>change(key,v)} busy={busy} date={fields.date} base={base} save={save}/>;
  const field=(label:string,key:string,max=200,type='text',required=false)=><label>{label}{['discount','rate','taxPercent'].includes(key)?<AmountInput required={required} maxLength={max} value={fields[key]} onChange={value=>change(key,value)}/>:<input type={type} required={required} maxLength={max} value={fields[key]} onChange={e=>change(key,e.target.value)}/>}</label>;
  const long=(label:string,key:string,max=1000)=><label>{label}<textarea maxLength={max} rows={2} value={fields[key]} onChange={e=>change(key,e.target.value)}/></label>;
  const update=(key:number,k:string,v:string)=>setItems(old=>old.map(row=>row.key===key?{...row,[k]:v}:row));
  let total='';try{const subtotal=items.reduce((n,r)=>n+BigInt(r.quantity||'0')*parseMinor(r.unit||'0',currency),0n);
    total=money(subtotal===0n&&!fields.discount?0n:invoiceAmounts(subtotal,fields.discount,fields.taxPercent,currency).total,currency);}catch{total='Check amounts';}
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;setError('');
    const mode=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value??'preview';
    const body={...fields,previousDraft:draft?.id??'',confirmed,items:items.map(r=>({itemName:r.itemName,description:r.description||r.itemName,quantity:r.quantity,unit:r.unit}))};
    try{
      if(mode==='invoice'&&!confirmed)throw Error('Confirm the work was delivered before issuing the invoice.');
      const [doc]=prepare(events,mode==='invoice'?'invoice':'draft',body,'preview:current');
      if(mode==='preview'){setPreview(doc);return;}
      const id=await save(mode,body);if(id)show(id);
    }catch(e){setError(e instanceof Error?e.message:'Check the invoice details.');}
  }
  if(preview)return <><div className="quick"><button className="secondary" onClick={()=>setPreview(null)}>Back to editing</button></div><InvoiceSheet v={invoiceView(events,preview,today())}/></>;
  return <form className="custom-invoice entry-form" onSubmit={submit}>
    <div className="fields">{picker('Client','client','party',true)}{field('Invoice title','title',200,'text',true)}
      {field('Invoice number (blank for automatic)','invoiceNumber',50)}<label>Currency<select value={currency} onChange={e=>change('currency',e.target.value)}>{currencies.map(x=><option key={x}>{x}</option>)}</select></label>
      {field('Issue date','date',10,'date',true)}{field('Due date','due',10,'date',true)}{currency!==base&&field(currency+' per 1 '+base,'rate',32,'text',true)}
      {long('Client billing address','billingAddress')}{picker('Campaign','campaign','campaign')}</div>
    <fieldset className="lineitems"><legend>What are you invoicing for?</legend>{items.map((r,i)=><div className="inv-line" key={r.key}>
      <label>Item or service<input aria-label={'Item '+(i+1)} maxLength={120} required={!r.description.trim()} value={r.itemName} onChange={e=>update(r.key,'itemName',e.target.value)}/></label>
      <label>Quantity<input type="number" required min={1} max={999} value={r.quantity} onChange={e=>update(r.key,'quantity',e.target.value)}/></label>
      <label>Price each ({currency})<AmountInput required maxLength={22} value={r.unit} onChange={value=>update(r.key,'unit',value)}/></label>
      <label className="wide">Description (optional)<textarea maxLength={350} rows={2} value={r.description} onChange={e=>update(r.key,'description',e.target.value)}/></label>
      {items.length>1&&<button type="button" className="linkbutton" onClick={()=>setItems(items.filter(x=>x.key!==r.key))}>Remove item</button>}</div>)}
      <button type="button" className="subbutton" disabled={items.length>=20} onClick={()=>setItems([...items,{key:Math.max(...items.map(i=>i.key))+1,itemName:'',description:'',quantity:'1',unit:''}])}>+ Add item</button></fieldset>
    <details className="inv-settings"><summary>Business details, logo and colour</summary><div className="fields">
      {field('Business name shown on invoice','sender',200,'text',true)}{long('Business address and tax details','legal',1200)}
      <label>Invoice colour<select value={fields.accent} onChange={e=>change('accent',e.target.value)}>{Object.keys(accents).map(k=><option key={k}>{k}</option>)}</select></label>
      <label>Saved logo<select value={fields.logo} onChange={e=>change('logo',e.target.value)}><option value="">Use business name</option><option value={suppliedLogo}>PRESSZILA logo</option>{events.filter(e=>e.kind==='document'&&(!e.archived||fields.logo===e.id)&&['image/png','image/jpeg'].includes(e.mime??'')).map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</select></label>
      <label>Upload a logo (PNG or JPG, up to 2 MB)<input type="file" disabled={busy} accept="image/jpeg,image/png" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(file){if(!['image/png','image/jpeg'].includes(file.type)||file.size>2097152){setError('Choose a PNG or JPG up to 2 MB.');return;}const id=await save('document',{date:fields.date},file,true);if(id)change('logo',id);}}}/></label></div></details>
    <details className="inv-settings"><summary>Discount, tax, notes and payment instructions</summary><div className="fields">
      {field('Discount amount ('+currency+')','discount',22)}{field('Tax rate (%)','taxPercent',6)}{long('Note to client','notes')}{long('Payment instructions','instructions',1200)}{long('Terms','terms')}</div></details>
    <div className="tx-total"><span>Invoice total</span><strong aria-live="polite">{total}</strong></div>
    <label className="checkbox"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>The work has been delivered. I am ready to issue this invoice.</label>
    {error&&<p role="alert" className="alert">{error}</p>}
    <div className="quick"><button type="submit" value="preview" className="secondary" disabled={busy}>Preview client view</button><button type="submit" value="draft" className="secondary" disabled={busy}>Save draft</button>
      <button type="submit" value="invoice" className="primary" disabled={busy}>Issue invoice</button><button type="button" className="linkbutton" disabled={busy} onClick={close}>Cancel</button></div>
  </form>;
}
