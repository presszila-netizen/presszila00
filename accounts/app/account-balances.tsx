'use client';
import {asCurrency,balance,cashCode,workspaceCurrency,type Event} from '../domain/books';
import {hasBackdatedCashChange} from '../domain/account-values';
import type {ReportTable} from '../domain/files/table';
import {DataTable} from './records';

export function AccountBalances({events,accounts,table,onRow,asOf}:{events:Event[];accounts:Event[];table:ReportTable;onRow:(i:number)=>void;asOf:string}){
  const base=workspaceCurrency(events),through=events.filter(e=>e.date<=asOf);
  const historicalReview=accounts.filter(a=>asCurrency(a)!==base&&hasBackdatedCashChange(through,a.id));
  const amounts=accounts.map(account=>{
    const currency=asCurrency(account),native=balance(through,cashCode(account.id),currency),book=balance(through,cashCode(account.id));
    return {currency,native,book};
  });
  const recorded:ReportTable={...table,headings:['Account','Currency','Money in this account','Recorded value in '+base]};
  return <section className="panel"><div className="panel-head"><div><h2>Money in each account</h2><p>The {base} value comes from recorded transactions and exchange adjustments.</p></div></div>
    {amounts.some(a=>a.currency!==base&&a.native===0n&&a.book!==0n)&&<p className="alert" role="status">A foreign-currency account has a recorded book value even though its balance is zero. Review its transactions before changing the books.</p>}
    {historicalReview.length>0&&<p className="alert" role="status">Earlier entries were added or reversed after later movements in {historicalReview.map(a=>a.title).join(', ')}. Historical exchange gains and losses may need review; updating today’s book value does not recalculate earlier entries.</p>}
    <DataTable table={recorded} onRow={onRow} stacked/>
  </section>;
}
