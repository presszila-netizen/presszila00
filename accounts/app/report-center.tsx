'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Activity,BookOpen,ChartColumnIncreasing,ChevronRight,Clock,Files,ListFilter,ReceiptText,Search,Wallet} from 'lucide-react';
import {money, type Event} from '../domain/books';
import {buildReport} from '../domain/report-center';
import {defaultOptions,listReports,reportGroups,snapshotKeys,statementKeys,type Columns,type ReportOptions} from '../domain/report-catalog';
import {cellText} from '../domain/files/table';
import {typeLabel} from '../domain/reports';
import {today} from './forms';
import {FileButtons,Records} from './records';

const groupIcons=[ChartColumnIncreasing,BookOpen,Wallet,ReceiptText,Clock];
const memoNotes:Record<string,string>={
  'Income statement % of sales':'Each amount is shown as a share of net sales. A dash means there were no net sales for that column.',
  'Cash flow statement':'Starting with net income, this statement adjusts for unpaid invoices, bills and advances. Internal transfers cancel across accounts. Cash balances use their recorded exchange rates.',
  '1099 summary':'Shows paid expenses and supplier bill payments marked for US 1099 review. Amounts are grouped by payment currency.',
  'Credit card processing':'Includes payments recorded with Card as the payment method. Enter the actual fee when recording a payment.',
  'User summary':'Counts use the date of each recorded transaction.',
  'Payment processing':'Gross, fee and net amounts use the receiving account’s currency.',
};
function Sources({events,ids,label,close}:{events:Event[];ids:string[];label:string;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=ref.current;if(!el)return;if(typeof el.showModal==='function')el.showModal();else el.setAttribute('open','');return()=>{if(typeof el.close==='function'&&el.open)el.close();};},[]);
  const set=new Set(ids);
  return <dialog ref={ref} aria-label="Supporting records" className="source-dialog" onCancel={e=>{e.preventDefault();close();}}>
    <div className="panel-head"><div><h2>Supporting records</h2><p>{label}</p></div><button className="secondary" onClick={close}>Close</button></div>
    <Records events={events} rows={events.filter(e=>set.has(e.id))}/></dialog>;
}
function presets(key:string,day:string,start:string):[string,string]{
  const y=Number(day.slice(0,4)),first=day.slice(0,7)+'-01',prior=new Date(Date.parse(first+'T12:00Z')-86400000).toISOString().slice(0,10);
  if(key==='Last month')return [prior.slice(0,7)+'-01',prior];
  if(key==='Month to date')return [first,day];
  if(key==='Last year')return [(y-1)+'-01-01',(y-1)+'-12-31'];
  if(key==='All dates')return [start,day];return [y+'-01-01',day];
}
export function ReportCenter({events,name,open,from,to,setDates,action,initialClient=''}:{initialClient?:string;events:Event[];name:string;open:(s:string)=>void;from:string;to:string;setDates:(f:string,t:string)=>void;action:(s:string)=>void}){
  const [search,setSearch]=useState(''),[group,setGroup]=useState('All reports');
  const selected=listReports.find(r=>r.key===name);
  if(selected)return <ReportDetail key={name} {...{events,from,to,setDates,action,initialClient}} open={key=>{if(!key){setGroup('All reports');setSearch('');}open(key);}} spec={selected}/>;
  return <div className="report-hub"><div className="report-tools"><label className="report-search"><Search size={19} aria-hidden/><input type="search" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Find a report" placeholder="Find a report"/></label></div>
    <nav className="group-pills" aria-label="Report categories">{['All reports',...reportGroups.map(g=>g.name)].map(g=><button key={g} aria-pressed={group===g} onClick={()=>setGroup(g)}>{g}</button>)}</nav>
    <div className="report-grid">{reportGroups.map((g,i)=>{
      const entries=listReports.filter(r=>r.group===g.name&&(group==='All reports'||group===g.name)&&[r.label,r.key,r.description,r.group].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
      if(!entries.length)return null;const Icon=groupIcons[i];return <section className={'report-group tone-'+g.color} key={g.name}>
        <header><span className="category-icon"><Icon size={22} aria-hidden/></span><h2>{g.name}</h2></header>
        {entries.map(r=><button key={r.key} className="report-link" onClick={()=>open(r.key)}><span><b>{r.label}</b><small>{r.description}</small></span><ChevronRight size={17} aria-hidden/></button>)}</section>;
    })}</div>
    {!listReports.some(r=>(group==='All reports'||group===r.group)&&[r.label,r.key,r.description,r.group].join(' ').toLowerCase().includes(search.trim().toLowerCase()))&&<p className="empty">No reports match this search.</p>}</div>;
}

type DetailProps={initialClient:string;events:Event[];spec:typeof listReports[number];from:string;to:string;setDates:(f:string,t:string)=>void;open:(s:string)=>void;action:(s:string)=>void};
function ReportDetail({events,spec,from,to,setDates,open,action,initialClient}:DetailProps){
  const [settings,setSettings]=useState(()=>({...defaultOptions(from,to),clientId:initialClient,columns:(['Profit and loss','Income statement % of sales','Cash flow statement'].includes(spec.key)?'Monthly':'Total') as Columns}));
  const [tablePage,setTablePage]=useState(0);
  const [source,setSource]=useState<{ids:string[];label:string}|null>(null);
  const change=<K extends keyof ReportOptions>(key:K,val:ReportOptions[K])=>{setTablePage(0);setSettings(s=>({...s,page:0,[key]:val}));};
  const setRange=(a:string,b:string)=>{setDates(a,b);change('page',0);};
  const now=today(),start=events.reduce((d,e)=>e.date<d?e.date:d,now),snapshot=snapshotKeys.includes(spec.key),matrix=statementKeys.includes(spec.key),asOf=snapshot&&(!matrix||settings.columns==='Total');
  const o=useMemo(()=>({...settings,from:asOf&&from>to?to:from,to}),[settings,from,to,asOf]);
  const validDate=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const ledger=spec.key==='Client ledger';
  const clients=useMemo(()=>ledger?events.filter(e=>e.kind==='client').sort((a,b)=>a.title.localeCompare(b.title)):[],[events,ledger]);
  const selectedClient=clients.find(c=>c.id===o.clientId);
  const valid=validDate(to)&&(asOf||validDate(from)&&from<=to);
  const t=useMemo(()=>valid?buildReport(events,spec.key,o):null,[events,spec.key,o,valid]);
  const rowPages=Math.max(1,Math.ceil((t?.rows.length??0)/60)),activePage=Math.min(rowPages-1,tablePage),offset=activePage*60;
  const tags=[...new Set(events.flatMap(e=>e.tags??[]))].sort(),types=[...new Set(events.filter(e=>e.journal||e.kind==='time-entry').map(e=>e.kind))].sort();
  return <div className={'report-detail-page tone-'+spec.color}><nav className="report-rail" aria-label="Other reports"><button className="all-reports" onClick={()=>open('')}><Files size={17}/>All reports</button>
    <h3>{spec.group}</h3>{listReports.filter(r=>r.group===spec.group).map(r=><button aria-current={r.key===spec.key?'page':undefined} key={r.key} onClick={()=>open(r.key)}>{r.label}</button>)}
    <h3>Quick dates</h3>{['This year','Last year','Month to date','Last month','All dates'].map(k=><button key={k} onClick={()=>setRange(...presets(k,now,start))}>{k}</button>)}</nav>
    <div className="report-main"><div className="report-mobile-nav"><button className="secondary" onClick={()=>open('')}>All reports</button><label>Report<select value={spec.key} onChange={e=>open(e.target.value)}>{reportGroups.map(g=><optgroup key={g.name} label={g.name}>{g.reports.map(([key,label])=><option key={key} value={key}>{label}</option>)}</optgroup>)}</select></label></div>
    <div className="report-toolbar"><div className="report-controls">
      {ledger&&<label>Client<select value={o.clientId} onChange={e=>change('clientId',e.target.value)}><option value="">Choose a client</option>{clients.map(c=><option key={c.id} value={c.id}>{c.title}{c.archived?' (archived)':''}</option>)}</select></label>}
      {!asOf&&<label>Start date<input type="date" required value={from} onChange={e=>setRange(e.target.value,to)}/></label>}
      <label>{asOf?'As of':'End date'}<input type="date" required value={to} onChange={e=>setRange(from,e.target.value)}/></label>
      {matrix&&<label>Columns<select value={o.columns} onChange={e=>change('columns',e.target.value as Columns)}>{['Total','Monthly','Quarterly','Yearly'].map(s=><option key={s}>{s}</option>)}</select></label>}
      {['Profit and loss','Income statement % of sales'].includes(spec.key)&&<label>Basis<select value={o.basis} onChange={e=>change('basis',e.target.value as ReportOptions['basis'])}><option>Accrual</option><option>Cash management</option></select></label>}
      {spec.key==='Expense summary'&&<label>Group by<select value={o.group} onChange={e=>change('group',e.target.value as ReportOptions['group'])}><option>Category</option><option>Supplier</option><option>Client</option></select></label>}
      <label className="mobile-presets">Quick dates<select value="" onChange={e=>setRange(...presets(e.target.value,now,start))}><option value="">Choose dates</option>{['This year','Last year','Month to date','Last month','All dates'].map(k=><option key={k}>{k}</option>)}</select></label></div>
      {!ledger&&<details className="more-filters"><summary><ListFilter size={15}/>More filters</summary><div className="report-controls">
      {!snapshot&&<><label>Tag<select value={o.tag} onChange={e=>change('tag',e.target.value)}><option value="">All tags</option>{tags.map(k=><option key={k}>{k}</option>)}</select></label>
        <label>Transaction type<select value={o.type} onChange={e=>change('type',e.target.value)}><option value="">All transactions</option>{types.map(k=><option key={k} value={k}>{typeLabel(k)}</option>)}</select></label></>}
      <label>Totals<select value={o.totals?'Show':'Hide'} onChange={e=>change('totals',e.target.value==='Show')}><option>Show</option><option>Hide</option></select></label></div></details>}</div>
    {!t?<p className="alert" role="alert">Choose valid start and end dates.</p>:ledger&&!selectedClient?<p className="empty">{clients.length?'Choose a client to see their ledger.':'Add a client in Clients to start their ledger.'}</p>:<section className="report-paper">
      <header className="report-heading"><div><p>{events[0]?.title}</p><h2>{ledger?t.title:spec.label}</h2><p>{t.context}</p></div><FileButtons table={t}/></header>
      {spec.key==='Time tracking'&&<button className="primary" onClick={()=>action('time-entry')}><Clock size={16}/> Log time</button>}
      {ledger&&t.clientBalances?.map(b=><section className="client-balances" aria-label={b.currency+' balances'} key={b.currency}>
        <div><span>Unpaid invoices</span><strong>{money(b.unpaid,b.currency)}</strong></div>
        <div><span>Unused advance</span><strong>{money(b.advance,b.currency)}</strong></div>
        <div><span>{b.net<0n?'Credit left for client':b.net>0n?'Client owes you':'Balance'}</span><strong>{money(b.net<0n?-b.net:b.net,b.currency)}</strong></div>
      </section>)}
      {ledger&&t.rows.length>0&&<p className="report-filter-text">A negative balance means the client has credit. Each currency has its own balance.</p>}
      {!ledger&&t.filters?.length? <p className="report-filter-text">{t.filters.join(' · ')}</p>:null}
      {(t.pages??0)>1&&<div className="period-pager"><button disabled={t.page!+1>=t.pages!} onClick={()=>change('page',t.page!+1)}>Earlier columns</button><button disabled={!t.page} onClick={()=>change('page',t.page!-1)}>Later columns</button><small>Exports use the displayed columns.</small></div>}
      {t.sources.some(row=>row.some(ids=>ids.length>0))&&<p className="drill-hint">Select an underlined figure to see its records.</p>}
      <div className="scroll statement-table" tabIndex={0} aria-label={spec.label+' table'}><table><thead><tr>{t.headings.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{t.rows.slice(offset,offset+60).map((r,idx)=>{const i=idx+offset;return <tr className={'row-'+t.styles[i]} key={i}>{t.styles[i]==='section'?<th colSpan={r.length} scope="rowgroup">{cellText(r[0])}</th>:r.map((c,j)=>{const ids=t.sources[i]?.[j],txt=cellText(c),numeric=typeof c!=='string'||txt.endsWith('%');
        return <td key={j} className={numeric?(txt.startsWith('-')?'num negative':'num'):''}>{ids?.length&&(numeric||!matrix&&j===0||spec.key==='User summary'&&j>0)?<button className="source-cell" title="View supporting records" onClick={()=>setSource({ids,label:[spec.label,cellText(r[0]),t.headings[j]].filter(Boolean).join(' · ')})}>{txt||'View'}</button>:txt}</td>;})}</tr>;})}</tbody></table></div>
      {rowPages>1&&<nav className="pager" aria-label="Report rows"><button disabled={!activePage} onClick={()=>setTablePage(activePage-1)}>Previous rows</button><span>{activePage+1} of {rowPages}</span><button disabled={activePage+1>=rowPages} onClick={()=>setTablePage(activePage+1)}>Next rows</button></nav>}
      {!t.rows.length&&<p className="empty">{ledger?'No posted client entries through '+to+'.':'No matching records for these dates and filters.'}</p>}
      {memoNotes[spec.key]&&<p className="report-note"><Activity size={16} aria-hidden/>{memoNotes[spec.key]}</p>}
      {o.basis==='Cash management'&&<p className="report-note">Cash management counts delivered sales when paid or covered by an advance, and bills when paid. Unused advances stay separate. Partner-paid expenses count when paid personally. The reconciliation shows the difference from accrual profit.</p>}
    </section>}</div>{source&&<Sources events={events} ids={source.ids} label={source.label} close={()=>setSource(null)}/>}</div>;
}
