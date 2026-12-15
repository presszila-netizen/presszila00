import {asCurrency,cashCode,workspaceCurrency,type Event} from './books';
import {formatMinor} from './accounting/money';
import {typeLabel} from './reports';
import type {Cell,ReportTable} from './files/table';

/** Keep reversals and original entries together so the export reconciles to the account balance. */
export function accountActivity(events:Event[],account:Event,through:string):ReportTable{
  const base=workspaceCurrency(events),code=cashCode(account.id),items:{date:string;order:number;row:Cell[]}[]=[],names=new Map(events.map(e=>[e.id,e.title]));
  events.forEach((event,order)=>{
    if(event.date>through)return;
    for(const line of event.journal??[]){
      if(line.account_id!==code)continue;
      const sign=line.side==='debit'?1n:-1n;
      const kind=event.kind==='voided-entry'?'Voided '+typeLabel(event.originalKind??'entry'):event.kind==='entry-reversal'?'Reversal':typeLabel(event.kind);
      const c=line.valuation_only?asCurrency(account):line.currency;
      items.push({date:event.date,order,row:[event.date,kind,event.title,event.reference??'',names.get(event.party??'')??'',line.valuation_only?'Book value only':line.side==='debit'?'In':'Out',c,
        {decimal:formatMinor(line.valuation_only?0n:sign*BigInt(line.amount_minor),c)},{decimal:formatMinor(sign*BigInt(line.functional_minor),base)},line.rate_source]});
    }
  });
  items.sort((a,b)=>b.date.localeCompare(a.date)||b.order-a.order);
  return {title:'Account movements',context:account.title+' · Through '+through+' · Book values in '+base,
    headings:['Date','Type','Entry','Reference','Client or supplier','Direction','Currency','Account amount','Book amount ('+base+')','Recorded rate'],rows:items.map(item=>item.row)};
}
