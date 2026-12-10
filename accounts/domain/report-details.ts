import {accountKind,accountName,asCurrency,balance,cashCode,financials,openAmount,workspaceCurrency,type Event} from './books';
import {typeLabel,saleKinds,expenseKinds,paymentDeductions} from './reports';
import {decimal,signed,type ReportResult,type Style} from './report-data';
import type {Cell} from './files/table';
import {formatMinor} from './accounting/money';
import {invoiceView} from './invoice-view';
import type {ReportOptions} from './report-catalog';
import {isPaymentExpense,paymentExpenseLabel} from './payment-expenses';

export function detailReport(all:Event[],selected:Event[],name:string,o:ReportOptions,title:string):ReportResult{
  const base=workspaceCurrency(all),byId=new Map(all.map(e=>[e.id,e])),person=(id?:string)=>byId.get(id??'')?.title??'';
  const through=all.filter(e=>e.date<=o.to),period=selected.filter(e=>e.date>=o.from&&e.date<=o.to).sort((a,b)=>a.date.localeCompare(b.date)),asOf=selected.filter(e=>e.date<=o.to);
  const t:ReportResult={title,context:o.from+' to '+o.to+' · Main currency '+base,headings:[],rows:[],styles:[],sources:[]};
  function row(vals:Cell[],ev:Event[]=[],style:Style='detail'){
    if(style==='subtotal'&&!o.totals)return;
    t.rows.push(vals);t.styles.push(style);t.sources.push(vals.map(()=>ev.map(e=>e.id)));
  }
  function section(label:string){row([label,...t.headings.slice(1).map(()=>'')],[],'section');}
  const fmt=(n:bigint|string)=>decimal(n,base);
  const aggregate=new Map<string,{n:bigint;events:Event[]}>();
  function tally(k:string,n:bigint,e:Event){const r=aggregate.get(k)??{n:0n,events:[]};r.n+=n;r.events.push(e);aggregate.set(k,r);}
  if(name==='Expense summary'){
    t.headings=['Date','Expense or description','Client / supplier','Original amount','Amount ('+base+')'];
    const group=new Map<string,{e:Event;label:string;who:string;original:string;amount:bigint}[]>();
    for(const e of period)for(const l of e.journal??[]){
      if(accountKind(l.account_id)!=='Expense')continue;
      const source=byId.get(e.target??''),category=accountName(all,l.account_id);
      const client=person(e.billTo??(e.party&&byId.get(e.party)?.kind==='client'?e.party:undefined)??source?.billTo);
      const vendor=e.party&&byId.get(e.party)?.kind==='supplier'?person(e.party):'';
      const payment=isPaymentExpense(l.account_id);
      const key=o.group==='Category'?(payment?paymentExpenseLabel(all):category):o.group==='Client'?client||'No client assigned':vendor||'No supplier assigned';
      const list=group.get(key)??[];list.push({e,label:payment?category+' · '+e.title:e.title,who:[client,vendor].filter(Boolean).join(' / ')||'—',original:l.currency+' '+formatMinor(BigInt(l.amount_minor)*(l.side==='debit'?1n:-1n),l.currency),amount:signed(l)});group.set(key,list);
    }
    let total=0n;const sources:Event[]=[];
    for(const [key,rows] of [...group].sort(([a],[b])=>a.localeCompare(b))){section(key);let sum=0n;
      for(const x of rows){row([x.e.date,x.label,x.who,x.original,fmt(x.amount)],[x.e]);sum+=x.amount;sources.push(x.e);}
      row(['',key+' total','','',fmt(sum)],rows.map(x=>x.e),'subtotal');total+=sum;}
    if(sources.length)row(['','Total expenses','','',fmt(total)],sources,'total');
  }else if(name==='Taxes invoiced'){
    t.headings=['Date','Invoice','Client','Tax rate','Tax currency','Tax charged or credited','Tax ('+base+')'];let total=0n;const refs:Event[]=[];
    for(const e of period.filter(e=>['invoice','credit'].includes(e.kind))){
      const doc=e.kind==='invoice'?e:byId.get(e.target??''),line=e.journal?.find(l=>l.account_id==='tax-payable');if(!line)continue;
      const n=-signed(line);total+=n;refs.push(e);row([e.date,doc?.number??'',person(e.party),(doc?.taxPercent??'0')+'%',line.currency,decimal(BigInt(line.amount_minor)*(line.side==='credit'?1n:-1n),line.currency),fmt(n)],[e]);}
    if(refs.length)row(['','Net tax invoiced','','','','',fmt(total)],refs,'total');
  }else if(name==='Billable expenses'||name==='1099 summary'){
    const review=name==='1099 summary';
    t.headings=review?['Paid on','Supplier','Record','Category','Currency','Amount paid for review']:['Cost date','Client','Cost','Invoice issued by end date','Currency','Cost amount'];
    for(const e of period){
      const cost=e.kind==='bill-payment'?byId.get(e.target??''):e;
      if(!cost||!['expense','bill'].includes(cost.kind))continue;
      if(review?(!cost.taxReview||!['expense','bill-payment'].includes(e.kind)):(!e.billTo||e.id!==cost.id))continue;
      const inv=through.find(i=>i.billedExpense===cost.id),c=asCurrency(e),n=BigInt(e.amount!);
      const who=review?person(cost.party)||'No supplier assigned':person(cost.billTo);
      row([e.date,who,cost.title,review?cost.splits?.map(s=>s.category).join(', ')||cost.category||'':inv?.number??'Ready to invoice',c,decimal(n,c)],cost===e?[e]:[cost,e]);tally(c,n,e);
    }
    for(const [c,x] of aggregate)row(['','Total','','',c,decimal(x.n,asCurrency(x.events[0]))],x.events,'subtotal');
  }else if(name==='Invoice summary'||name.endsWith('aging')){
    const summary=name==='Invoice summary',invoice=name!=='Payables aging';
    t.headings=summary?['Invoice','Client','Due','Status at end date','Currency','Invoiced','Paid / applied','Credits','Amount due']:['Document','Client or supplier','Due date','Age','Currency','Still to pay'];
    for(const e of (summary?period:asOf).filter(e=>e.kind===(invoice?'invoice':'bill'))){
      const c=asCurrency(e),n=openAmount(through,e);if(!summary&&!n)continue;
      const related=through.filter(r=>r.target===e.id&&r.journal),refs=[e,...related];
      if(summary){const credits=related.filter(r=>r.kind==='credit').reduce((s,r)=>s+BigInt(r.amount??0),0n);
        row([e.number!,person(e.party),e.due!,invoiceView(through,e,o.to).status,c,decimal(e.amount!,c),decimal(BigInt(e.amount!)-n-credits,c),decimal(credits,c),decimal(n,c)],refs);}
      else{const days=(Date.parse(o.to)-Date.parse(e.due!))/86400000;row([e.number??e.title,person(e.party),e.due!,days<=0?'Current':days<=30?'1–30 days':days<=60?'31–60 days':days<=90?'61–90 days':'Over 90 days',c,decimal(n,c)],refs);}
      tally(c,n,e);aggregate.get(c)!.events.push(...related);
    }
    for(const [c,x] of aggregate){const vals:Cell[]=Array(t.headings.length).fill('');vals[0]='Total outstanding';vals[4]=c;vals[vals.length-1]=decimal(x.n,asCurrency(x.events[0]));row(vals,x.events,'subtotal');}
  }else if(name==='Payment processing'||name==='Credit card processing'){
    t.headings=['Date','Client','Receiving account','Currency','Gross received','Fee','Tax deducted','Other charges','Net received'];
    const sums=new Map<string,{gross:bigint;fee:bigint;tax:bigint;charges:bigint;refs:Event[]}>();
    for(const e of period.filter(e=>(e.kind==='receipt'||e.kind==='advance')&&(name!=='Credit card processing'||e.method==='Card'))){
      const a=byId.get(e.account??'');if(!a)continue;const c=asCurrency(a),fee=BigInt(e.fee??0),line=e.journal?.find(l=>l.account_id===cashCode(a.id));if(!line)continue;
      const tax=BigInt(e.paymentTax??0),charges=BigInt(e.additionalCharges??0),net=BigInt(line.amount_minor),gross=net+fee+tax+charges;row([e.date,person(e.party),a.title,c,decimal(gross,c),decimal(fee,c),decimal(tax,c),decimal(charges,c),decimal(net,c)],[e]);
      const x=sums.get(c)??{gross:0n,fee:0n,tax:0n,charges:0n,refs:[]};x.gross+=gross;x.fee+=fee;x.tax+=tax;x.charges+=charges;x.refs.push(e);sums.set(c,x);}
    for(const [c,x] of sums){const currency=asCurrency(byId.get(x.refs[0].account!)!);row(['Total','','',c,decimal(x.gross,currency),decimal(x.fee,currency),decimal(x.tax,currency),decimal(x.charges,currency),decimal(x.gross-x.fee-x.tax-x.charges,currency)],x.refs,'subtotal');}
  }else if(name==='General journal'||name==='General ledger'||name==='Cash movements'){
    const isJournal=name==='General journal';
    t.headings=isJournal?['Date','Account','Debit ('+base+')','Credit ('+base+')']:['Date','Transaction','Debit ('+base+')','Credit ('+base+')','Balance · debit less credit'];
    const codes=[...new Set(period.flatMap(e=>(e.journal??[]).map(l=>l.account_id)))].sort();
    if(isJournal){for(const e of period.filter(e=>e.journal)){section([e.date,e.number??typeLabel(e.kind),e.title].join(' · '));for(const l of e.journal!)row([e.date,accountName(all,l.account_id),fmt(l.side==='debit'?l.functional_minor:0n),fmt(l.side==='credit'?l.functional_minor:0n)],[e]);}}
    else for(const code of codes.filter(k=>name!=='Cash movements'||k.startsWith('cash/'))){section(accountName(all,code));
      const earlier=selected.filter(e=>e.date<o.from&&e.journal?.some(l=>l.account_id===code));let running=balance(earlier,code);
      row(['','Opening balance','','',fmt(running)],earlier);
      for(const e of period)for(const l of e.journal??[])if(l.account_id===code){running+=signed(l);row([e.date,e.number??e.title,fmt(l.side==='debit'?l.functional_minor:0n),fmt(l.side==='credit'?l.functional_minor:0n),fmt(running)],[e]);}
      row(['','Closing balance','','',fmt(running)],selected.filter(e=>e.date<=o.to&&e.journal?.some(l=>l.account_id===code)),'subtotal');}
  }else if(name==='Sales register'||name==='Expense register'){
    t.headings=['Date','Type','Name or number','Client / supplier','Currency','Amount'];const kinds=name==='Sales register'?saleKinds:expenseKinds;
    for(const e of period.filter(e=>kinds.includes(e.kind))){const c=asCurrency(e);row([e.date,typeLabel(e.kind),e.number??e.title,person(e.party),c,decimal(e.amount!,c)],[e]);tally(e.kind+' '+c,BigInt(e.amount!),e);}
    if(name==='Expense register'){
      const deductionTotals=new Map<string,{label:string;currency:typeof base;amount:bigint;events:Event[]}>();
      for(const item of paymentDeductions(all,period)){
        row([item.event.date,paymentExpenseLabel(all)+' / '+item.label,item.event.number??item.event.title,person(item.event.party),item.currency,decimal(item.amount,item.currency)],[item.event]);
        const key=item.label+' '+item.currency,total=deductionTotals.get(key)??{label:item.label,currency:item.currency,amount:0n,events:[]};
        total.amount+=item.amount;total.events.push(item.event);deductionTotals.set(key,total);
      }
      for(const total of deductionTotals.values())row(['',total.label+' total','','',total.currency,decimal(total.amount,total.currency)],total.events,'subtotal');
    }
    for(const x of aggregate.values()){const e=x.events[0],c=asCurrency(e);row(['',typeLabel(e.kind)+' total','','',c,decimal(x.n,c)],x.events,'subtotal');}
  }else if(name==='Account balances'||name==='Trial balance'||name==='Partner balances'||name==='Campaign profitability'){
    if(name==='Trial balance'){
      t.headings=['Account','Debit ('+base+')','Credit ('+base+')'];let dr=0n,cr=0n;const refs=asOf.filter(e=>e.journal);
      for(const [k,n] of financials(refs).map){const d=n>0n?n:0n,c=n<0n?-n:0n;dr+=d;cr+=c;row([accountName(all,k),fmt(d),fmt(c)],refs.filter(e=>e.journal!.some(l=>l.account_id===k)));}
      row(['Total',fmt(dr),fmt(cr)],refs,'total');
    }else if(name==='Account balances'){
      t.headings=['Account','Currency','Balance in account currency','Book value ('+base+')'];for(const a of through.filter(e=>e.kind==='account')){const code=cashCode(a.id),c=asCurrency(a),refs=asOf.filter(e=>e.journal?.some(l=>l.account_id===code));row([a.title,c,decimal(balance(refs,code,c),c),fmt(balance(refs,code))],refs);}
    }else if(name==='Partner balances'){
      t.headings=['Partner','Capital ('+base+')','Drawings','Reimbursements due'];for(const p of through.filter(e=>e.kind==='partner')){const refs=asOf.filter(e=>e.party===p.id&&e.journal);row([p.title,fmt(-balance(refs,'capital/'+p.id)),fmt(balance(refs,'drawings/'+p.id)),fmt(-balance(refs,'partner-payable/'+p.id))],refs);}
    }else{
      t.headings=['Campaign','Earned income','Expenses','Profit ('+base+')'];for(const p of through.filter(e=>e.kind==='campaign')){const refs=period.filter(e=>e.campaign===p.id&&e.journal),s=financials(refs);row([p.title,fmt(s.income),fmt(s.expenses),fmt(s.profit)],refs);}
    }
  }else if(name==='Time tracking'||name==='User summary'){
    const logs=period.filter(e=>e.kind==='time-entry'),minutes=logs.reduce((n,e)=>n+(e.minutes??0),0),duration=(n:number)=>Math.floor(n/60)+'h '+(n%60)+'m';
    if(name==='Time tracking'){t.headings=['Date','Work','Client','Campaign','Time'];for(const e of logs)row([e.date,e.title,person(e.party),person(e.campaign),duration(e.minutes!)],[e]);if(logs.length)row(['','Total time','','',duration(minutes)],logs,'total');}
    else{const posted=period.filter(e=>e.journal),inv=period.filter(e=>e.kind==='invoice');t.headings=['User','Posted transactions','Invoices issued','Time logged'];row(['Workspace owner',String(posted.length),String(inv.length),duration(minutes)],period);t.sources[0]=[[],posted.map(e=>e.id),inv.map(e=>e.id),logs.map(e=>e.id)];}
  }else throw Error('Unknown report');
  return t;
}
