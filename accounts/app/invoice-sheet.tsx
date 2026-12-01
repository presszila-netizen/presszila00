'use client';
import {useCompanyBooks} from './company-books';
import {logoSource} from '../domain/brand';
import {useState} from 'react';
import {asCurrency,money,type Event} from '../domain/books';
import {invoiceView,type InvoiceView} from '../domain/invoice-view';
import {today} from './forms';

export function InvoiceSheet({v}:{v:InvoiceView}){
  const company=useCompanyBooks();
  return <article className="invoice-sheet" style={{borderColor:v.accent}} aria-label="Client invoice preview">
    <header><div>{v.logo?/* The variable logo is served by the authenticated document endpoint. */
      // eslint-disable-next-line @next/next/no-img-element
      <img className="inv-logo" alt="Company logo" src={logoSource(v.logo,company)}/>:<div className="inv-wordmark" style={{color:v.accent}}>{v.sender}</div>}</div><b className="inv-status">{v.status}</b></header>
    <div className="inv-parties"><div><small>Bill to</small><strong>{v.client||'Client name'}</strong><p>{v.billing}</p></div><div><small>From</small><strong>{v.sender}</strong><p>{v.address}</p></div></div>
    <h3>{v.title||'Invoice'}</h3><div className="inv-meta"><span>Invoice # {v.number}</span><span>Issued {v.issue}</span><span>Due {v.due}</span></div>
    <div className="scroll"><table><thead><tr><th>Item</th><th>Price</th><th>Qty</th><th>Total</th></tr></thead><tbody>{v.rows.map((r,i)=><tr key={i}><td>{r.name&&<strong>{r.name}</strong>}<span>{r.description}</span></td><td>{r.rate}</td><td>{r.quantity}</td><td>{r.total}</td></tr>)}</tbody></table></div>
    <dl className="inv-totals">{v.totals.map(([k,n])=><div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}</dl>
    {v.notes.map(([k,n])=><section key={k}><h4>{k}</h4><p>{n}</p></section>)}
  </article>;
}
export function InvoiceDetails({events,doc,action,expanded=false}:{expanded?:boolean;events:Event[];doc:Event;action?:(kind:string,target:string)=>void}){
  const company=useCompanyBooks();
  const [show,setShow]=useState(expanded),[error,setError]=useState(''),[working,setWorking]=useState(false);
  const v=invoiceView(events,doc,today()),draft=doc.kind==='draft';
  const issued=events.some(e=>e.target===doc.id&&(e.kind==='invoice'||e.originalKind==='invoice')),old=events.some(e=>e.previousDraft===doc.id);
  return <div className="inv-details"><div className="quick">
    <button className="secondary" onClick={()=>setShow(!show)} aria-expanded={show}>{show?'Close client preview':'Preview client view'}</button>
    {action&&draft&&!issued&&!old&&<button className="primary" onClick={()=>action('custom-invoice',doc.id)}>Edit or issue draft</button>}
    {action&&!draft&&v.remaining>0n&&<button className="primary" onClick={()=>action('invoice-payment',doc.id)}>Add payment</button>}
    <button className="secondary" disabled={working} onClick={async()=>{setWorking(true);setError('');try{const {downloadInvoice}=await import('../domain/files/invoice-pdf');await downloadInvoice(v,company);}catch(e){setError(e instanceof Error?e.message:'Could not create the PDF.');}finally{setWorking(false);}}}>{working?'Preparing PDF…':'Download PDF'}</button></div>
    {error&&<p role="alert">{error}</p>}{show&&<InvoiceSheet v={v}/>}
    {!draft&&<details><summary>Sending and online payments</summary><p>You can share the downloaded PDF. Invoice email, recurring invoices and online checkout require the separate accounting deployment.</p></details>}
    <details><summary>Invoice history</summary><ul><li>{doc.date} · {draft?'Draft saved':'Invoice issued'}</li>{v.activity.map(e=><li key={e.id}>{e.date} · {e.kind==='credit'?'Credit applied':e.kind==='apply-advance'?'Advance used':'Payment received'} · {money(e.amount!,asCurrency(e))}</li>)}</ul></details></div>;
}
