import {accountKind,accountName,workspaceCurrency,type Event} from './books';
import {add,cashResults,combine,decimal,signed,type Figures,type ReportResult,type Style} from './report-data';
import {divideRoundHalfEven,formatMinor,groupDecimal} from './accounting/money';
import type {Columns,ReportOptions} from './report-catalog';
import {isPaymentExpense,paymentExpenseLabel} from './payment-expenses';

type Period={label:string;from:string;to:string};
const monthLabel=new Intl.DateTimeFormat('en',{month:'short',year:'numeric',timeZone:'UTC'});
export function comparisonPeriods(from:string,to:string,mode:Columns,page:number){
  if(mode==='Total')return {periods:[] as Period[],pages:1,page:0};
  const step=mode==='Monthly'?1:mode==='Quarterly'?3:12;
  const m=(d:string)=>Number(d.slice(0,4))*12+Number(d.slice(5,7))-1;
  const first=Math.floor(m(from)/step)*step,count=Math.floor((m(to)-first)/step)+1,pages=Math.ceil(count/6);
  const actual=Math.min(Math.max(0,page),pages-1),end=count-actual*6,start=Math.max(0,end-6);
  const iso=(n:number)=>String(Math.floor(n/12)).padStart(4,'0')+'-'+String(n%12+1).padStart(2,'0')+'-01';
  const periods:Period[]=[];
  for(let i=start;i<end;i++){const n=first+i*step,begin=iso(n),next=iso(n+step);
    const finish=n+step>9999*12+11?to:new Date(Date.parse(next)-86400000).toISOString().slice(0,10);
    const year=begin.slice(0,4),label=mode==='Yearly'?year:mode==='Quarterly'?'Q'+(Math.floor(n%12/3)+1)+' '+year:monthLabel.format(new Date(begin+'T12:00Z'));
    periods.push({label,from:begin<from?from:begin,to:finish>to?to:finish});}
  return {periods,pages,page:actual};
}
export function statement(all:Event[],selected:Event[],name:string,o:ReportOptions):ReportResult{
  const base=workspaceCurrency(all),balanceSheet=name==='Balance sheet',flow=name==='Cash flow statement',pct=name==='Income statement % of sales';
  const cash=!balanceSheet&&!flow&&o.basis==='Cash management'?cashResults(all):null;
  const comparison=comparisonPeriods(o.from,o.to,o.columns,o.page);
  const periods=[...comparison.periods,{label:balanceSheet?'Closing balance':'Period total',from:o.from,to:o.to}];
  const t:ReportResult={title:name==='Profit and loss'?'Income statement':name,context:(balanceSheet?'Balances through '+o.to:o.from+' to '+o.to)+' · '+base,
    headings:['Account or activity',...periods.map(p=>p.label)],rows:[],styles:[],sources:[],pages:comparison.pages,page:comparison.page};
  const columns=periods.map(period=>{
    const m:Figures=new Map();
    for(const e of selected){
      if(!e.journal||e.date>period.to)continue;
      const before=e.date<period.from;
      if(!balanceSheet&&!flow&&before)continue;
      for(const l of e.journal){
        const code=l.account_id,n=signed(l),k=accountKind(code);
        if(balanceSheet){add(m,code,k==='Asset'?n:-n,e.id);continue;}
        if(flow){
          if(code.startsWith('cash/')){add(m,'closing',n,e.id);if(before)add(m,'opening',n,e.id);}
          if(before)continue;
          if(k==='Income'||k==='Expense'){add(m,'profit',-n,e.id);if((e.kind==='transfer'||l.valuation_only)&&['fx-gain','fx-loss'].includes(code)){add(m,'excludeFX',n,e.id);add(m,'fx',-n,e.id);}}
          else if(code==='ar'||k==='Liability')add(m,code.startsWith('partner-payable/')?'partner-payable':code,-n,e.id);
          else if(k==='Equity')add(m,code==='opening-equity'?'introduced':code.startsWith('capital/')?'capital':'drawings',-n,e.id);
        }else if(k==='Income'||k==='Expense'){
          const amount=k==='Income'?-n:n;
          add(m,'accrual-profit',-n,e.id);if(!cash)add(m,code,amount,e.id);
        }
      }
      if(cash)for(const [key,n] of cash.get(e.id)??[])add(m,key,n,e.id);
    }return m;
  });
  const keys=[...new Set(columns.flatMap(m=>[...m.keys()]))].sort();
  const income=keys.filter(k=>accountKind(k)==='Income'),expenses=keys.filter(k=>accountKind(k)==='Expense'),sales=income.filter(k=>k!=='fx-gain');
  function section(label:string){t.rows.push([label,...periods.map(()=>'')]);t.styles.push('section');t.sources.push([]);}
  function row(label:string,positive:string[],style:Style='detail',negative:string[]=[]){
    if(!o.totals&&style==='subtotal')return;
    const values=columns.map(m=>{const a=combine(m,positive),b=combine(m,negative),n=a.n-b.n,den=combine(m,sales).n;
      const cell=pct?(den?groupDecimal(formatMinor(divideRoundHalfEven(n*10000n*(den<0n?-1n:1n),den<0n?-den:den),'USD'))+'%':'—'):decimal(n,base);
      return {cell,ids:[...new Set([...a.ids,...b.ids,...(pct?combine(m,sales).ids:[])])]};});
    t.rows.push([label,...values.map(v=>v.cell)]);t.styles.push(style);t.sources.push([[],...values.map(v=>v.ids)]);
  }
  const accounts=(codes:string[])=>codes.forEach(k=>row(accountName(all,k),[k]));
  if(flow){
    const operations=['profit','ar','ap','advances','tax-payable','partner-payable','excludeFX'];
    section('Operating activities');row('Net income',['profit']);row('Change in client receivables',['ar']);row('Change in supplier payables',['ap']);row('Change in client advances',['advances']);row('Change in tax and partner payables',['tax-payable','partner-payable']);
    if(keys.includes('excludeFX'))row('Remove exchange effects on cash',['excludeFX']);
    row('Cash from operating activities',operations,'subtotal');section('Investing activities');row('Cash from investing activities',[],'subtotal');
    section('Financing activities');row('Partner contributions',['capital']);row('Partner drawings',['drawings']);row('Cash from financing activities',['capital','drawings'],'subtotal');
    section('Cash reconciliation');row('Opening cash',['opening']);row('Opening balances recorded',['introduced']);row('Exchange effects on cash',['fx']);
    row('Net change in cash',[...operations,'introduced','fx','capital','drawings'],'total');row('Closing cash',['closing'],'total');
  }else if(balanceSheet){
    const assets=keys.filter(k=>accountKind(k)==='Asset'),debts=keys.filter(k=>accountKind(k)==='Liability'),eq=keys.filter(k=>accountKind(k)==='Equity');
    section('Assets');accounts(assets);row('Total assets',assets,'subtotal');section('Liabilities');accounts(debts);row('Total liabilities',debts,'subtotal');
    section('Equity');accounts(eq);row('Accumulated earnings',[...income,...expenses]);row('Total equity',[...eq,...income,...expenses],'subtotal');
    row('Total liabilities and equity',[...debts,...eq,...income,...expenses],'total');
  }else{
    const operatingExpenses=expenses.filter(k=>k!=='fx-loss'),paymentExpenses=operatingExpenses.filter(isPaymentExpense);
    section('Sales');accounts(sales);row('Net sales',sales,'subtotal');
    section('Expenses');accounts(operatingExpenses.filter(k=>!isPaymentExpense(k)));
    if(paymentExpenses.length){const label=paymentExpenseLabel(all);section(label);accounts(paymentExpenses);row(label+' total',paymentExpenses,'subtotal');}
    row('Total operating expenses',operatingExpenses,'subtotal');
    row('Operating income',sales,'subtotal',operatingExpenses);
    if(keys.includes('fx-gain')||keys.includes('fx-loss')){section('Exchange differences');accounts(['fx-gain','fx-loss'].filter(k=>keys.includes(k)));}
    row('Net income',income,'total',expenses);
    if(cash){section('Reconciliation to accrual profit');row('Accrual net income',['accrual-profit']);row('Payment timing difference',income,'detail',[...expenses,'accrual-profit']);}
  }
  return t;
}
