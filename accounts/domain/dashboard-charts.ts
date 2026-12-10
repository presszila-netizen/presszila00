import {accountKind,accountName,type Event} from './books';
import {divideRoundHalfEven} from './accounting/money';
import {signed} from './report-data';
import {isAudit} from './record-changes';
import {isPaymentExpense,paymentExpenseGroup,paymentExpenseLabel} from './payment-expenses';

export type ChartEntry={id:string;date:string;name:string;account:string;accountCode?:string;amount:bigint};
type DateRange={from:string;to:string};

function monthRange(asOf:string,monthsAgo:number):DateRange{
  const first=new Date(asOf+'T12:00:00Z');
  first.setUTCDate(1);
  first.setUTCMonth(first.getUTCMonth()-monthsAgo);
  const last=new Date(first);
  last.setUTCMonth(last.getUTCMonth()+1,0);
  return {from:first.toISOString().slice(0,10),to:last.toISOString().slice(0,10)};
}

const total=(entries:ChartEntry[])=>entries.reduce((sum,row)=>sum+row.amount,0n);
const inPeriod=(row:ChartEntry,range:DateRange)=>row.date>=range.from&&row.date<=range.to;
export function dashboardCharts(events:Event[],asOf:string,expenseMonths:number){
  const expenseRange={from:monthRange(asOf,expenseMonths-1).from,to:asOf};
  const expenses=new Map<string,ChartEntry[]>(),sales:ChartEntry[]=[];
  for(const e of events){
    if(isAudit(e)||!e.journal||e.date>asOf)continue;
    const perAccount=new Map<string,bigint>();
    for(const line of e.journal)perAccount.set(line.account_id,(perAccount.get(line.account_id)??0n)+signed(line));
    let earned=0n;
    for(const [code,amount] of perAccount){
      if(code==='revenue'||code.startsWith('income/')||code==='sales-credits')earned-=amount;
      if(amount!==0n&&e.date>=expenseRange.from&&accountKind(code)==='Expense'){
        const group=isPaymentExpense(code)?paymentExpenseGroup:code;
        const rows=expenses.get(group)??[];
        rows.push({id:e.id,date:e.date,name:e.number??e.title,account:accountName(events,code),accountCode:code,amount});
        expenses.set(group,rows);
      }
    }
    if(earned!==0n)sales.push({id:e.id,date:e.date,name:e.number??e.title,account:'',amount:earned});
  }
  const categories=[...expenses].map(([key,entries])=>({key,label:key===paymentExpenseGroup?paymentExpenseLabel(events):entries[0].account,entries,amount:total(entries)}))
    .sort((a,b)=>a.amount===b.amount?a.key.localeCompare(b.key):a.amount>b.amount?-1:1);
  const positive=categories.filter(c=>c.amount>0n);
  const groups=positive;
  const reductions=categories.filter(c=>c.amount<0n);
  const positiveTotal=positive.reduce((sum,c)=>sum+c.amount,0n);
  const net=categories.reduce((sum,c)=>sum+c.amount,0n);
  const monthly=[0,1,3,12].map(offset=>{
    const range=monthRange(asOf,offset),previous=monthRange(asOf,offset+1);
    const partial=offset===0&&asOf<range.to;
    if(partial){
      range.to=asOf;
      const sameDay=previous.from.slice(0,8)+asOf.slice(8);
      if(sameDay<previous.to)previous.to=sameDay;
    }
    const entries=sales.filter(row=>inPeriod(row,range)),amount=total(entries),before=total(sales.filter(row=>inPeriod(row,previous)));
    const delta=amount-before;
    return {offset,range,previous,partial,entries,amount,before,delta,percent:before>0n?divideRoundHalfEven(delta*1000n,before):null};
  });
  return {expenseRange,groups,reductions,net,positiveTotal,monthly};
}
