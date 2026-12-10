import type {Event,Fields} from './books';
import {formatMinor,type Currency} from './accounting/money';
export const directoryKinds=['account','client','campaign','supplier','partner','document','expense-category','sale-category'];
export const editableRows=['time-entry','statement','campaign-status'];
export const isAudit=(r:Event)=>r.kind.startsWith('record-')||r.kind==='entry-reversal'||r.kind==='voided-entry';
export function references(e:Event,r:Event){
  if(e.id===r.id||e.kind.startsWith('record-'))return false;
  if(r.kind.endsWith('-category')&&e.kind===r.kind&&e.parentCategory===(r.categoryKey??r.title))return true;
  if([e.party,e.account,e.campaign,e.billTo,e.destination,e.target,e.attachment,e.logo,e.billedExpense,e.parentDeposit,e.previousDraft].includes(r.id))return true;
  if(e.journal?.some(l=>['cash/','partner-payable/','capital/','drawings/'].some(p=>l.account_id===p+r.id)))return true;
  return r.kind.endsWith('-category')&&!!e.journal?.some(l=>l.account_id===(r.kind==='sale-category'?'income/':'cost/')+(r.categoryKey??r.title));
}
export function changeStamp(e:Event){return e.edition??e.id;}
export function describeRecord(e:Event){
  const {title,date,detail,partnerRole,currency,status,minutes,party,campaign,account,amount,reference}=e;
  return {title,date,detail,partnerRole,currency,status,minutes,party,campaign,account,amount,reference};
}
// Materialize only mutable directory fields. Posted financial corrections retain both journals.
export function projectRecords(events:Event[]):Event[]{
  const result=new Map<string,Event>();
  for(const event of events){
    if(event.kind.startsWith('record-')&&event.target){
      const r=result.get(event.target);
      if(r){
        if(event.kind==='record-delete')result.delete(r.id);
        if(event.kind==='record-edit')result.set(r.id,{...r,...(editableRows.includes(r.kind)?{party:undefined,campaign:undefined,target:undefined,account:undefined,reference:undefined}:{}),...event.changes,edition:event.id});
        if(event.kind==='record-archive'||event.kind==='record-restore')result.set(r.id,{...r,archived:event.kind==='record-archive',edition:event.id});
        if(event.kind==='record-undo')result.set(r.id,{...r,kind:'voided-entry',originalKind:r.originalKind??r.kind,edition:event.id});
      }
    }
    if(event.kind==='entry-reversal'&&event.target){
      const r=result.get(event.target);if(r)result.set(r.id,{...r,kind:'voided-entry',originalKind:r.originalKind??r.kind,edition:event.id});
    }
    result.set(event.id,event);
  }
  return [...result.values()];
}
export function canManage(e:Event){return !isAudit(e)&&(directoryKinds.includes(e.kind)||editableRows.includes(e.kind)||['draft','deposit','match','period-lock'].includes(e.kind)||!!e.journal);}
const quote=(e:Event,account:string)=>e.journal?.find(l=>l.account_id===account)?.rate_source.match(/Manual: ([\d.]+)/)?.[1]??'';
export function editValues(e:Event,all:Event[]):Fields{
  const c=e.currency??'USD',amt=(n:string|undefined,currency:Currency=c)=>n===undefined?'':formatMinor(BigInt(n),currency);
  const sourceCode='cash/'+e.account,destCode='cash/'+e.destination,source=e.journal?.find(l=>l.account_id===sourceCode),dest=e.journal?.find(l=>l.account_id===destCode);
  const income=e.journal?.find(l=>l.account_id.startsWith('income/'));
  const deductionCurrency=e.kind==='sale'?c:source?.currency??c;
  const fields:Fields={date:e.date,title:e.title,detail:e.detail??'',currency:c,account:e.account??'',destination:e.destination??'',party:e.party??'',campaign:e.campaign??'',target:e.target??'',billTo:e.billTo??'',status:e.status??'',notes:e.notes??'',tags:e.tags?.join(', ')??'',
    attachment:e.attachment??'',minutes:String(e.minutes??''),amount:amt(e.amount),due:e.due??e.date,reference:e.reference??(e.kind==='statement'?e.title:''),fee:amt(e.fee,deductionCurrency),paymentTax:amt(e.paymentTax,deductionCurrency),additionalCharges:amt(e.additionalCharges,deductionCurrency),taxReview:!!e.taxReview,method:e.method??'',
    rate:quote(e,e.kind==='bill'?'ap':e.kind==='sale'&&source?.currency!==c?income?.account_id??'':sourceCode),accountRate:e.accountRate??'',destinationRate:quote(e,destCode)};
  if(dest)fields.received=amt(dest.amount_minor,dest.currency);
  else if(source&&['advance','receipt'].includes(e.kind))fields.received=amt(String(BigInt(source.amount_minor)+BigInt(e.fee??0)+BigInt(e.paymentTax??0)+BigInt(e.additionalCharges??0)),source.currency);
  if(e.splits)fields.splits=e.splits.map(s=>({category:s.category,amount:amt(s.amount)}));
  else if(['sale','expense','bill'].includes(e.kind)&&e.category)fields.splits=[{category:e.category,amount:amt(e.amount)}];
  if(e.kind==='deposit'){
    const parts=all.filter(x=>x.parentDeposit===e.id&&!isAudit(x));
    fields.splits=parts.map((r,i)=>({amount:amt(e.splits?.[i]?.amount),type:r.kind,target:r.target??'',category:r.category??'',party:r.party??'',source:r.kind==='transfer'?r.account:'',originalAmount:amt(r.amount,r.currency??c),sourceRate:quote(r,'cash/'+r.account),fee:amt(r.fee),paymentTax:amt(r.paymentTax),additionalCharges:amt(r.additionalCharges)}));
    if(parts.length)fields.rate=quote(parts[0],'cash/'+e.account);
  }
  return fields;
}
