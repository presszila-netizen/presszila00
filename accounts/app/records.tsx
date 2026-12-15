'use client';
import {useCompanyBooks} from './company-books';
import {bookUrl} from '../domain/workspace-mode';
import {canManage} from '../domain/record-changes';
import {RecordNavigation} from './record-navigation';
import {useContext,useState} from 'react';
import {accountName,asCurrency,categoryLabel,currencies,money,openAmount,refundableSaleAmount,workspaceCurrency,type Event} from '../domain/books';
import type {Currency} from '../domain/accounting/money';
import {InvoiceDetails} from './invoice-sheet';
import {invoiceView} from '../domain/invoice-view';
import {today} from './forms';
import {matchesRecord} from '../domain/reports';
import {cellText,type ReportTable} from '../domain/files/table';
import {downloadFile} from '../domain/files/download';
export function FileButtons({table,invoice=false}:{table:ReportTable;invoice?:boolean}){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const formats=invoice?['pdf'] as const:['pdf','xlsx','csv'] as const;
  return <div className="downloads">{formats.map(f=><button disabled={busy} key={f} className="subbutton" onClick={async()=>{setError('');setBusy(true);
    try{await downloadFile(table,f);}catch(e){setError(e instanceof Error?e.message:'Download failed.');}finally{setBusy(false);}}}>{invoice?'Download invoice PDF':f==='xlsx'?'Excel':f.toUpperCase()}</button>)}{busy&&<small>Preparing file…</small>}{error&&<small role="alert">{error}</small>}</div>;
}
export function DataTable({table,onRow,stacked=false}:{table:ReportTable;onRow?:(i:number)=>void;stacked?:boolean}){return <div className={'scroll'+(stacked?' account-balances-table':'')}><table><thead><tr>{table.headings.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead><tbody>
  {table.rows.length?table.rows.map((r,i)=><tr key={i} className={onRow?'can-open':''} onClick={onRow?()=>onRow(i):undefined}>{r.map((c,j)=><td key={j} data-label={stacked?table.headings[j]:undefined} className={typeof c==='string'?'':'num'}>{onRow&&j===0?<button className="table-action" onClick={e=>{e.stopPropagation();onRow(i);}}>{cellText(c)}<small>Manage ›</small></button>:cellText(c)}</td>)}</tr>):
    <tr><td colSpan={table.headings.length}>No matching records for this period.</td></tr>}</tbody></table></div>;}
const plainKinds:Record<string,string>={sale:'Paid sale','sale-refund':'Sale refund',expense:'Paid expense',bill:'Unpaid bill at entry',receipt:'Invoice payment',advance:'Advance from client','bill-payment':'Bill payment','apply-advance':'Advance used','period-lock':'Closed period'};
export const kindName=(s:string)=>plainKinds[s]??s.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
export function RecordDetail({record:r,events,onInvoiceCost,onAction,showManage=true}:{showManage?:boolean;onAction?:(kind:string,id:string)=>void;record:Event;events:Event[];onInvoiceCost?:(id:string)=>void}){
  const company=useCompanyBooks();
  const navigate=useContext(RecordNavigation),action=onAction??navigate;
  const name=(id?:string)=>events.find(e=>e.id===id)?.title;
  const accountCurrency=events.find(e=>e.kind==='account'&&e.id===r.account)?.currency??asCurrency(r);
  const paymentCurrency=r.kind==='sale'||r.originalKind==='sale'?asCurrency(r):accountCurrency;
  const bankLine=r.journal?.find(l=>l.account_id==='cash/'+r.account&&l.side===(r.kind==='sale-refund'?'credit':'debit'));
  const changeValue=(key:string,value:unknown,context:Record<string,unknown>)=>{
    const c=typeof context.currency==='string'&&currencies.includes(context.currency as Currency)?context.currency as Currency:asCurrency(r);
    return key==='amount'&&typeof value==='string'&&/^-?\d+$/.test(value)?money(value,c):String(value);
  };
  const category=r.category?categoryLabel(events,r.kind==='sale',r.category):'';
  const fields=[['Recorded by',r.recordedBy],['Date',r.date],['Payment method',r.method],['Time worked',r.minutes?String(r.minutes)+' minutes':''],['Client or supplier',name(r.party)],['Charge to client',name(r.billTo)],['Tags',r.tags?.join(', ')],['US tax review',r.taxReview?'Marked for 1099 review':''],['Notes',r.notes],['Account',name(r.account)],['Destination or advance',name(r.destination)],['Source',name(r.target)],
    ['Campaign',name(r.campaign)],['Due date',r.due],['Reference',r.reference],['Details',r.detail],['Category',category],['Parent category',r.parentCategory?categoryLabel(events,r.kind==='sale-category',r.parentCategory):''],
    ['Payment fee',r.fee&&BigInt(r.fee)>0n?money(r.fee,paymentCurrency):''],['Tax deducted',r.paymentTax&&BigInt(r.paymentTax)>0n?money(r.paymentTax,paymentCurrency):''],['Other charges',r.additionalCharges&&BigInt(r.additionalCharges)>0n?money(r.additionalCharges,paymentCurrency):''],
    [r.kind==='sale-refund'?'Refund paid':'Bank received',['sale','sale-refund'].includes(r.kind)&&r.accountRate&&bankLine?money(bankLine.amount_minor,bankLine.currency):''],['Exchange rate',['sale','sale-refund'].includes(r.kind)&&r.accountRate?r.accountRate+' '+accountCurrency+' per '+asCurrency(r):''],['Instructions',r.instructions],['Terms',r.terms]].filter(x=>x[1]);
  return <div className="record-detail">{r.kind==='payment-deduction'&&<p>Recorded with the original sale or payment. Manage that transaction to change it.</p>}{r.kind==='client'&&action&&<button className="secondary" onClick={()=>action('client-ledger',r.id)}>View client ledger</button>}{showManage&&canManage(r)&&action&&<button className="secondary manage-inline" onClick={()=>action('manage-record',r.id)}>Manage {r.kind==='account'?'account':'record'}</button>}{r.changeBefore&&<details><summary>See original details</summary><dl>{Object.entries(r.changeBefore).filter(([,v])=>v!==undefined&&v!=='').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{changeValue(k,v,r.changeBefore!)}</dd></div>)}</dl></details>}{r.changes&&<details><summary>See saved changes</summary><dl>{Object.entries(r.changes).filter(([,v])=>v!==undefined&&v!=='').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{changeValue(k,v,r.changes!)}</dd></div>)}</dl></details>}<dl>{fields.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    {['invoice','bill','advance'].includes(r.kind)&&<div><dt>Still to pay</dt><dd>{money(openAmount(events,r),asCurrency(r))}</dd></div>}{r.kind==='sale'&&<div><dt>Available to refund</dt><dd>{money(refundableSaleAmount(events,r),asCurrency(r))}</dd></div>}</dl>
    {r.billTo&&['bill','expense'].includes(r.kind)&&(events.some(e=>e.kind==='invoice'&&e.billedExpense===r.id)?<p>Invoiced on {events.find(e=>e.kind==='invoice'&&e.billedExpense===r.id)?.number}</p>:onInvoiceCost?<button className="subbutton" onClick={()=>onInvoiceCost(r.id)}>Invoice this cost</button>:<p>Ready to invoice this client.</p>)}
    {r.attachment&&<a className="subbutton" download href={bookUrl('/api/documents?id='+encodeURIComponent(r.attachment),company)}>Download attached file</a>}
    {r.splits&&<div className="scroll"><table><thead><tr><th>Category</th><th>Amount</th></tr></thead><tbody>{r.splits.map((line,i)=><tr key={i}><td>{['sale','expense','bill'].includes(r.kind)?categoryLabel(events,r.kind==='sale',line.category):line.category}</td><td>{money(line.amount,asCurrency(r))}</td></tr>)}</tbody></table></div>}
    {r.items&&<InvoiceDetails doc={r} events={events} action={action}/>}
    {r.journal&&<details><summary>See the accounting entry</summary><div className="scroll"><table><thead><tr><th>Account</th><th>Side</th><th>Original</th><th>Functional</th></tr></thead><tbody>
      {r.journal.map((l,i)=><tr key={i}><td>{accountName(events,l.account_id)}</td><td>{l.side}</td><td>{l.valuation_only?'Book value only':money(l.amount_minor,l.currency)}</td><td>{money(l.functional_minor,workspaceCurrency(events))}</td></tr>)}</tbody></table></div></details>}
    {r.kind==='document'&&<a className="subbutton" download href={bookUrl('/api/documents?id='+encodeURIComponent(r.id),company)}>Download private file</a>}
  </div>;
}
export function Records({events,rows,empty='No records yet.',withSearch=true,onInvoiceCost,onAction,manageTarget}:{onAction?:(kind:string,id:string)=>void;events:Event[];rows:Event[];empty?:string;withSearch?:boolean;onInvoiceCost?:(id:string)=>void;manageTarget?:(record:Event)=>{kind:string;id:string}|null|undefined}){
  const navigate=useContext(RecordNavigation),action=onAction??navigate;
  const [search,setSearch]=useState(''),[page,setPage]=useState(0);
  const data=[...rows].reverse().filter(r=>!search||matchesRecord(events,r,search));
  const pages=Math.max(1,Math.ceil(data.length/12)),current=Math.min(page,pages-1);
  return <>{withSearch&&<label className="search-label">Search records<input type="search" placeholder="Name, date or reference" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label>}
    {!data.length?<p className="empty">{search?'No matching records.':empty}</p>:<div className="record-list">{data.slice(current*12,current*12+12).map(r=>{const override=manageTarget?.(r),target=override===undefined?(canManage(r)?{kind:'manage-record',id:r.id}:null):override;return <div className="record-row" key={r.id}><details>
      <summary><span><strong>{r.number?r.number+' · ':''}{r.kind.endsWith('-category')?categoryLabel(events,r.kind==='sale-category',r.categoryKey??r.title):r.title}</strong> {r.kind==='partner'&&r.partnerRole&&<span className="role-badge role-editor">{r.partnerRole}</span>}<small>{kindName(r.kind)}{r.archived?' · Archived':''}{r.kind==='invoice'?' · '+invoiceView(events,r,today()).status:''}{r.date?' · '+r.date:''}{r.currency?' · '+r.currency:''}</small></span>
        <b>{r.amount?money(r.amount,asCurrency(r)):r.status??''}</b></summary><RecordDetail record={r} events={events} onInvoiceCost={onInvoiceCost} onAction={onAction} showManage={false}/></details>{action&&target&&<button className="row-manage" aria-label={'Manage '+r.title} onClick={()=>action(target.kind,target.id)}>Manage</button>}</div>;})}</div>}
    {pages>1&&<nav className="pager"><button disabled={!current} onClick={()=>setPage(current-1)}>Previous</button><span>{current+1} of {pages}</span><button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Next</button></nav>}</>;
}
