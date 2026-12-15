'use client';
import {useContext,useId,useMemo,useState} from 'react';
import {ChartNoAxesColumnIncreasing,ChartPie} from 'lucide-react';
import {money,workspaceCurrency,type Event} from '../domain/books';
import {divideRoundHalfEven,type Currency} from '../domain/accounting/money';
import {dashboardCharts,type ChartEntry} from '../domain/dashboard-charts';
import {paymentExpenseGroup} from '../domain/payment-expenses';
import {RecordNavigation} from './record-navigation';
import {dashboardText} from './dashboard-language';
import {today} from './forms';

const colors=['#219879','#4877dd','#9a66cc','#e48632','#df5a80','#30a7c5','#7887a1','#ae7d45','#6674c8','#be598c','#829a31','#4c9e9c'];
const dates=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const dateLabel=(date:string)=>dates.format(new Date(date+'T12:00:00Z'));
const fmtPercent=(tenths:bigint)=>String(tenths/10n)+(tenths%10n?'.'+String(tenths%10n):'')+'%';
const abs=(v:bigint)=>v<0n?-v:v;
function ringPath(start:number,end:number){
  const point=(r:number,pos:number)=>[100+r*Math.sin(2*Math.PI*pos),100-r*Math.cos(2*Math.PI*pos)].join(' ');
  const mid=(start+end)/2;
  return 'M '+point(92,start)+' A 92 92 0 0 1 '+point(92,mid)+' A 92 92 0 0 1 '+point(92,end)+' L '+point(66,end)+' A 66 66 0 0 0 '+point(66,mid)+' A 66 66 0 0 0 '+point(66,start)+' Z';
}

function ChartEntries({entries,label,base,urdu,close,paymentBreakdown=false}:{entries:ChartEntry[];label:string;base:Currency;urdu:boolean;close:()=>void;paymentBreakdown?:boolean}){
  const manage=useContext(RecordNavigation),say=(t:string)=>dashboardText(urdu,t);
  const [limit,setLimit]=useState(8);
  // The payment category has several journal accounts, but is one expense per transaction.
  const combined=paymentBreakdown?entries.reduce<ChartEntry[]>((rows,entry)=>{
    const existing=rows.find(row=>row.id===entry.id);
    if(existing)existing.amount+=entry.amount;else rows.push({...entry,account:''});
    return rows;
  },[]):entries;
  const sorted=[...combined].filter(entry=>entry.amount!==0n).sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name));
  const sum=entries.reduce((n,e)=>n+e.amount,0n);
  return <section className="insight-entries" aria-label={label}>
    <header><div><strong>{label}</strong><small>{say('Total')} · {money(sum,base)}</small></div><button className="subbutton" onClick={close}>{say('Close')}</button></header>
    {!sorted.length?<p>{say('No sales recorded in this period.')}</p>:<ul>{sorted.slice(0,limit).map(row=><li key={row.id+':'+row.account}>
      <div>{manage?<button className="entry-title" onClick={()=>manage('manage-record',row.id)}>{row.name}</button>:<b>{row.name}</b>}
      <small>{dateLabel(row.date)}{row.account?' · '+say(row.account):''}</small></div><strong>{money(row.amount,base)}</strong>
    </li>)}</ul>}
    {sorted.length>limit&&<button className="subbutton" onClick={()=>setLimit(n=>n+8)}>{say('Show more entries')}</button>}
  </section>;
}

export function SpendingAndRevenue({events,asOf,urdu,report}:{events:Event[];asOf:string;urdu:boolean;report:(name:string,from:string,to:string)=>void}){
  const base=workspaceCurrency(events),say=(t:string)=>dashboardText(urdu,t),id=useId();
  const [months,setMonths]=useState(12),[selectedCost,setCost]=useState(''),[selectedMonth,setMonth]=useState<number|null>(null),[revenueMonth,setRevenueMonth]=useState('');
  const selectedRevenueMonth=revenueMonth&&revenueMonth<=asOf.slice(0,7)?revenueMonth:asOf.slice(0,7);
  const monthEnd=new Date(Date.UTC(Number(selectedRevenueMonth.slice(0,4)),Number(selectedRevenueMonth.slice(5,7)),0)).toISOString().slice(0,10);
  const revenueAsOf=monthEnd<asOf?monthEnd:asOf;
  const {groups,reductions,net,positiveTotal,expenseRange}=useMemo(()=>dashboardCharts(events,asOf,months),[events,asOf,months]);
  const {monthly}=useMemo(()=>dashboardCharts(events,revenueAsOf,months),[events,revenueAsOf,months]);
  const activeCost=[...groups,...reductions].find(g=>g.key===selectedCost),activeMonth=monthly.find(m=>m.offset===selectedMonth);
  const barsMax=monthly.reduce((max,m)=>abs(m.amount)>max?abs(m.amount):max,0n);
  const wedges=groups.map((group,i)=>{
    const start=groups.slice(0,i).reduce((sum,g)=>sum+g.amount,0n);
    const position=(v:bigint)=>Number(v*1000000000n/positiveTotal)/1000000000;
    return {...group,path:ringPath(position(start),position(start+group.amount)),percentage:divideRoundHalfEven(group.amount*1000n,positiveTotal)};
  });
  const flip=(key:string)=>setCost(old=>old===key?'':key);
  const labels=[revenueAsOf.slice(0,7)===today().slice(0,7)?'This month':'Selected month','Last month','3 months earlier','12 months earlier'];
  return <>
    <section className="panel insight-panel" aria-labelledby={id+'-cost'}>
      <div className="panel-head"><div><h2 id={id+'-cost'}><ChartPie aria-hidden size={20}/>{say('What we spent money on')}</h2>
      <p>{dateLabel(expenseRange.from)} – {dateLabel(asOf)}</p></div>
      <label className="insight-period"><span>{say('Period')}</span><select value={months} onChange={e=>{setMonths(Number(e.target.value));setCost('');}}>{[3,6,12].map(v=><option key={v} value={v}>{v} {say('months')}</option>)}</select></label></div>
      <div className="expense-composition"><div className="donut-frame">
        <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false"><circle cx="100" cy="100" r="79" fill="none" stroke="#e8edf4" strokeWidth="26"/>
          {wedges.map((g,i)=><path key={g.key} d={g.path} fill={colors[i%colors.length]} stroke="white" strokeWidth={wedges.length>1?1.6:0} className={activeCost&&activeCost.key!==g.key?'muted-wedge':''} onClick={()=>flip(g.key)}><title>{say(g.label)+' · '+money(g.amount,base)}</title></path>)}
        </svg><div className="donut-center"><small>{say('Total costs')}</small><b>{money(net,base)}</b></div>
      </div><div className="donut-legend">
        {!groups.length&&!reductions.length&&<p className="empty">{say('No expenses recorded for these dates.')}</p>}
        {wedges.map((g,i)=><button type="button" key={g.key} aria-expanded={activeCost?.key===g.key} onClick={()=>flip(g.key)}>
          <i style={{background:colors[i%colors.length]}} aria-hidden/><span>{say(g.label)}</span><span className="legend-money"><b>{money(g.amount,base)}</b><small>{g.percentage===0n?'<0.1%':fmtPercent(g.percentage)}</small></span></button>)}
        {reductions.length>0&&<><p>{say('The ring shows costs before these reductions.')}</p>{reductions.map(g=><button key={g.key} onClick={()=>flip(g.key)} aria-expanded={activeCost?.key===g.key}><i aria-hidden/><span>{say(g.label)}</span><b>{money(g.amount,base)}</b></button>)}</>}
      </div></div>
      {activeCost&&<ChartEntries key={activeCost.key+expenseRange.from+asOf} entries={activeCost.entries} label={say(activeCost.label)} base={base} urdu={urdu} paymentBreakdown={activeCost.key===paymentExpenseGroup} close={()=>setCost('')}/>}
      <button className="subbutton insight-report" onClick={()=>report('Profit and loss',expenseRange.from,asOf)}>{say('Open income and costs report')}</button>
    </section>
    <section className="panel insight-panel monthly-revenue" aria-labelledby={id+'-revenue'}>
      <div className="panel-head"><div><h2 id={id+'-revenue'}><ChartNoAxesColumnIncreasing aria-hidden size={21}/>{say('Monthly revenue')}</h2>
      <p>{say('What we earned from work after sales credits')} · {base}</p></div><label className="insight-period"><span>{say('Month')}</span><input type="month" aria-label={say('Revenue month')} value={selectedRevenueMonth} max={asOf.slice(0,7)} onChange={e=>{setRevenueMonth(e.target.value);setMonth(null);}}/></label></div>
      <div className="revenue-strip">{monthly.map((m,i)=>{
        const change=m.percent!==null?(m.delta>0n?'+':m.delta<0n?'−':'')+fmtPercent(abs(m.percent)):m.delta===0n?say('No change'):(m.delta>0n?'+':'−')+money(abs(m.delta),base);
        return <button key={m.offset} type="button" onClick={()=>setMonth(v=>v===m.offset?null:m.offset)} aria-expanded={activeMonth?.offset===m.offset}>
          <span>{say(labels[i])}</span><small>{dateLabel(m.range.from)} – {dateLabel(m.range.to)}</small><strong>{money(m.amount,base)}</strong>
          <span aria-hidden className="revenue-track"><i style={{width:(barsMax?Number(abs(m.amount)*10000n/barsMax)/100:0)+'%',background:m.amount<0n?'#c44959':undefined}}/></span>
          <span className="revenue-change" data-sign={m.delta>0n?'up':m.delta<0n?'down':'flat'}>{change}</span>
          <small>{say(m.partial?'vs. same days last month':'vs. previous month')}</small>
        </button>;
      })}</div>
      {activeMonth&&<ChartEntries key={activeMonth.range.from+asOf} entries={activeMonth.entries} label={say('Earned')+' · '+dateLabel(activeMonth.range.from)+' – '+dateLabel(activeMonth.range.to)} base={base} urdu={urdu} close={()=>setMonth(null)}/>}
    </section>
  </>;
}
