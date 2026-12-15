import {convertMinorInverse,type Currency} from './accounting/money';

/** A display estimate only; it does not change any posted accounting entries. */
export function estimateAccountValue(amount:bigint,currency:Currency,base:Currency,rate:string):bigint|null{
  if(currency===base)return amount;
  try{return convertMinorInverse(amount,currency,base,rate);}catch{return null;}
}
