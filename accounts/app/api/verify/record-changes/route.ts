import {context} from '../../team-context';
import {database,failure,json,verifyOrigin} from '../../common';
import {append,readBooks} from '../../../../domain/store';
import {financials,type Fields} from '../../../../domain/books';
export const dynamic='force-dynamic';
export async function POST(req:Request){try{
  verifyOrigin(req);await context(req,'owner');
  const db=database(),scope='system/record-management-acceptance-v1',date='2026-11-21';
  const write=(revision:number,kind:string,fields:Fields,requestId:string)=>append(db,scope,{revision,kind,fields:{date,...fields},requestId});
  const account='manage-check-setup-a0',reason='Fictional verification';
  await write(0,'setup',{currency:'USD',title:'Fictional test books'},'manage-check-setup');
  await write(1,'record-edit',{target:account,expected:account,reason,values:{title:'Renamed test bank',currency:'USD'}},'manage-rename');
  await write(2,'record-delete',{target:'manage-check-setup-a1',expected:'manage-check-setup-a1',reason},'manage-delete');
  const cost={date,account,category:'Software',amount:'15'};
  await write(3,'expense',cost,'manage-cost');
  const fix={target:'manage-cost',expected:'manage-cost',reason,values:{...cost,amount:'10'}};
  await write(4,'correct-entry',fix,'manage-correction');
  await write(4,'correct-entry',fix,'manage-correction');
  await write(5,'record-archive',{target:account,expected:'manage-rename',reason},'manage-hide');
  await write(6,'record-restore',{target:account,expected:'manage-hide',reason},'manage-restore');
  const {revision,events}=await readBooks(db,scope),s=financials(events),a=events.find(e=>e.id===account);
  if(revision!==7||a?.title!=='Renamed test bank'||a.archived||events.some(e=>e.id==='manage-check-setup-a1')||
    s.cash!==-1000n||s.expenses!==1000n||s.assets!==s.equity+s.liabilities||events.filter(e=>e.kind==='entry-reversal').length!==1)throw Error('Record-change verification failed.');
  return json({result:'passed',renamed:true,deletedUnused:true,archiveRestored:true,correctedExpense:'10.00',idempotentReplay:true});
}catch(e){return failure(e);}}
