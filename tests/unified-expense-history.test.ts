import assert from 'node:assert/strict';
import {test} from 'node:test';
import {accountKind,categoryLabel,categoryOptions,financials,prepare,type Event,type Fields} from '../accounts/domain/books';
import {dashboardCharts} from '../accounts/domain/dashboard-charts';
import {changeStamp,editValues,projectRecords} from '../accounts/domain/record-changes';
import {paymentExpenseCategory,paymentExpenseCategoryKey,paymentExpenseCategoryRecord,paymentExpenseGroup} from '../accounts/domain/payment-expenses';
import {expenseHistoryRecords,matchesRecord,registerTable} from '../accounts/domain/reports';
import {buildReport} from '../accounts/domain/report-center';
import {defaultOptions} from '../accounts/domain/report-catalog';

function books(){
  let events:Event[]=[],seq=0;
  const save=(kind:string,fields:Fields)=>{const result=prepare(events,kind,fields,'unified-'+(++seq));events=projectRecords([...events,...result]);return result[0];};
  save('setup',{date:'2026-01-01',title:'Fixture',currency:'USD'});
  return {save,get events(){return events;},bank:events.find(e=>e.kind==='account')!};
}
const date='2026-08-05';

test('one renameable expense category keeps old keys and journals editable',()=>{
  const b=books();
  const legacy=paymentExpenseCategory('payment-tax');
  const old=b.save('expense',{date,account:b.bank.id,amount:'10',category:legacy,title:'Old manual tax'});
  const original=JSON.stringify(old.journal);
  b.save('payment-expense-name',{date,title:'Taxes and Fee'});
  const options=categoryOptions(b.events,false).filter(c=>c.value.startsWith('@payment/'));
  assert.deepEqual(options,[{value:paymentExpenseCategoryKey,label:'Taxes and Fee'}]);
  assert.equal(categoryLabel(b.events,false,legacy),'Taxes and Fee');
  assert.equal(paymentExpenseCategoryRecord(b.events).title,'Taxes and Fee');
  assert.equal(JSON.stringify(b.events.find(e=>e.id===old.id)?.journal),original);
  const manual=b.save('expense',{date,account:b.bank.id,amount:'5',category:paymentExpenseCategoryKey,title:'Manual tax'});
  assert.equal(manual.journal?.find(l=>l.side==='debit')?.account_id,'fees');
  assert.equal(accountKind('fees'),'Expense');
  assert.equal(dashboardCharts(b.events,'2026-08-31',12).groups.find(g=>g.key===paymentExpenseGroup)?.amount,1500n);
  b.save('correct-entry',{date,target:old.id,expected:changeStamp(old),reason:'Correct name',values:{...editValues(old,b.events),title:'Old manual tax corrected'}});
  const replacement=b.events.find(e=>e.replaces===old.id&&e.kind==='expense')!;
  assert.equal(replacement.splits?.[0].category,legacy);
  assert.equal(replacement.journal?.find(l=>l.side==='debit')?.account_id,'payment-tax');
  assert.equal(financials(b.events).expenses,1500n);
});

test('expense history combines manual expenses and payment deductions once, with source and currency',()=>{
  const b=books();
  const bankPkr=b.save('account',{date,title:'PKR bank',currency:'PKR'});
  b.save('payment-expense-name',{date,title:'Taxes and Fee'});
  const sale=b.save('sale',{date,account:bankPkr.id,currency:'USD',accountRate:'265',amount:'500',category:'PR placements',fee:'8.28',paymentTax:'10',additionalCharges:'1',title:'Client sale'});
  const manual=b.save('expense',{date,account:b.bank.id,amount:'5',category:paymentExpenseCategoryKey,title:'Manual bank charge'});
  const destination=b.save('account',{date,title:'Other bank',currency:'USD'});
  const transfer=b.save('transfer',{date,account:b.bank.id,destination:destination.id,amount:'10',received:'10',fee:'2',reference:'Bank transfer'});
  const history=expenseHistoryRecords(b.events);
  assert.equal(history.length,3);
  const saleRow=history.find(e=>e.kind==='payment-deduction'&&e.target===sale.id)!;
  assert.equal(saleRow.amount,'1928');assert.equal(saleRow.currency,'USD');
  assert.equal(saleRow.journal,undefined);assert.equal(saleRow.fee,'828');assert.equal(saleRow.paymentTax,'1000');
  assert.ok(history.some(e=>e.id===manual.id));
  assert.ok(history.some(e=>e.target===transfer.id&&e.amount==='200'));
  assert.ok(history.every(e=>matchesRecord(b.events,e,'Taxes and Fee')));
  assert.equal(financials(b.events).expenses,2628n);
  const table=registerTable(b.events,history,'Expense history','All dates');
  assert.equal(table.rows.filter(row=>row[1]==='Payment deduction'&&row[2]!=='Subtotal').length,2);
  assert.equal(table.rows.filter(row=>row[1]==='Paid expense'&&row[2]!=='Subtotal').length,1);
  const report=buildReport(b.events,'Expense register',defaultOptions('2026-08-01','2026-08-31'));
  assert.equal(report.rows.filter(row=>row[1]==='Payment deduction').length,2);
  assert.ok(report.sources.some(source=>source.some(ids=>ids.includes(sale.id))));
  const options=defaultOptions('2026-08-01','2026-08-31');
  const summary=buildReport(b.events,'Expense summary',options);
  assert.equal(summary.rows.filter(row=>row[1]==='Client sale').length,1);
  assert.ok(summary.rows.some(row=>row[1]==='Client sale'&&JSON.stringify(row).includes('19.28')));
  const statement=buildReport(b.events,'Profit and loss',options);
  const categoryRows=statement.rows.filter(row=>row[0]==='Taxes and Fee');
  assert.equal(categoryRows.length,1);assert.ok(JSON.stringify(categoryRows[0]).includes('26.28'));
  assert.equal(statement.rows.filter(row=>row[0]==='Payment taxes').length,0);
  b.save('undo-entry',{date,target:sale.id,expected:changeStamp(sale),reason:'Undo sale'});
  assert.equal(expenseHistoryRecords(b.events).filter(e=>e.target===sale.id).length,0);
  assert.equal(financials(b.events).expenses,700n);
});

test('a deduction inside a deposit opens its original deposit',()=>{
  const b=books(),client=b.save('client',{date,title:'Client'});
  const deposit=b.save('deposit',{date,account:b.bank.id,party:client.id,amount:'300',splits:[
    {type:'sale',category:'PR placements',amount:'100',fee:'2',paymentTax:'3'},
    {type:'advance',amount:'200',fee:'1'},
  ]});
  const rows=expenseHistoryRecords(b.events).filter(e=>e.kind==='payment-deduction');
  assert.deepEqual(rows.map(e=>e.amount),['500','100']);
  assert.ok(rows.every(e=>e.target===deposit.id));
  b.save('undo-entry',{date,target:deposit.id,expected:changeStamp(deposit),reason:'Undo deposit'});
  assert.equal(expenseHistoryRecords(b.events).length,0);
});
