'use client';
import {useState} from 'react';
import {type Event} from '../domain/books';
import {saleKinds,expenseKinds,expenseHistoryRecords,matchesRecord,registerTable,typeLabel} from '../domain/reports';
import {FileButtons,Records} from './records';

export function TransactionRegister({events,sales,onInvoiceCost,onAction}:{onAction:(kind:string,id:string)=>void;events:Event[];sales:boolean;onInvoiceCost:(id:string)=>void}){
  const [query,setQuery]=useState(''),[kind,setKind]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[flag,setFlag]=useState(''),[account,setAccount]=useState('');
  const kinds=sales?saleKinds:[...expenseKinds,'payment-deduction'];
  const rows=sales?events.filter(e=>kinds.includes(e.kind)):expenseHistoryRecords(events);
  const matches=rows.filter(e=>(!kind||e.kind===kind)&&(!from||e.date>=from)&&(!to||e.date<=to)&&(!account||e.account===account)
    &&(!flag||(flag==='tax'?e.taxReview:flag==='unbilled'?e.billTo&&!events.some(i=>i.kind==='invoice'&&i.billedExpense===e.id):e.attachment))&&matchesRecord(events,e,query));
  const valid=!from||!to||from<=to;
  const range=(from||to)?(from||'Start')+' to '+(to||'latest'):'All dates';
  return <section className="panel"><h2>{sales?'Sales history':'Expense history'}</h2>
    <label className="search-label">Search these records<input type="search" value={query} placeholder="Name, category, tag or reference" onChange={e=>setQuery(e.target.value)}/></label>
    <details className="register-filters"><summary>Filter by date, account or type</summary><div className="fields">
      <label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Through<input type="date" min={from} value={to} onChange={e=>setTo(e.target.value)}/></label>
      <label>Type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{kinds.map(k=><option key={k} value={k}>{typeLabel(k)}</option>)}</select></label>
      <label>Account<select value={account} onChange={e=>setAccount(e.target.value)}><option value="">All accounts</option>{events.filter(e=>e.kind==='account').map(e=><option key={e.id} value={e.id}>{e.title} · {e.currency}</option>)}</select></label>
      <label>Show<select value={flag} onChange={e=>setFlag(e.target.value)}><option value="">All records</option><option value="file">With a file</option>{!sales&&<><option value="unbilled">Ready to charge to a client</option><option value="tax">Marked for 1099 review</option></>}</select></label></div></details>
    {(query||kind||from||to||flag||account)&&<button className="linkbutton" onClick={()=>{setQuery('');setKind('');setFrom('');setTo('');setFlag('');setAccount('');}}>Clear filters</button>}
    {valid?<><p>{matches.length} {matches.length===1?'record':'records'}</p><FileButtons table={registerTable(events,matches,sales?'Sales history':'Expense history',range)}/>
      <Records events={events} rows={matches} withSearch={false} empty="No matching records." onInvoiceCost={onInvoiceCost} onAction={onAction}
        manageTarget={r=>r.kind==='payment-deduction'?{kind:'manage-record',id:r.target!}:undefined}/></>:<p role="alert">Choose an end date on or after the start date.</p>}
  </section>;
}
