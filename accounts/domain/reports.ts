import {accountKind,accountName,asCurrency,balance,cashCode,categoryLabel,financials,openAmount,workspaceCurrency,type Event} from './books';
import {formatMinor,type Currency} from './accounting/money';
import type {Cell,ReportTable} from './files/table';
import {paymentExpenseCategoryKey,paymentExpenseLabel} from './payment-expenses';
const cell=(n:string|bigint,c:Currency):Cell=>({decimal:formatMinor(BigInt(n),c)});
export const saleKinds=['sale','sale-refund','invoice','receipt','advance','apply-advance','credit','refund'];
export const expenseKinds=['expense','bill','bill-payment','partner-expense'];
const typeLabels:Record<string,string>={sale:'Paid sale','sale-refund':'Sale refund',invoice:'Invoice issued',receipt:'Invoice payment',advance:'Client advance','apply-advance':'Advance used',credit:'Invoice credit',refund:'Refund',expense:'Paid expense',bill:'Supplier bill','bill-payment':'Bill payment','partner-expense':'Partner-paid expense','payment-deduction':'Payment deduction','cash-revaluation':'Exchange adjustment'};
export const typeLabel=(kind:string)=>typeLabels[kind]??kind;
export function paymentDeductions(all:Event[],events:Event[]){
  return events.filter(e=>['sale','receipt','advance','transfer'].includes(e.kind)).flatMap(e=>{
    const account=all.find(a=>a.kind==='account'&&a.id===e.account);
    const currency=e.kind==='sale'?asCurrency(e):account?asCurrency(account):asCurrency(e);
    return ([['Payment fee',e.fee],['Payment tax',e.paymentTax],['Other payment charges',e.additionalCharges]] as const)
      .filter(([,amount])=>amount&&BigInt(amount)>0n)
      .map(([label,amount])=>({event:e,label,amount:BigInt(amount!),currency}));
  });
}
// Display deductions alongside expenses without creating another accounting entry.
// Each derived row opens the original payment (or the whole split deposit).
export function expenseHistoryRecords(all:Event[],events:Event[]=all):Event[]{
  const parts=new Map<string,{amount:bigint;currency:Currency}>();
  for(const item of paymentDeductions(all,events)){
    const old=parts.get(item.event.id);
    parts.set(item.event.id,{amount:(old?.amount??0n)+item.amount,currency:item.currency});
  }
  return events.flatMap(e=>{
    if(expenseKinds.includes(e.kind))return [e];
    const deduction=parts.get(e.id);if(!deduction)return [];
    return [{...e,id:'@deduction/'+e.id,kind:'payment-deduction',originalKind:e.kind,
      title:paymentExpenseLabel(all)+' · '+e.title,category:paymentExpenseCategoryKey,
      currency:deduction.currency,amount:String(deduction.amount),target:e.parentDeposit??e.id,
      journal:undefined,splits:undefined,parentDeposit:undefined}];
  });
}
export function matchesRecord(all:Event[],e:Event,query:string) {
  const names=[e.party,e.campaign,e.billTo,e.account,e.target].filter(Boolean).map(id=>all.find(r=>r.id===id)?.title);
  const category=e.category?categoryLabel(all,e.kind==='sale',e.category):'';
  const splits=e.splits?.map(x=>categoryLabel(all,e.kind==='sale',x.category)).join(' ');
  return [e.title,e.number,e.reference,e.category,category,e.notes,e.tags?.join(' '),splits,...names,e.taxReview?'1099':'',e.date,typeLabel(e.kind)]
    .filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase());
}
export function registerTable(all:Event[],rows:Event[],title:string,range:string):ReportTable{
  const result:ReportTable={title,context:range+' · '+(all[0]?.companyBooks?'Company books':'Test books')+' · Amounts in original currency',headings:['Date','Type','Name or number','Client or supplier','Category','Currency','Amount'],rows:[]};
  const totals=new Map<string,{kind:string;c:Currency;n:bigint}>();
  for(const e of rows){
    const c=asCurrency(e),key=e.kind+'-'+c,tally=totals.get(key)??{kind:e.kind,c,n:0n};
    tally.n+=BigInt(e.amount!);totals.set(key,tally);
    const category=e.splits?.map(x=>['sale','expense','bill'].includes(e.kind)?categoryLabel(all,e.kind==='sale',x.category):x.category).join(', ')??(e.category?categoryLabel(all,e.kind==='sale',e.category):'');
    result.rows.push([e.date,typeLabel(e.kind),e.number??e.title,all.find(r=>r.id===e.party)?.title??'',category,c,cell(e.amount!,c)]);
  }
  for(const {kind,c,n} of totals.values())result.rows.push(['',typeLabel(kind),'Subtotal','','',c,cell(n,c)]);
  return result;
}
export const reports=['Profit and loss','Balance sheet','Trial balance','General ledger','Account balances','Receivables aging','Payables aging','Sales register','Expense register','Campaign profitability','Partner balances','Cash movements'] as const;
export function tableFor(all:Event[],name:string,from:string,to:string):ReportTable{
  const through=all.filter(e=>e.date<=to),period=through.filter(e=>e.date>=from),base=workspaceCurrency(all);
  const asOf=['Balance sheet','Trial balance','Account balances','Receivables aging','Payables aging','Partner balances'].includes(name);
  const t:ReportTable={title:name,context:(asOf?'As of '+to:from+' to '+to)+' · Test books · Functional currency '+base,headings:[],rows:[]};
  const fmt=(n:bigint)=>cell(n,base),party=(id?:string)=>all.find(e=>e.id===id)?.title??'';
  const ledger=financials(asOf?through:period);
  if(name==='Profit and loss'){
    t.headings=['Account name','Section','Amount ('+base+')'];
    for(const [code,n] of ledger.map){const kind=accountKind(code);if(kind==='Income'||kind==='Expense')t.rows.push([accountName(all,code),kind,fmt(kind==='Income'?-n:n)]);}
    t.rows.push(['Total income','',fmt(ledger.income)],['Total expenses','',fmt(ledger.expenses)],['Net profit / (loss)','',fmt(ledger.profit)]);
  }else if(name==='Balance sheet'){
    t.headings=['Section','Account name','Amount ('+base+')'];
    for(const kind of ['Asset','Liability','Equity']){
      for(const [code,n] of ledger.map)if(accountKind(code)===kind)t.rows.push([kind,accountName(all,code),fmt(kind==='Asset'?n:-n)]);
      if(kind==='Equity')t.rows.push([kind,'Unclosed earnings',fmt(ledger.profit)]);
      t.rows.push([kind,'Subtotal',fmt(kind==='Asset'?ledger.assets:kind==='Liability'?ledger.liabilities:ledger.equity)]);
    }
    t.rows.push(['','Total liabilities and equity',fmt(ledger.liabilities+ledger.equity)]);
  }else if(name==='Trial balance'){
    t.headings=['Account name','Debit ('+base+')','Credit ('+base+')'];let dr=0n,cr=0n;
    for(const [code,n] of ledger.map){const d=n>0n?n:0n,c=n<0n?-n:0n;dr+=d;cr+=c;t.rows.push([accountName(all,code),fmt(d),fmt(c)]);}
    t.rows.push(['Total',fmt(dr),fmt(cr)]);
  }else if(name==='General ledger'||name==='Cash movements'){
    t.headings=['Date','Source','Description','Account name','Debit ('+base+')','Credit ('+base+')'];
    for(const e of period)for(const l of e.journal??[]){
      if(name==='Cash movements'&&!l.account_id.startsWith('cash/'))continue;
      t.rows.push([e.date,e.number??e.kind,e.title+(l.valuation_only?' · book value adjustment':''),accountName(all,l.account_id),fmt(l.side==='debit'?BigInt(l.functional_minor):0n),fmt(l.side==='credit'?BigInt(l.functional_minor):0n)]);
    }
  }else if(name==='Account balances'){
    t.headings=['Account name','Currency','Original balance','Carrying amount ('+base+')'];
    for(const a of through.filter(e=>e.kind==='account'))t.rows.push([a.title,asCurrency(a),cell(balance(through,cashCode(a.id),asCurrency(a)),asCurrency(a)),fmt(balance(through,cashCode(a.id)))]);
  }else if(name.endsWith('aging')){
    t.headings=['Document','Counterparty','Due','Age range','Currency','Outstanding'];const totals=new Map<Currency,bigint>();
    for(const e of through.filter(e=>e.kind===(name==='Receivables aging'?'invoice':'bill'))){
      const n=openAmount(through,e);if(n<=0n)continue;const days=(Date.parse(to)-Date.parse(e.due!))/86400000;
      const c=asCurrency(e);totals.set(c,(totals.get(c)??0n)+n);
      t.rows.push([e.number??e.title,party(e.party),e.due!,days<=0?'Current':days<=30?'1–30 days':days<=60?'31–60 days':days<=90?'61–90 days':'Over 90 days',c,cell(n,c)]);
    }
    for(const [c,n] of totals)t.rows.push(['Total','','','',c,cell(n,c)]);
  }else if(name==='Sales register'||name==='Expense register'){
    const kinds=name==='Sales register'?saleKinds:expenseKinds;
    return registerTable(all,name==='Expense register'?expenseHistoryRecords(all,period):period.filter(e=>kinds.includes(e.kind)),name,from+' to '+to);
  }else if(name==='Campaign profitability'){
    t.headings=['Campaign','Earned revenue','Costs and fees','Profit ('+base+')'];
    for(const c of through.filter(e=>e.kind==='campaign')){
      const x=financials(period.filter(e=>e.campaign===c.id));t.rows.push([c.title,fmt(x.income),fmt(x.expenses),fmt(x.profit)]);
    }
  }else if(name==='Partner balances'){
    t.headings=['Partner','Capital','Drawings','Reimbursable balance ('+base+')'];
    for(const p of through.filter(e=>e.kind==='partner'))t.rows.push([p.title,fmt(-balance(through,'capital/'+p.id)),fmt(balance(through,'drawings/'+p.id)),fmt(-balance(through,'partner-payable/'+p.id))]);
  }else throw new Error('Unknown report.');
  return t;
}
export function invoiceFile(all:Event[],e:Event):ReportTable{
  const c=asCurrency(e),table:ReportTable={title:e.kind==='draft'?'Draft invoice':('Invoice '+e.number),context:'Test books · Issued '+e.date+' · Due '+e.due+' · '+c,headings:['Description','Quantity','Rate ('+c+')','Amount ('+c+')'],rows:[]};
  table.rows.push(['From · '+all[0].title,'','',''],['Bill to · '+(e.detail??''),'','','']);
  if(e.legal)table.rows.push([e.legal,'','','']);
  for(const i of e.items??[])table.rows.push([i.description,String(i.quantity),cell(i.unit,c),cell(BigInt(i.unit)*BigInt(i.quantity),c)]);
  table.rows.push(['Invoice total','','',cell(e.amount!,c)]);
  if(e.terms)table.rows.push(['Terms · '+e.terms,'','','']);if(e.instructions)table.rows.push(['Payment instructions · '+e.instructions,'','','']);
  return table;
}
