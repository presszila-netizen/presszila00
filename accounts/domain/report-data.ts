import {type Event,accountKind} from './books';
import type {PostingLine} from './accounting/posting';
import {divideRoundHalfEven,formatMinor,type Currency} from './accounting/money';
import type {ReportTable} from './files/table';
export type Style='section'|'detail'|'subtotal'|'total';
export type ClientBalance={currency:Currency;unpaid:bigint;advance:bigint;net:bigint};
export type ReportResult=ReportTable&{clientBalances?:ClientBalance[];styles:Style[];sources:string[][][];pages?:number;page?:number};
export const decimal=(n:bigint|string,c:Currency)=>({decimal:formatMinor(BigInt(n),c)});
export const signed=(l:PostingLine)=>BigInt(l.functional_minor)*(l.side==='debit'?1n:-1n);
export function reportTags(all:Map<string,Event>,e:Event){
  return [...new Set([...e.tags??[],...all.get(e.parentDeposit??'')?.tags??[],...all.get(e.target??'')?.tags??[]])];
}
export type Amount={n:bigint;ids:Set<string>};
export type Figures=Map<string,Amount>;
export function add(map:Figures,key:string,n:bigint,id:string){const old=map.get(key)??{n:0n,ids:new Set<string>()};old.n+=n;old.ids.add(id);map.set(key,old);}
export function combine(map:Figures,keys:string[]):Amount{
  const out={n:0n,ids:new Set<string>()};
  for(const k of keys){const a=map.get(k);if(a){out.n+=a.n;for(const id of a.ids)out.ids.add(id);}}
  return out;
}
// Payments release the historical service amount excluding tax. Bill settlements release
// each original expense category proportionally, carrying rounding through the final payment.
export function cashResults(all:Event[]){
  const result=new Map<string,Map<string,bigint>>(),index=new Map(all.map(e=>[e.id,e])),used=new Map<string,bigint>();
  for(const e of all){
    const map=new Map<string,bigint>();
    const put=(k:string,n:bigint)=>map.set(k,(map.get(k)??0n)+n);
    for(const l of e.journal??[]){
      const kind=accountKind(l.account_id);
      if(kind==='Income'&&e.kind!=='invoice'&&e.kind!=='credit')put(l.account_id,-signed(l));
      if(kind==='Expense'&&e.kind!=='bill')put(l.account_id,signed(l));
    }
    const source=index.get(e.target??'');
    if(source&&(source.kind==='invoice'||source.kind==='bill')&&['receipt','credit','apply-advance','bill-payment'].includes(e.kind)){
      const ctrl=source.kind==='invoice'?'ar':'ap';
      const carrying=BigInt(e.journal?.find(l=>l.account_id===ctrl)?.functional_minor??'0');
      const gross=BigInt(source.journal?.find(l=>l.account_id===ctrl)?.functional_minor??'0'),before=used.get(source.id)??0n,after=before+carrying;
      used.set(source.id,after);
      if(gross&&e.kind!=='credit'){
        let cumulative=0n,last=0n;
        for(const l of source.journal??[]){
          if(l.account_id===ctrl)continue;
          cumulative+=BigInt(l.functional_minor);
          const amount=divideRoundHalfEven(after*cumulative,gross)-divideRoundHalfEven(before*cumulative,gross);
          if(l.account_id!=='tax-payable')put(l.account_id,amount-last);
          last=amount;
        }
      }
    }
    result.set(e.id,map);
  }
  return result;
}
