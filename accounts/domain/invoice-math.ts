import {divideRoundHalfEven,parseMinor,type Currency} from './accounting/money';

export function invoiceAmounts(subtotal:bigint,discountText:string,taxText:string,currency:Currency){
  if(!/^\d{1,3}(\.\d{1,2})?$/.test(taxText||'0'))throw Error('Enter a tax rate between 0 and 100, with up to two decimals.');
  const rate=parseMinor(taxText||'0','USD'),discount=parseMinor(discountText||'0',currency);
  if(rate>10000n||discount<0n||discount>=subtotal)throw Error('Check the tax rate and use a discount below the subtotal.');
  const net=subtotal-discount,tax=divideRoundHalfEven(net*rate,10000n);
  return {discount,net,tax,total:net+tax};
}
export const accents={Blue:'#214acd',Navy:'#20334e',Teal:'#147367',Plum:'#764368'};
