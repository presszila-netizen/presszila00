'use client';
import {useState} from 'react';
import {asCurrency,balance,cashCode,money,workspaceCurrency,type Event} from '../domain/books';
import {estimateAccountValue} from '../domain/account-values';
import {useCompanyBooks} from './company-books';
import {AmountInput} from './amount-input';
import {today} from './forms';
import type {InlineSave} from './record-picker';

export function RevalueAccount({account,events,busy,save,cancel}:{account:Event;events:Event[];busy:boolean;save:InlineSave;cancel:()=>void}){
  const company=useCompanyBooks(),base=workspaceCurrency(events),currency=asCurrency(account),code=cashCode(account.id);
  const [date,setDate]=useState(today),[rate,setRate]=useState(()=>{
    try{const values=JSON.parse(sessionStorage.getItem('presszila-estimate-rates:'+(company?'company:':'test:')+base)??'{}');return typeof values[currency]==='string'?values[currency]:'';}catch{return '';}
  });
  const latest=events.reduce((last,row)=>row.journal?.some(line=>line.account_id===code)&&row.date>last?row.date:last,account.date);
  const through=events.filter(row=>row.date<=date),native=balance(through,code,currency),book=balance(through,code);
  const target=native===0n?0n:estimateAccountValue(native,currency,base,rate);
  const difference=target===null?null:target-book,invalidDate=!date||date<latest;
  return <form className="entry-form" onSubmit={e=>{e.preventDefault();if(difference!==null&&difference!==0n&&!invalidDate)void save('cash-revaluation',{date,account:account.id,rate});}}>
    <h3>Update the {base} book value</h3>
    <p>This changes the recorded {base} value and records the difference as an exchange gain or loss in your reports. It does not move {currency} or change your original transactions.</p>
    <div className="fields"><label>Date<input required type="date" min={latest} value={date} onChange={e=>setDate(e.target.value)}/><small>Use a date on or after the latest account movement ({latest}).</small></label>
      {native!==0n&&<label>{currency} for 1 {base}<AmountInput required maxLength={45} value={rate} onChange={setRate}/><small>Enter the rate for this date.</small></label>}
    </div>
    {invalidDate&&<p role="alert">Choose a date on or after {latest}.</p>}
    {target===null&&<p>Enter a positive exchange rate to see the result.</p>}
    <dl className="payment-breakdown"><div><dt>Money in this account</dt><dd>{money(native,currency)}</dd></div>
      <div><dt>Recorded book value</dt><dd>{money(book,base)}</dd></div>
      {target!==null&&<><div><dt>Updated book value</dt><dd>{money(target,base)}</dd></div><div><dt>{difference!<0n?'Exchange loss':difference!>0n?'Exchange gain':'No change'}</dt><dd>{money(difference!<0n?-difference!:difference!,base)}</dd></div></>}
    </dl>
    {difference!==null&&difference!==0n&&<p>{difference<0n?'This loss reduces':'This gain increases'} the profit shown for this date.</p>}
    {difference===0n&&<p>The recorded value already matches this rate.</p>}
    <div className="form-actions"><button className="primary" disabled={busy||invalidDate||difference===null||difference===0n}>Record exchange adjustment</button><button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button></div>
  </form>;
}
