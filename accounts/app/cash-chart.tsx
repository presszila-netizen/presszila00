'use client';
import {dashboardText} from './dashboard-language';
import {financials,money,workspaceCurrency,type Event} from '../domain/books';
type Month={start:string;end:string;label:string};
export function CashChart({events,months,open,urdu}:{urdu:boolean;events:Event[];months:Month[];open:(name:string,from:string,to:string)=>void}){
  const say=(text:string)=>dashboardText(urdu,text);
  const base=workspaceCurrency(events),data=months.map(m=>({...m,cash:financials(events.filter(e=>e.date<=m.end)).cash}));
  const high=data.reduce((n,p)=>p.cash>n?p.cash:n,0n),low=data.reduce((n,p)=>p.cash<n?p.cash:n,0n),span=high-low||1n;
  const y=(n:bigint)=>108-Number((n-low)*8800n/span)/100,x=(i:number)=>28+i*544/Math.max(1,data.length-1);
  const points=data.map((p,i)=>x(i)+','+y(p.cash)).join(' '),zero=y(0n);
  return <section className="panel flow-chart"><div className="panel-head"><div><h2>{say('Money in our accounts each month')}</h2><p>{say('Total in bank, cash and PayPal at the end of each month shown')} · {base}</p></div><span className="chart-symbol" aria-hidden>∿</span></div>
    <svg viewBox="0 0 600 125" preserveAspectRatio="none" role="img" aria-label="Monthly closing cash balance. Exact figures are available below.">
      <defs><linearGradient id="cash-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#27c8ac" stopOpacity=".42"/><stop offset="100%" stopColor="#27c8ac" stopOpacity=".05"/></linearGradient></defs>
      {[20,49,78,108].map(v=><line key={v} x1="0" x2="600" y1={v} y2={v} stroke="#d9e9e8" strokeDasharray="4 5"/>)}
      <polygon points={x(0)+','+zero+' '+points+' '+x(data.length-1)+','+zero} fill="url(#cash-fill)"/>
      <polyline points={points} fill="none" stroke="#079582" strokeWidth="3.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
      {data.map((p,i)=><circle key={p.start} cx={x(i)} cy={y(p.cash)} r="4.5" fill="white" stroke="#078572" strokeWidth="2.5"><title>{p.end+' · '+money(p.cash,base)}</title></circle>)}</svg>
    <div className="cash-months">{data.map(m=><button key={m.start} onClick={()=>open('Cash flow statement',m.start,m.end)} aria-label={m.end+' closing cash '+money(m.cash,base)}>{m.label}</button>)}</div>
    <details className="numbers"><summary>{say('See how much was left each month')}</summary><div className="scroll"><table><thead><tr><th>{say('Date')}</th><th>{say('Money left')}</th></tr></thead><tbody>{data.map(p=><tr key={p.start}><td>{p.end}</td><td>{money(p.cash,base)}</td></tr>)}</tbody></table></div></details></section>;
}
