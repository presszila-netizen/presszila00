import {asCurrency,money,openAmount,type Event} from './books';
import {accents} from './invoice-math';

export function invoiceView(events:Event[],doc:Event,asOf:string){
  const currency=asCurrency(doc),total=BigInt(doc.amount??'0');
  const activity=events.filter(e=>e.target===doc.id&&['receipt','apply-advance','credit'].includes(e.kind));
  const paid=activity.filter(e=>e.kind!=='credit').reduce((n,e)=>n+BigInt(e.amount??'0'),0n);
  const credited=activity.filter(e=>e.kind==='credit').reduce((n,e)=>n+BigInt(e.amount??'0'),0n);
  const remaining=doc.kind==='voided-entry'?0n:doc.kind==='draft'?total:openAmount(events,doc);
  const status=doc.kind==='voided-entry'?'Void':doc.kind==='draft'?'Draft':remaining===0n?(credited>0n?'Settled with credit':'Paid'):paid>0n?'Partly paid':credited>0n?'Credit applied':(doc.due??'')<asOf?'Overdue':'Unpaid';
  const amount=(n:bigint|string)=>money(n,currency);
  const totals:[string,string][]=[];
  if(BigInt(doc.discount??'0')||BigInt(doc.tax??'0'))totals.push(['Subtotal',amount(doc.subtotal??total)]);
  if(BigInt(doc.discount??'0'))totals.push(['Discount','−'+amount(doc.discount!)]);
  if(BigInt(doc.tax??'0'))totals.push(['Tax ('+doc.taxPercent+'%)',amount(doc.tax!)]);
  totals.push(['Total',amount(total)],['Paid',amount(paid)]);
  if(credited)totals.push(['Credit applied',amount(credited)]);
  totals.push(['Amount due',amount(remaining)]);
  return {title:doc.title,number:doc.number??doc.wantedNumber??'Number assigned when issued',sender:doc.sender??events[0]?.title??'',
    address:doc.legal??'',client:doc.detail??'',billing:doc.billingAddress??'',issue:doc.date,due:doc.due??'',currency,status,remaining,
    accent:accents[doc.accent??'Blue'],logo:doc.logo,totals,activity,notes:[['Notes',doc.notes],['Payment instructions',doc.instructions],['Terms',doc.terms]].filter((r):r is [string,string]=>!!r[1]),
    rows:(doc.items??[]).map(i=>({name:i.itemName??'',description:i.itemName===i.description?'':i.description,quantity:String(i.quantity),rate:amount(i.unit),total:amount(BigInt(i.unit)*BigInt(i.quantity))}))};
}
export type InvoiceView=ReturnType<typeof invoiceView>;
