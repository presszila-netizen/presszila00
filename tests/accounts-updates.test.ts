import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balance,cashCode,categoryLabel,categoryOptions,financials,openAmount,prepare,type Event,type Fields} from '../accounts/domain/books';
import {dashboardCharts} from '../accounts/domain/dashboard-charts';
import {changeStamp,editValues,projectRecords} from '../accounts/domain/record-changes';
import {paymentDeductions} from '../accounts/domain/reports';
import {buildReport} from '../accounts/domain/report-center';
import {defaultOptions} from '../accounts/domain/report-catalog';
import {paymentExpenseGroup,paymentExpenseLabel,paymentExpenseParts} from '../accounts/domain/payment-expenses';
import {convertMinor} from '../accounts/domain/accounting/money';

const date='2026-08-05';
function books(mainCurrency:'USD'|'PKR'='USD'){
  let events:Event[]=[],seq=0;
  const save=(kind:string,fields:Fields)=>{
    const rows=prepare(events,kind,fields,'test-'+(++seq));
    events=projectRecords([...events,...rows]);
    return rows[0];
  };
  save('setup',{date:'2026-01-01',title:'Fixture',currency:mainCurrency});
  const bank=events.find(e=>e.kind==='account')!;
  const client=save('client',{date,title:'Client'});
  return {save,bank,client,get events(){return events;}};
}

test('old sales remain visible and August can be selected',()=>{
  const b=books();
  b.save('sale',{date,account:b.bank.id,amount:'1000',category:'PR placements'});
  assert.equal(financials(b.events).income,100000n);
  assert.equal(dashboardCharts(b.events,'2026-08-31',12).monthly[0].amount,100000n);
  assert.equal(dashboardCharts(b.events,'2026-12-10',12).monthly[2].range.from,'2026-09-01');
});

test('renaming a used child category keeps existing financial entries',()=>{
  const b=books();
  const parent=b.save('sale-category',{date,title:'Media'});
  const child=b.save('sale-category',{date,title:'Press release',parentCategory:'Media'});
  const sale=b.save('sale',{date,account:b.bank.id,amount:'1',category:'Press release'});
  b.save('record-edit',{date,target:child.id,expected:changeStamp(child),reason:'Rename',values:{title:'Articles',parentCategory:'Media'}});
  const updated=b.events.find(e=>e.id===child.id)!;
  assert.equal(updated.categoryKey,'Press release');
  assert.equal(categoryLabel(b.events,true,'Press release'),'Media / Articles');
  assert.ok(categoryOptions(b.events,true).some(c=>c.value==='Press release'&&c.label==='Media / Articles'));
  assert.equal(b.events.find(e=>e.id===sale.id)?.journal?.find(l=>l.account_id==='income/Press release')?.functional_minor,'100');
  assert.throws(()=>b.save('record-delete',{date,target:updated.id,expected:changeStamp(updated),reason:'Remove'}),/Other entries use/);
  assert.throws(()=>b.save('record-edit',{date,target:parent.id,expected:changeStamp(parent),reason:'Move',values:{title:'Media',parentCategory:'Press release'}}),/own parent/);
  const unused=b.save('expense-category',{date,title:'Temporary'});
  b.save('record-delete',{date,target:unused.id,expected:changeStamp(unused),reason:'Remove unused'});
  assert.ok(!b.events.some(e=>e.id===unused.id));
});

test('built-in categories can be renamed or removed without changing historical postings',()=>{
  const b=books();
  const sale=b.save('sale',{date,account:b.bank.id,amount:'25',category:'PR placements'});
  const builtIn=b.save('sale-category',{date,title:'PR placements',defaultCategory:'PR placements'});
  b.save('record-edit',{date,target:builtIn.id,expected:changeStamp(builtIn),reason:'Rename',values:{title:'Press placements'}});
  assert.equal(categoryLabel(b.events,true,'PR placements'),'Press placements');
  assert.ok(categoryOptions(b.events,true).some(c=>c.value==='PR placements'&&c.label==='Press placements'));
  assert.equal(b.events.find(e=>e.id===sale.id)?.journal?.find(l=>l.account_id==='income/PR placements')?.functional_minor,'2500');
  const unused=b.save('expense-category',{date,title:'Software',defaultCategory:'Software'});
  b.save('record-delete',{date,target:unused.id,expected:changeStamp(unused),reason:'Remove'});
  assert.ok(!categoryOptions(b.events,false).some(c=>c.value==='Software'));
  const archived=b.events.find(e=>e.id===unused.id)!;
  b.save('record-restore',{date,target:archived.id,expected:changeStamp(archived),reason:'Restore'});
  assert.ok(categoryOptions(b.events,false).some(c=>c.value==='Software'));
});

test('sale deductions preserve gross income and show the net cash and costs',()=>{
  const b=books();
  const sale=b.save('sale',{date,account:b.bank.id,amount:'500',category:'PR placements',fee:'10',paymentTax:'25',additionalCharges:'5'});
  const totals=financials(b.events);
  assert.equal(totals.income,50000n);
  assert.equal(totals.cash,46000n);
  assert.equal(totals.expenses,4000n);
  assert.equal(totals.profit,46000n);
  assert.deepEqual(paymentDeductions(b.events,[sale]).map(item=>item.amount),[1000n,2500n,500n]);
  assert.equal(sale.journal?.find(l=>l.account_id==='payment-tax')?.functional_minor,'2500');
  assert.equal(editValues(sale,b.events).paymentTax,'25.00');
  const report=buildReport(b.events,'Expense register',defaultOptions('2026-08-01','2026-08-31'));
  assert.ok(report.rows.some(row=>row.includes('Payment deductions / Payment tax')&&JSON.stringify(row).includes('25.00')));
  assert.throws(()=>b.save('sale',{date,account:b.bank.id,amount:'500',category:'PR placements',paymentTax:'500'}),/less than/);
});

test('a USD sale can be received into a PKR account, with USD deductions and a safe correction',()=>{
  const b=books(),account=b.save('account',{date,title:'PKR account',currency:'PKR'});
  const sale=b.save('sale',{date,account:account.id,currency:'USD',accountRate:'265',amount:'500',category:'PR placements',fee:'8.28',paymentTax:'10',additionalCharges:'1'});
  assert.equal(sale.currency,'USD');
  assert.equal(balance(b.events,cashCode(account.id),'PKR'),12739080n);
  assert.equal(financials(b.events).income,50000n);
  assert.equal(financials(b.events).expenses,1928n);
  assert.equal(financials(b.events).cash,48072n);
  assert.deepEqual(paymentDeductions(b.events,[sale]).map(item=>[item.amount,item.currency]),[[828n,'USD'],[1000n,'USD'],[100n,'USD']]);
  const report=buildReport(b.events,'Expense register',defaultOptions('2026-08-01','2026-08-31'));
  assert.ok(report.rows.some(row=>row.includes('Payment deductions / Payment fee')&&row.includes('USD')&&JSON.stringify(row).includes('8.28')));
  const original=editValues(sale,b.events);
  assert.equal(original.accountRate,'265');assert.equal(original.fee,'8.28');assert.equal(original.currency,'USD');
  b.save('correct-entry',{date,target:sale.id,expected:changeStamp(sale),reason:'Correct amount',values:{...original,amount:'600',splits:[{category:'PR placements',amount:'600'}]}});
  assert.equal(balance(b.events,cashCode(account.id),'PKR'),15389080n);
  assert.equal(financials(b.events).income,60000n);
  assert.equal(financials(b.events).expenses,1928n);
  const replacement=b.events.find(e=>e.replaces===sale.id&&e.kind==='sale')!;
  const statement=b.save('statement',{date,account:account.id,status:'in',amount:'153890.80',reference:'Bank receipt'});
  b.save('match',{date,target:statement.id,destination:replacement.id});
});

test('a foreign sale converts correctly when the bank account is the reporting currency',()=>{
  const b=books('PKR');
  const sale=b.save('sale',{date,account:b.bank.id,currency:'USD',accountRate:'265.123',amount:'1.01',category:'PR placements',fee:'0.01'});
  assert.equal(balance(b.events,cashCode(b.bank.id),'PKR'),26512n);
  assert.equal(financials(b.events).income,26777n);
  assert.equal(financials(b.events).expenses,265n);
  assert.equal(financials(b.events).cash,26512n);
  assert.equal(sale.journal?.find(line=>line.account_id===cashCode(b.bank.id))?.rate,'1.000000000000000000');
  const edit=editValues(sale,b.events);assert.equal(edit.accountRate,'265.123');assert.equal(edit.currency,'USD');
  b.save('correct-entry',{date,target:sale.id,expected:changeStamp(sale),reason:'Edit the sale',values:edit});
  assert.equal(balance(b.events,cashCode(b.bank.id),'PKR'),26512n);
});

test('a third sale currency uses its reporting rate and its receiving-account rate independently',()=>{
  const b=books(),account=b.save('account',{date,title:'PKR account',currency:'PKR'});
  const sale=b.save('sale',{date,account:account.id,currency:'GBP',rate:'0.80',accountRate:'350',amount:'100',fee:'10',category:'PR placements'});
  assert.equal(balance(b.events,cashCode(account.id),'PKR'),3150000n);
  assert.equal(financials(b.events).income,12500n);
  assert.equal(financials(b.events).expenses,1250n);
  assert.equal(financials(b.events).cash,11250n);
  const edit=editValues(sale,b.events);assert.equal(edit.rate,'0.80');assert.equal(edit.accountRate,'350');
  b.save('correct-entry',{date,target:sale.id,expected:changeStamp(sale),reason:'Edit the sale',values:edit});
  assert.equal(balance(b.events,cashCode(account.id),'PKR'),3150000n);
  assert.equal(financials(b.events).expenses,1250n);
});

test('cross-currency sales validate rates and allocate rounding without losing a minor unit',()=>{
  const b=books('PKR');
  const input={date,account:b.bank.id,currency:'USD',amount:'1',category:'PR placements',fee:'0.01'};
  assert.throws(()=>b.save('sale',{...input,accountRate:'0'}),/exchange rate/);
  assert.throws(()=>b.save('sale',{...input,accountRate:'0.001'}),/converted amount/);
  for(let i=1;i<=50;i++){
    const gross=(100+i).toString(),fee=(1+i%11).toString(),rate=(1+i/17).toFixed(6);
    const sale=b.save('sale',{...input,amount:(Number(gross)/100).toFixed(2),fee:(Number(fee)/100).toFixed(2),accountRate:rate});
    const cash=sale.journal!.find(l=>l.account_id===cashCode(b.bank.id))!;
    assert.equal(BigInt(cash.amount_minor),convertMinor(BigInt(gross)-BigInt(fee),'USD','PKR',rate));
    assert.equal(cash.amount_minor,cash.functional_minor);
    const debit=sale.journal!.reduce((sum,l)=>sum+(l.side==='debit'?1n:-1n)*BigInt(l.functional_minor),0n);
    assert.equal(debit,0n);
  }
});

test('dashboard groups tax, fees and charges under one expense with separate details',()=>{
  const b=books();
  const categories=['Publication fees','Writers and editors','Design and freelancers','Campaign delivery','Software','Marketing','Hosting','Payroll'];
  for(const [index,category] of categories.entries())
    b.save('expense',{date,account:b.bank.id,amount:String(100-index*10),category});
  b.save('sale',{date,account:b.bank.id,amount:'500',category:'PR placements',fee:'3',paymentTax:'2',additionalCharges:'1'});
  const chart=dashboardCharts(b.events,'2026-12-10',12);
  assert.equal(chart.groups.length,9);
  const group=chart.groups.find(item=>item.key===paymentExpenseGroup)!;
  assert.equal(group.amount,600n);
  assert.deepEqual(paymentExpenseParts.map(part=>group.entries.filter(row=>row.accountCode===part.code).reduce((sum,row)=>sum+row.amount,0n)),[300n,200n,100n]);
  assert.ok(!chart.groups.some(group=>group.key==='other'));
  assert.equal(chart.groups.reduce((sum,group)=>sum+group.amount,0n),chart.positiveTotal);
  const options=defaultOptions('2026-08-01','2026-08-31');
  const expenses=buildReport(b.events,'Expense summary',options);
  assert.ok(expenses.rows.some(row=>row.includes('Payment deductions')));
  assert.ok(expenses.rows.some(row=>JSON.stringify(row).includes('Payment taxes')));
  const profit=buildReport(b.events,'Profit and loss',options);
  assert.ok(profit.rows.some(row=>row.includes('Payment deductions total')&&JSON.stringify(row).includes('6.00')));
  const expenseTotal=profit.rows.find(row=>row.includes('Total operating expenses'));
  assert.ok(expenseTotal&&JSON.stringify(expenseTotal).includes('526.00'));
});

test('correcting a payment updates the parent and avoids counting the reversal twice',()=>{
  const b=books();
  const sale=b.save('sale',{date,account:b.bank.id,amount:'500',category:'PR placements',fee:'10',paymentTax:'25',additionalCharges:'5'});
  const original=editValues(sale,b.events);
  b.save('correct-entry',{date,target:sale.id,expected:changeStamp(sale),reason:'Correct tax',values:{...original,paymentTax:'20'}});
  const chart=dashboardCharts(b.events,'2026-12-10',12);
  const group=chart.groups.find(item=>item.key===paymentExpenseGroup)!;
  assert.equal(group.amount,3500n);
  assert.equal(financials(b.events).expenses,3500n);
  assert.equal(group.entries.filter(row=>row.accountCode==='payment-tax').reduce((sum,row)=>sum+row.amount,0n),2000n);
});

test('renaming the payment parent preserves old entries and updates charts and reports',()=>{
  const b=books();
  const sale=b.save('sale',{date,account:b.bank.id,amount:'500',category:'PR placements',fee:'10',paymentTax:'25',additionalCharges:'5'});
  const journal=JSON.stringify(sale.journal);
  const before=financials(b.events);
  assert.equal(paymentExpenseLabel(b.events),'Payment deductions');
  b.save('payment-expense-name',{date,title:'Processing charges'});
  const chart=dashboardCharts(b.events,'2026-12-10',12);
  const group=chart.groups.find(item=>item.key===paymentExpenseGroup)!;
  assert.equal(group.label,'Processing charges');
  assert.equal(group.amount,4000n);
  assert.equal(JSON.stringify(b.events.find(e=>e.id===sale.id)?.journal),journal);
  assert.equal(financials(b.events).profit,before.profit);
  const options=defaultOptions('2026-08-01','2026-08-31');
  const summary=buildReport(b.events,'Expense summary',options);
  assert.ok(summary.rows.some(row=>row.includes('Processing charges')));
  const report=buildReport(b.events,'Profit and loss',options);
  assert.ok(report.rows.some(row=>row.includes('Processing charges total')&&JSON.stringify(row).includes('40.00')));
  assert.throws(()=>b.save('payment-expense-name',{date,title:'Software'}),/different expense category name/);
  assert.throws(()=>b.save('payment-expense-name',{date,title:'Invalid / Name'}),/different expense category name/);
  b.save('payment-expense-name',{date,title:'Payment deductions'});
  assert.equal(paymentExpenseLabel(b.events),'Payment deductions');
});

test('invoice payment settles gross without posting revenue twice',()=>{
  const b=books();
  const invoice=b.save('invoice',{date,due:'2026-08-20',party:b.client.id,title:'Work',currency:'USD',items:[{description:'Work',quantity:1,unit:'500'}],confirmed:true});
  const before=financials(b.events);
  const receipt=b.save('receipt',{date,target:invoice.id,account:b.bank.id,amount:'500',fee:'10',paymentTax:'25',additionalCharges:'5',reference:'Payment'});
  const after=financials(b.events);
  assert.equal(openAmount(b.events,invoice),0n);
  assert.equal(after.income-before.income,0n);
  assert.equal(after.cash-before.cash,46000n);
  assert.equal(after.expenses-before.expenses,4000n);
  assert.equal(receipt.journal?.find(l=>l.account_id===cashCode(b.bank.id))?.amount_minor,'46000');
  const report=buildReport(b.events,'Payment processing',defaultOptions('2026-08-01','2026-08-31'));
  assert.ok(report.headings.includes('Tax deducted'));
  assert.ok(report.rows.some(row=>JSON.stringify(row).includes('460.00')));
});

test('cross-currency receipt and its editable gross include all deductions',()=>{
  const b=books();
  const account=b.save('account',{date,title:'PKR account',currency:'PKR'});
  const invoice=b.save('invoice',{date,due:'2026-08-20',party:b.client.id,title:'Work',currency:'USD',items:[{description:'Work',quantity:1,unit:'500'}],confirmed:true});
  const before=financials(b.events);
  const receipt=b.save('receipt',{date,target:invoice.id,account:account.id,amount:'500',received:'140000',fee:'2800',paymentTax:'7000',additionalCharges:'1400',rate:'280',reference:'Payment'});
  assert.equal(financials(b.events).expenses-before.expenses,4000n);
  assert.equal(balance([receipt],cashCode(account.id),'PKR'),12880000n);
  assert.equal(receipt.journal?.filter(l=>l.account_id==='fx-gain'||l.account_id==='fx-loss').length,0);
  assert.equal(editValues(receipt,b.events).received,'140000.00');
});

test('split deposits reconcile at the net amount and keep deduction details on edit',()=>{
  const b=books();
  const deposit=b.save('deposit',{date,account:b.bank.id,party:b.client.id,amount:'300',splits:[
    {type:'sale',category:'PR placements',amount:'100',fee:'10',paymentTax:'5',additionalCharges:'2'},
    {type:'advance',amount:'200',fee:'3',paymentTax:'2'},
  ]});
  assert.equal(deposit.amount,'27800');
  assert.equal(balance(b.events,cashCode(b.bank.id),'USD'),27800n);
  const rows=editValues(deposit,b.events).splits as Fields[];
  assert.equal(rows[0].paymentTax,'5.00');
  assert.equal(rows[1].fee,'3.00');
  const statement=b.save('statement',{date,account:b.bank.id,status:'in',amount:'278',reference:'Statement'});
  b.save('match',{date,target:statement.id,destination:deposit.id});
});
