'use client';
import {accountsPath} from '../path.mjs';
import {useCompanyBooks} from './company-books';
import {bookUrl} from '../domain/workspace-mode';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {activeDraft,categoryOptions,workspaceCurrency,type Fields,type Event as BookEvent} from '../domain/books';
import type {Snapshot} from '../domain/store';
import type {SignedMember} from './team-gate';
import {BrandSettings,LogoImage} from './brand-settings';
import {companyLogo,logoSource,suppliedLogoPath} from '../domain/brand';
import {RoleBadge} from './team-roster';
import {LoginSettings} from './login-settings';
import {ManageRecord} from './manage-record';
import {RecordNavigation} from './record-navigation';
import {ReportCenter} from './report-center';
import {NavIcon} from './nav-icons';
import {tableFor} from '../domain/reports';
import {actions,EntryForm,today} from './forms';
import {InvoiceEditor} from './invoice-editor';
import {InvoiceDetails} from './invoice-sheet';
import {TransactionEntry} from './transaction-entry';
import {BookSearch} from './book-search';
import {TransactionRegister} from './transaction-register';
import {Dashboard} from './dashboard';
import {AccountBalances} from './account-balances';
import {paymentExpenseCode,paymentExpenseLabel,paymentExpenseParts} from '../domain/payment-expenses';
import {isAudit} from '../domain/record-changes';
import {Records,RecordDetail,DataTable} from './records';
const pages=['Dashboard','Clients','Campaigns','Transactions','Sales','Payments','Expenses','Invoices','Categories','Suppliers','Accounts','Reconciliation','Partners','Reports','Documents','Settings'];
const transactionPages=['Transactions','Sales','Payments','Expenses'];
const groups:Record<string,{actions:string[];kinds:string[];description:string}>={
  Clients:{actions:['client'],kinds:['client'],description:'Clients, contact details and statements.'},
  Campaigns:{actions:['campaign','campaign-status'],kinds:['campaign','campaign-status'],description:'Track delivery and link invoices and costs to a campaign.'},
  Invoices:{actions:['custom-invoice','credit'],kinds:['invoice','draft','credit'],description:'Make a custom invoice, preview it, and see what each client has paid.'},
  Sales:{actions:['sale','sale-refund','custom-invoice','deposit','receipt','charge-client'],kinds:['sale','sale-refund','invoice','receipt','credit','advance','refund'],description:'Add a sale you were paid for, create an invoice, or record an invoice payment.'},
  Payments:{actions:['deposit','receipt','sale-refund','advance','apply-advance','refund'],kinds:['deposit','receipt','sale-refund','advance','apply-advance','refund'],description:'Record money from clients, fees and refunds.'},
  Expenses:{actions:['expense','bill','bill-payment','charge-client'],kinds:['expense','bill','bill-payment','partner-expense'],description:'Add money you spent, bills to pay later, and costs to charge to a client.'},
  Suppliers:{actions:['supplier'],kinds:['supplier'],description:'People and companies you pay.'},
  Accounts:{actions:['deposit','account','opening','transfer'],kinds:['deposit','account','opening','transfer'],description:'See how much money is in each account. Tap an account to see its payments or change its details.'},
  Reconciliation:{actions:['statement','match'],kinds:['statement','match'],description:'Check that money in and out agrees with your bank statement.'},
  Partners:{actions:['partner','contribution','partner-expense','reimbursement','drawings'],kinds:['partner','contribution','partner-expense','reimbursement','drawings'],description:'See what each partner put in, took out or paid for the business.'},
};
const details:Record<string,string>={Dashboard:'See what came in, what you owe and how much you earned.',Transactions:'See recorded transactions or choose sales, payments or expenses.',Categories:'Organize income and expenses with categories and parent categories.',Reports:'Choose a report, set the dates and download it.',Documents:'Upload and retrieve private files.',Settings:'Workspace configuration, period locks and integration status.'};
const beforeAll=(e:BookEvent[],d:string)=>e.reduce((v,r)=>r.date<v?r.date:v,d);
function isRecord(v:unknown):v is Record<string,unknown>{return typeof v==='object'&&v!==null;}
function responseError(v:unknown){return isRecord(v)&&typeof v.error==='string'?v.error:'The server did not return the complete record.';}
function savedSnapshot(v:unknown):Snapshot{
  if(!isRecord(v)||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||!Array.isArray(v.events)||
     !v.events.every(e=>isRecord(e)&&typeof e.id==='string'&&typeof e.kind==='string'&&typeof e.date==='string'&&typeof e.title==='string'))throw Error('The saved response is incomplete. Refresh your books.');
  return {revision:v.revision,events:v.events as BookEvent[]};
}
export function Workspace({member,loginUpdated,signOut,onSessionLost,openingLogo=suppliedLogoPath}:{openingLogo?:string;member?:SignedMember;loginUpdated?:(value:unknown)=>void;signOut?:()=>void;onSessionLost?:()=>void}={}){
  const company=useCompanyBooks();
  const spaceName=company?'Company workspace':'Private test workspace';
  const owner=!member||member.role==='owner',viewer=member?.role==='viewer';
  const [urdu,setUrdu]=useState(()=>{try{return window.localStorage.getItem('presszila-dashboard-language')==='ur-Latn';}catch{return false;}});
  const setLanguage=(value:string)=>{setUrdu(value==='ur-Latn');try{window.localStorage.setItem('presszila-dashboard-language',value);}catch{/* The selection still applies to this session. */}};
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[page,setPage]=useState('Dashboard'),[form,setForm]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [reportName,setReportName]=useState<string>(''),[from,setFrom]=useState(today().slice(0,4)+'-01-01'),[to,setTo]=useState(today()),[nav,setNav]=useState(false),[initialTarget,setInitialTarget]=useState('');
  const [checking,setChecking]=useState(false),[checkResult,setCheckResult]=useState(''),[refreshing,setRefreshing]=useState(true);
  const pending=useRef<{data:string;id:string}|null>(null),fileRef=useRef<HTMLInputElement>(null),active=useRef(false),refreshGeneration=useRef(0);
  const reload=useCallback(async()=>{
    const generation=++refreshGeneration.current;
    try{const res=await fetch(bookUrl('/api/books',company),{cache:'no-store'});const raw=await res.json();
      if(res.status===401||(company&&res.status===403)){setSnapshot(null);onSessionLost?.();}if(!res.ok)throw Error(responseError(raw));const data=savedSnapshot(raw);if(generation===refreshGeneration.current)setSnapshot(current=>current&&current.revision>data.revision?current:data);
    }catch(e){setError(e instanceof Error?e.message:'Could not load your records.');}
    finally{if(generation===refreshGeneration.current)setRefreshing(false);}
  },[onSessionLost,company]);
  useEffect(()=>{
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void reload();});
    const onFocus=()=>{if(!document.hidden){setRefreshing(true);void reload();}};
    document.addEventListener('visibilitychange',onFocus,{signal:controller.signal});
    return ()=>controller.abort();
  },[reload]);
  const events=snapshot?.events??[],base=workspaceCurrency(events),logo=companyLogo(events),brandSrc=snapshot?(logo?logoSource(logo,company):''):openingLogo;
  const navigate=(p:string)=>{if(active.current)return;setPage(p);setForm('');setReportName('');setInitialTarget('');setNav(false);setError('');setNotice('');window.scrollTo(0,0);};
  const launch=(s:string,target='')=>{if(s==='client-ledger'){goReport('Client ledger');setInitialTarget(target);return;}if(viewer&&!['show-invoice','manage-record'].includes(s)){setError('Your account can view these books. Ask the owner for edit access.');return;}setInitialTarget(target);setForm(s);window.scrollTo(0,0);setError('');setNotice('');setNav(false);};
  const goReport=(name:string,f?:string,t?:string)=>{navigate('Reports');setReportName(name);setFrom(f??beforeAll(events,today()));setTo(t??today());};
  const save=async(kind:string,fields:Fields,file?:File,stay=false)=>{
    if(viewer){setError('Your account has view-only access.');return;}if(active.current||!snapshot)return;active.current=true;setBusy(true);setError('');setNotice('');
    const data=JSON.stringify([kind,fields,file?.name,file?.size,file?.lastModified]);
    if(pending.current?.data!==data)pending.current={data,id:crypto.randomUUID()};
    const key=pending.current.id;
    try{
      let res:Response;
      if(file){const body=new FormData();body.set('file',file);if(kind==='company-logo'){body.set('purpose',kind);body.set('expectedLogo',String(fields.expectedLogo));}body.set('requestId',key);body.set('revision',String(snapshot.revision));body.set('date',String(fields.date));res=await fetch(bookUrl('/api/documents',company),{method:'POST',body});}
      else res=await fetch(bookUrl('/api/books',company),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:key,revision:snapshot.revision,kind,fields})});
      const raw=await res.json();
      if(!res.ok){if(res.status===401||(company&&res.status===403)){setSnapshot(null);onSessionLost?.();}if(res.status===409)await reload();throw Error(responseError(raw));}const result=savedSnapshot(raw);
      setSnapshot(current=>current&&current.revision>result.revision?current:result);if(!stay){if(form==='invoice-payment'&&kind==='receipt'){setForm('show-invoice');setPage('Invoices');setInitialTarget(String(fields.target));}else setForm('');}pending.current=null;
      if(kind==='setup'){setPage('Dashboard');setFrom(String(fields.date).slice(0,4)+'-01-01');}
      setNotice(kind==='company-logo'?'Company logo saved.':kind==='document'?'File saved in private storage.':kind==='setup'?'Your books are ready.':'Entry saved.');
      if(fileRef.current)fileRef.current.value='';
      return key;
    }catch(e){setError(e instanceof Error?e.message:'Connection interrupted. Retry to check the original request.');}
    finally{active.current=false;setBusy(false);}
  };
  const runCheck=async()=>{setChecking(true);setCheckResult('');try{const r=await fetch(accountsPath('/api/verify'),{method:'POST'});const body=await r.json();
    if(!r.ok||!isRecord(body)||body.result!=='passed')throw Error(responseError(body));
    const invoiceCheck=await fetch(accountsPath('/api/verify/invoice'),{method:'POST'}),invoiceResult=await invoiceCheck.json();
    if(!invoiceCheck.ok||!isRecord(invoiceResult)||invoiceResult.result!=='passed')throw Error(responseError(invoiceResult));
    const changes=await fetch(accountsPath('/api/verify/record-changes'),{method:'POST'}),changesResult=await changes.json();
    if(!changes.ok||!isRecord(changesResult)||changesResult.result!=='passed')throw Error(responseError(changesResult));
    setCheckResult('Account edits, deletion, archiving and a corrected expense passed. A fictional USD 300 invoice, USD 12 fee and USD 50 supplier bill reconciled to USD 238 cash. A second test saved a USD 80 sale and a split USD 50 expense, then invoiced the cost once. A custom USD 500 invoice received USD 150 from a split deposit, leaving USD 350 due and USD 50 in advances. Receipt replay and private file access passed.');}
    catch(e){setCheckResult(e instanceof Error?e.message:'The check could not be completed.');}finally{setChecking(false);}};
  const upload=(e:FormEvent)=>{e.preventDefault();const f=fileRef.current?.files?.[0];if(f)void save('document',{date:today()},f);};
  const status=<>{error&&<div className="alert" role="alert">{error}</div>}{notice&&<div className="notice" role="status">{notice}</div>}</>;
  if(!snapshot)return <main className="onboarding"><Brand src={brandSrc}/><section className="panel"><h1>{refreshing?'Opening your books…':'Open your books'}</h1>{status}<button className="secondary" onClick={()=>{setError('');setRefreshing(true);void reload();}} disabled={refreshing}>Reload</button></section></main>;
  const accountSettings=member&&<details className="panel"><summary>Settings</summary><LoginSettings owner={owner} username={member.username} updated={loginUpdated}/></details>;
  if(!events.length&&!owner)return <main className="onboarding"><Brand src={brandSrc}/><section className="panel"><h1>Waiting for setup</h1><p>The owner needs to set up the company books first.</p><button className="secondary" onClick={signOut}>Sign out</button></section>{accountSettings}</main>;
  if(!events.length)return <main className="onboarding"><Brand src={brandSrc}/><section className="panel"><span className="test-label">{spaceName}</span><h1>{company?'Set up company accounts':'Start your test books'}</h1><p>{company?'Choose your accounting currency and the starting date. Only staff you approve can open these books.':'Try invoicing, payments and expenses with fictional information. Your approved partners will use the same books.'}</p>{status}
    <EntryForm key="setup" kind="setup" events={events} busy={busy} onSave={save} submitLabel={company?'Create company books':undefined}/>{member&&<button className="linkbutton" onClick={signOut}>Sign out</button>}</section>{accountSettings}</main>;
  const group=groups[page],selected=events.find(e=>e.id===initialTarget);
  const directoryKind=({Accounts:'account',Campaigns:'campaign',Partners:'partner'} as Record<string,string>)[page];
  const masters=events.filter(e=>e.kind===directoryKind&&e.date<=today());
  const table=directoryKind?tableFor(events,page==='Accounts'?'Account balances':page==='Campaigns'?'Campaign profitability':'Partner balances',beforeAll(events,today()),today()):undefined;
  if(table)masters.forEach((r,i)=>{if(r.archived)table.rows[i][0]=r.title+' (archived)';});
  return <RecordNavigation.Provider value={viewer?undefined:launch}><div className="shell"><aside className={'sidebar'+(nav?' expanded':'')}><Brand src={brandSrc}/><button className="mobile-close" onClick={()=>setNav(false)}>Close menu</button><nav aria-label="Main navigation">{pages.map(p=><button key={p} aria-current={p===page?'page':undefined} disabled={busy} className={(p===page?'selected ':'')+(transactionPages.includes(p)&&p!=='Transactions'?'transaction-child':'')} onClick={()=>navigate(p)}><NavIcon page={p}/>{p}</button>)}</nav><div className="side-end">{member&&<><strong>{member.name} <RoleBadge role={member.role}/></strong><small>{member.email||member.username}</small><button className="secondary" onClick={signOut}>Sign out</button></>}<small>{spaceName}</small>{!company&&<a href={accountsPath("/admin")}>Open company admin</a>}</div></aside>
    <div className="main"><header className="topbar"><button className="menu" onClick={()=>setNav(!nav)} aria-expanded={nav}>Menu</button>{brandSrc&&<LogoImage className="mobile-company-mark" src={brandSrc} alt="" />}<b>{events[0].title}</b><span className="test-label">{company?'COMPANY BOOKS':'TEST BOOKS'}</span><button className="reload" disabled={refreshing||busy} onClick={()=>{setError('');setRefreshing(true);void reload();}}>{refreshing?'Refreshing…':'Refresh'}</button></header>
    <main className="content"><div className="title"><h1>{page}</h1><p>{page==='Dashboard'&&urdu?'Dekhein kitne paise hain, kitne lene hain aur kitne dene hain.':group?.description??details[page]}</p>{page==='Dashboard'&&!form&&<label className="dashboard-language">Dashboard language <select value={urdu?'ur-Latn':'en'} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="ur-Latn">Roman Urdu</option></select></label>}</div>{status}
    {!form&&transactionPages.includes(page)&&<nav className="transaction-tabs" aria-label="Transaction sections">{transactionPages.map(p=><button key={p} type="button" aria-current={p===page?'page':undefined} onClick={()=>navigate(p)}>{p==='Transactions'?'All transactions':p}</button>)}</nav>}
    {form?<section className="panel form-panel"><h2>{form==='manage-record'?'Manage record':actions[form]}</h2>
      {form==='manage-record'?(selected?(viewer?<><RecordDetail record={selected} events={events} showManage={false}/><button className="secondary" onClick={()=>setForm('')}>Back to list</button></>:<ManageRecord key={selected.id} record={selected} events={events} busy={busy} save={save} close={()=>setForm('')} launch={launch}/>):<p>This record has been removed. <button className="secondary" onClick={()=>setForm('')}>Back to list</button></p>):form==='custom-invoice'?<InvoiceEditor key={initialTarget} events={events} draft={events.find(e=>e.id===initialTarget&&e.kind==='draft')} busy={busy} save={save} close={()=>setForm('')} show={id=>{setPage('Invoices');launch('show-invoice',id);}}/>:
       form==='show-invoice'?<><InvoiceDetails events={events} doc={events.find(e=>e.id===initialTarget)!} action={launch} expanded/><button className="secondary" onClick={()=>navigate('Invoices')}>Back to invoices</button></>:
       form==='sale'||form==='expense'||form==='bill'||form==='deposit'?<TransactionEntry key={form} kind={form} events={events} busy={busy} save={save} cancel={()=>{setForm('');setError('');}}/>:
       <EntryForm key={form} initialTarget={initialTarget} initial={form==='payment-expense-name'?{title:paymentExpenseLabel(events)}:undefined} kind={form==='invoice-payment'?'receipt':form} events={events} busy={busy} onSave={save} onCancel={()=>{setForm('');setError('');}}/>}</section>:<>
    {page==='Dashboard'&&<div lang={urdu?'ur-Latn':'en'}><Dashboard readOnly={viewer} urdu={urdu} events={events} action={launch} report={goReport}/><BookSearch readOnly={viewer} urdu={urdu} events={events} save={save} busy={busy}/></div>}
    {page==='Transactions'&&<>{!viewer&&<div className="quick">{['sale','sale-refund','expense','deposit','transfer'].map((a,i)=><button key={a} className={i?'secondary':'primary'} onClick={()=>launch(a)}>{actions[a]}</button>)}</div>}<section className="panel"><h2>All transactions</h2><Records events={events} rows={events.filter(e=>!isAudit(e)&&(e.kind==='deposit'||!!e.journal&&!e.parentDeposit))} onAction={launch} empty="No transactions yet."/></section></>}
    {page==='Categories'&&<>{([true,false] as const).map(sale=>{
      const kind=sale?'sale-category':'expense-category';
      const custom=events.filter(e=>e.kind===kind);
      const customized=new Set(custom.map(e=>e.categoryKey??e.title));
      const builtIn=categoryOptions([],sale).filter(c=>!paymentExpenseCode(c.value)&&!customized.has(c.value));
      return <section className="panel" key={kind}><div className="panel-head"><div><h2>{sale?'Income categories':'Expense categories'}</h2><p>Categories can be grouped under a parent category.</p></div>{!viewer&&<button className="secondary" onClick={()=>launch(kind)}>{actions[kind]}</button>}</div>
        <Records events={events} rows={custom} onAction={launch} empty="No custom categories yet."/>
        {!sale&&<details className="numbers"><summary>{paymentExpenseLabel(events)}</summary><ul>{paymentExpenseParts.map(part=><li key={part.code}>{part.label}</li>)}</ul><small>Amounts can come from sales, payments or a separate manual expense. Do not enter the same deduction twice.</small>{!viewer&&<div><button type="button" className="secondary" onClick={()=>launch('payment-expense-name')}>Rename category</button> <button type="button" className="secondary" onClick={()=>{setPage('Expenses');launch('expense');}}>Add expense</button></div>}</details>}
        {builtIn.length>0&&<details className="numbers"><summary>Built-in categories</summary><div className="record-list">{builtIn.map(c=><div className="category-default" key={c.value}><span>{c.label}</span>{!viewer&&<button type="button" className="secondary" aria-label={'Manage '+c.label} disabled={busy} onClick={async()=>{const id=await save(kind,{date:today(),title:c.value,defaultCategory:c.value},undefined,true);if(id)launch('manage-record',id);}}>Manage</button>}</div>)}</div></details>}
      </section>;
    })}</>}
    {group&&<>{!viewer&&<div className="quick">{group.actions.map((a,i)=><button key={a} className={i?'secondary':'primary'} onClick={()=>launch(a)}>{actions[a]}</button>)}</div>}
      {table&&(page==='Accounts'?<AccountBalances events={events} accounts={masters} table={table} asOf={today()} onRow={i=>launch('manage-record',masters[i].id)}/>:<section className="panel"><h2>{page==='Campaigns'?'What each campaign earned':'Money by partner'}</h2><DataTable table={table} onRow={i=>launch('manage-record',masters[i].id)}/></section>)}
      {page==='Sales'||page==='Expenses'?<TransactionRegister key={page} events={events} sales={page==='Sales'} onInvoiceCost={id=>launch('charge-client',id)} onAction={launch}/>:<section className="panel"><div className="panel-head"><h2>{page==='Clients'?'Client directory':page==='Suppliers'?'Supplier directory':'Records'}</h2>{page==='Clients'&&<button className="secondary" onClick={()=>launch('client-ledger')}>Client ledger</button>}</div><Records key={page} events={events} onAction={launch} rows={events.filter(e=>(group.kinds.includes(e.kind)||(page==='Invoices'&&e.originalKind==='invoice'))&&(page!=='Invoices'||e.kind!=='draft'||activeDraft(events,e))&&(page!=='Payments'||!e.parentDeposit))}/></section>}</>}
    {page==='Partners'&&member&&owner&&<button className="secondary" onClick={()=>navigate('Settings')}>Manage partner roles and logins</button>}
    {page==='Reports'&&<ReportCenter events={events} initialClient={initialTarget} name={reportName} open={key=>{setInitialTarget('');setReportName(key);}} from={from} to={to} setDates={(f,t)=>{setFrom(f);setTo(t);}} action={launch}/>}
    {page==='Documents'&&<>{!viewer&&<section className="panel"><h2>Upload a document</h2><form onSubmit={upload} className="upload"><label>PDF, PNG or JPEG · up to 2 MiB<input type="file" ref={fileRef} accept="application/pdf,image/png,image/jpeg" required/></label><button className="primary" disabled={busy}>{busy?'Uploading…':'Upload file'}</button></form></section>}
      <section className="panel"><h2>Private files</h2><Records events={events} rows={events.filter(e=>e.kind==='document')}/></section></>}
    {page==='Settings'&&<>{member&&<LoginSettings owner={owner} username={member.username} updated={loginUpdated}/>} {owner&&<BrandSettings events={events} busy={busy} save={save}/>}<section className="panel"><h2>{spaceName}</h2><dl className="settings"><div><dt>Business name</dt><dd>{events[0].title}</dd></div><div><dt>Functional currency</dt><dd>{base}</dd></div><div><dt>Business timezone</dt><dd>Asia/Karachi</dd></div><div><dt>Posting lock</dt><dd>{events.findLast(e=>e.kind==='period-lock')?.due??'Open'}</dd></div><div><dt>Saved operations</dt><dd>{snapshot.revision}{!company&&' / 750'}</dd></div></dl>
      {owner&&<button className="secondary" onClick={()=>launch('period-lock')}>Set or reopen posting period</button>}</section><section className="panel"><h2>Connections and access</h2><p>{company?'The owner manages staff logins in Users and roles. Editors can record transactions and viewers can read the books.':'Manual payments, uploads and ledger entries are enabled in these isolated test books. Hosted PayPal checkout, bank feeds, invoice email, recurring jobs and client invitations require the separate accounting deployment. Partners approved by the owner share these test books.'}</p>
      {owner&&!company&&<button className="secondary" onClick={runCheck} disabled={checking}>{checking?'Checking…':'Check test database and private storage'}</button>}{checkResult&&<p role="status">{checkResult}</p>}</section>
      <section className="panel"><h2>Your custom categories</h2><Records events={events} rows={events.filter(e=>e.kind==='sale-category'||e.kind==='expense-category')} empty="Custom categories you add to sales or expenses appear here." /></section><section className="panel"><h2>Activity log</h2><Records events={events} rows={events}/></section></>}
    </>}</main></div></div></RecordNavigation.Provider>;
}
export function Brand({src=suppliedLogoPath}:{src?:string}={}){return <div className="brand">{src&&<LogoImage src={src} alt=""/>}<strong>PRESSZILA<small>ACCOUNTS</small></strong></div>}
