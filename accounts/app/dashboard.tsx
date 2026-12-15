'use client';
import {useState} from 'react';
import {asCurrency,financials,money,openAmount,workspaceCurrency,type Event} from '../domain/books';
import {Wallet,TrendingUp,ReceiptText,Landmark,ArrowUpRight} from 'lucide-react';
import {dashboardText} from './dashboard-language';
import {SpendingAndRevenue} from './dashboard-spending';
import {CashChart} from './cash-chart';
import {MonthlyPerformance} from './monthly-performance';
import {today} from './forms';
export function Dashboard({events,action,report,urdu,readOnly=false}:{readOnly?:boolean;urdu:boolean;events:Event[];action:(s:string)=>void;report:(s:string,from?:string,to?:string)=>void}){
  const say=(text:string)=>dashboardText(urdu,text);
  const [months,setMonths]=useState(6),[until,setUntil]=useState(today());
  const base=workspaceCurrency(events),seen=events.filter(e=>e.date<=until),s=financials(seen),last=new Date(until+'T12:00:00Z');
  const slices=Array.from({length:months},(_,i)=>{
    const start=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth()-months+1+i,1));
    const prefix=start.toISOString().slice(0,7),end=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).toISOString().slice(0,10);
    return {label:new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(start),start:prefix+'-01',end:end<until?end:until,
      values:financials(seen.filter(e=>e.date.startsWith(prefix)))};
  });
  const metricIcons=[Landmark,Wallet,ReceiptText,TrendingUp];
  const metrics:[string,bigint,string,string][]=[[say('Money in our accounts'),s.cash,'Account balances','blue'],[say('Money clients still owe us'),s.ar,'Receivables aging','amber'],[say('Bills we still need to pay'),s.ap,'Payables aging','pink'],[say('Profit after costs'),s.profit,'Profit and loss','green']];
  const overdue=seen.filter(e=>['invoice','bill'].includes(e.kind)&&e.due!<until&&openAmount(seen,e)>0n).sort((a,b)=>a.due!.localeCompare(b.due!));
  return <>{!readOnly&&<div className="quick"><button className="primary" onClick={()=>action('custom-invoice')}>{say('Custom invoice')}</button><button className="secondary" onClick={()=>action('deposit')}>{say('Add deposit')}</button><button className="secondary" onClick={()=>action('expense')}>{say('Add expense')}</button></div>}
    <div className="asof"><span>{say('Show amounts up to')}</span><input aria-label="Dashboard as of date" type="date" value={until} onChange={e=>{if(e.target.value)setUntil(e.target.value);}}/></div>
    <div className="metrics">{metrics.map(([label,amount,target,color],i)=>{const Icon=metricIcons[i];return <button className={'metric '+color} key={label} onClick={()=>report(target,seen.reduce((d,e)=>d<e.date?d:e.date,until),until)}><span className="metric-label"><i><Icon size={18}/></i>{label}</span><b>{money(amount,base)}</b><span className="metric-help">{say(["Recorded book values of bank, cash and PayPal accounts.","Work we billed for and haven’t been paid for yet.","Unpaid bills from people we buy from.","What we earned minus business costs, even if payment comes later."][i])}</span><small>{say('See details')} <ArrowUpRight size={13}/></small></button>;})}</div>
    <div className="columns"><section className="panel"><div className="panel-head"><div><h2>{say('Monthly revenue, expenses and net profit')}</h2><p>{say('Work delivered and costs recorded each month')} · {base}</p></div><select aria-label="Chart period" value={months} onChange={e=>setMonths(Number(e.target.value))}>{[3,6,12].map(n=><option key={n} value={n}>{n} {say('months')}</option>)}</select></div>
      <MonthlyPerformance months={slices} currency={base} urdu={urdu}/></section>
    <section className="panel"><div className="panel-head"><div><h2>{say('Which payments are late?')}</h2><p>{say('Client payments we’re waiting for and bills we need to pay')}</p></div></div>{overdue.length?<div className="aging-list">{overdue.slice(0,6).map(e=><button key={e.id} onClick={()=>report(e.kind==='invoice'?'Receivables aging':'Payables aging',undefined,until)}><span><b>{e.number??e.title}</b><small>{say(e.kind==='invoice'?'Client owes us':'We owe a supplier')} · {say('Due')} {e.due}</small></span><strong>{money(openAmount(seen,e),asCurrency(e))}</strong></button>)}</div>:<p className="empty">{say('No client payments or bills are late on this date.')}</p>}</section></div>
    <div className="secondary-charts"><CashChart urdu={urdu} events={seen} months={slices} open={report}/></div>
    <SpendingAndRevenue events={events} asOf={until} urdu={urdu} report={report}/></>;

}
