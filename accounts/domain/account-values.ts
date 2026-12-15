import {convertMinorInverse,type Currency} from './accounting/money';
import type {Event} from './books';

/** A display estimate only; it does not change any posted accounting entries. */
export function estimateAccountValue(amount:bigint,currency:Currency,base:Currency,rate:string):bigint|null{
  if(currency===base)return amount;
  try{return convertMinorInverse(amount,currency,base,rate);}catch{return null;}
}

/** A later-recorded entry dated before another movement can change historical FX allocations. */
export function hasBackdatedCashChange(events:Event[],accountId:string):boolean{
  let latest='';const code='cash/'+accountId;
  for(const event of events){
    if(!event.journal?.some(line=>line.account_id===code))continue;
    if(latest&&event.date<latest)return true;
    if(event.date>latest)latest=event.date;
  }
  return false;
}
