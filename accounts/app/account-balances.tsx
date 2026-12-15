'use client';
import {useEffect,useState} from 'react';
import {asCurrency,balance,cashCode,currencies,workspaceCurrency,type Event} from '../domain/books';
import {formatMinor,parseRate,type Currency} from '../domain/accounting/money';
import {estimateAccountValue,hasBackdatedCashChange} from '../domain/account-values';
import type {ReportTable} from '../domain/files/table';
import {AmountInput} from './amount-input';
import {DataTable} from './records';
import {useCompanyBooks} from './company-books';

export function AccountBalances({events,accounts,table,onRow,asOf}:{events:Event[];accounts:Event[];table:ReportTable;onRow:(i:number)=>void;asOf:string}){
  const company=useCompanyBooks(),base=workspaceCurrency(events),storageKey='presszila-estimate-rates:'+(company?'company:':'test:')+base;
  const [rates,setRates]=useState<Partial<Record<Currency,string>>>(()=>{
    try{const saved=JSON.parse(sessionStorage.getItem(storageKey)??'{}');return Object.fromEntries(Object.entries(saved).filter(([key,value])=>currencies.includes(key as Currency)&&typeof value==='string'&&value.length<=45));}catch{return {};}
  });
  useEffect(()=>{try{sessionStorage.setItem(storageKey,JSON.stringify(rates));}catch{/* Estimates still work without browser storage. */}},[storageKey,rates]);
  const through=events.filter(e=>e.date<=asOf);
  const foreign=[...new Set(accounts.map(asCurrency).filter(c=>c!==base))];
  const historicalReview=accounts.filter(a=>asCurrency(a)!==base&&hasBackdatedCashChange(through,a.id));
  const amounts=accounts.map(account=>{
    const currency=asCurrency(account),native=balance(through,cashCode(account.id),currency),book=balance(through,cashCode(account.id));
    return {currency,native,book,estimated:estimateAccountValue(native,currency,base,rates[currency]??'')};
  });
  const estimate:ReportTable={...table,headings:['Account','Currency','Money in this account','Estimate in '+base],
    rows:table.rows.map((row,i)=>{
      const amount=amounts[i].estimated;
      return [...row.slice(0,3),amount===null?'Enter rate':{decimal:formatMinor(amount,base)}];
    })};
  const recorded:ReportTable={...table,headings:['Account','Currency','Recorded book value in '+base,'Estimate minus book value'],
    rows:table.rows.map((row,i)=>[row[0],row[1],row[3],amounts[i].estimated===null?'Enter rate':{decimal:formatMinor(amounts[i].estimated!-amounts[i].book,base)}])};
  return <section className="panel"><div className="panel-head"><div><h2>Money in each account</h2><p>Estimate the value using the rates you enter below.</p></div></div>
    {foreign.length>0&&<><div className="fields account-rates">{foreign.map(c=>{
      const rate=rates[c]??'';let invalid=false;try{if(rate)parseRate(rate);}catch{invalid=true;}
      return <label key={c}>{c} for 1 {base}<AmountInput value={rate} placeholder="Enter rate" onChange={value=>setRates(old=>({...old,[c]:value}))}/>
        {invalid&&<small role="alert">Enter a positive exchange rate.</small>}</label>;
    })}</div><p className="account-rate-note">You enter these rates for estimates; they stay in this browser tab, do not update automatically and do not change saved transactions.</p></>}
    {amounts.some(a=>a.currency!==base&&a.native===0n&&a.book!==0n)&&<p className="alert" role="status">A foreign-currency account has a recorded book value even though its balance is zero. Review its transactions before changing the books.</p>}
    {historicalReview.length>0&&<p className="alert" role="status">Earlier entries were added or reversed after later movements in {historicalReview.map(a=>a.title).join(', ')}. Historical exchange gains and losses may need review; updating today’s book value does not recalculate earlier entries.</p>}
    <DataTable table={estimate} onRow={onRow}/>
    <details className="numbers"><summary>View recorded book values</summary><p>These values come from recorded transactions. The difference compares your estimate with the book value; no entries are changed.</p><DataTable table={recorded} onRow={onRow}/></details>
  </section>;
}
