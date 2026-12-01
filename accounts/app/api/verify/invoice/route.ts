import {context} from '../../team-context';
import {database,failure,json,verifyOrigin} from '../../common';
import {append} from '../../../../domain/store';
import {balance,financials,type Fields} from '../../../../domain/books';
import {invoiceView} from '../../../../domain/invoice-view';
export const dynamic='force-dynamic';
export async function POST(req:Request){try{
  verifyOrigin(req);await context(req,'owner');const db=database(),date='2026-11-21',scope='system/custom-invoice-deposit-v1';
  const save=(revision:number,kind:string,fields:Fields,requestId:string)=>append(db,scope,{revision,kind,requestId,fields:{date,...fields}});
  await save(0,'setup',{currency:'USD',title:'Fictional test business'},'invoice-check-setup');
  await save(1,'client',{title:'Fictional test client'},'invoice-check-client');
  await save(2,'draft',{title:'Fictional feature',invoiceNumber:'TEST-PR-500',currency:'USD',due:date,party:'invoice-check-client',
    sender:'Fictional agency',billingAddress:'Test billing details',accent:'Teal',items:[{itemName:'PR feature',description:'Fictional placement',unit:'250',quantity:2}]},'invoice-check-draft');
  await save(3,'issue-draft',{target:'invoice-check-draft',confirmed:true},'invoice-check-issued');
  const fields={account:'invoice-check-setup-a0',party:'invoice-check-client',title:'Fictional bank deposit',amount:'200',splits:[
    {type:'receipt',target:'invoice-check-issued',amount:'150'},{type:'advance',amount:'50'}]};
  await save(4,'deposit',fields,'invoice-check-deposit');
  const snapshot=await save(4,'deposit',fields,'invoice-check-deposit'),e=snapshot.events,s=financials(e),doc=e.find(r=>r.id==='invoice-check-issued')!;
  const view=invoiceView(e,doc,date);
  if(snapshot.revision!==5||view.number!=='TEST-PR-500'||view.status!=='Partly paid'||view.remaining!==35000n||s.cash!==20000n||s.income!==50000n||balance(e,'advances')!==-5000n||s.assets!==s.liabilities+s.equity)throw Error('Invoice and deposit verification failed.');
  return json({result:'passed',invoiceTotal:'500.00',invoicePaid:'150.00',invoiceDue:'350.00',depositTotal:'200.00',unearnedAdvance:'50.00',idempotentReplay:true});
}catch(e){return failure(e);}}
