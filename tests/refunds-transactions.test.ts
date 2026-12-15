import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balance,cashCode,categoryLabel,categoryOptions,financials,prepare,refundableSaleAmount,type Event,type Fields} from '../accounts/domain/books';
import {dashboardCharts} from '../accounts/domain/dashboard-charts';
import {changeStamp,editValues,projectRecords} from '../accounts/domain/record-changes';
import {paymentExpenseCategory,paymentExpenseCategoryKey,paymentExpenseGroup} from '../accounts/domain/payment-expenses';
import {paymentDeductions} from '../accounts/domain/reports';
import {buildReport} from '../accounts/domain/report-center';
import {defaultOptions} from '../accounts/domain/report-catalog';

function books(currency:'USD'|'PKR'='USD'){
  let events:Event[]=[],seq=0;
  const save=(kind:string,fields:Fields)=>{const result=prepare(events,kind,fields,'refund-test-'+(++seq));events=projectRecords([...events,...result]);return result[0];};
  save('setup',{date:'2026-01-01',title:'Fixture',currency});
  const bank=events.find(e=>e.kind==='account')!;
  const client=save('client',{date:'2026-01-01',title:'Fixture client'});
  return {save,bank,client,get events(){return events;}};
}

test('a full paid-sale refund leaves the original fee and other deductions as expenses',()=>{
  const b=books();
  const sale=b.save('sale',{date:'2026-08-01',account:b.bank.id,party:b.client.id,amount:'500',category:'PR placements',fee:'10',paymentTax:'5',additionalCharges:'2'});
  const before=JSON.stringify(sale.journal);
  const refund=b.save('sale-refund',{date:'2026-09-01',target:sale.id,account:b.bank.id,amount:'500'});
  assert.equal(refund.target,sale.id);assert.equal(refund.party,b.client.id);
  assert.equal(refundableSaleAmount(b.events,sale),0n);
  assert.equal(financials(b.events).income,0n);assert.equal(financials(b.events).expenses,1700n);
  assert.equal(financials(b.events).cash,-1700n);assert.equal(financials(b.events).profit,-1700n);
  assert.equal(JSON.stringify(sale.journal),before);
  const chart=dashboardCharts(b.events,'2026-09-30',12);
  assert.equal(chart.monthly[0].amount,-50000n);
  assert.equal(chart.groups.find(g=>g.key===paymentExpenseGroup)?.amount,1700n);
  const ledger=buildReport(b.events,'Client ledger',{...defaultOptions('2026-01-01','2026-12-31'),clientId:b.client.id});
  assert.ok(ledger.rows.some(row=>JSON.stringify(row).includes('Sale refunded')));
  assert.throws(()=>b.save('sale-refund',{date:'2026-09-02',target:sale.id,account:b.bank.id,amount:'0.01'}),/remaining amount/);
});

test('partial refunds cannot exceed the sale, and a correction restores the correct remaining amount',()=>{
  const b=books(),sale=b.save('sale',{date:'2026-08-05',account:b.bank.id,amount:'500',category:'PR placements',fee:'10'});
  assert.throws(()=>b.save('sale-refund',{date:'2026-08-04',target:sale.id,account:b.bank.id,amount:'1'}),/on or after/);
  const first=b.save('sale-refund',{date:'2026-08-06',target:sale.id,account:b.bank.id,amount:'200'});
  assert.equal(refundableSaleAmount(b.events,sale),30000n);
  assert.throws(()=>b.save('sale-refund',{date:'2026-08-06',target:sale.id,account:b.bank.id,amount:'301'}),/remaining amount/);
  b.save('correct-entry',{date:'2026-08-07',target:first.id,expected:changeStamp(first),reason:'Correct amount',values:{...editValues(first,b.events),amount:'150'}});
  assert.equal(refundableSaleAmount(b.events,sale),35000n);
  assert.equal(financials(b.events).income,35000n);assert.equal(financials(b.events).expenses,1000n);
  b.save('sale-refund',{date:'2026-08-08',target:sale.id,account:b.bank.id,amount:'350'});
  assert.equal(refundableSaleAmount(b.events,sale),0n);assert.equal(financials(b.events).profit,-1000n);
  assert.throws(()=>b.save('undo-entry',{date:'2026-08-09',target:sale.id,expected:changeStamp(sale),reason:'Undo'}),/linked/);
});

test('a USD refund can be paid from a PKR bank account using the actual refund rate',()=>{
  const b=books(),bank=b.save('account',{date:'2026-01-01',title:'PKR bank',currency:'PKR'});
  const sale=b.save('sale',{date:'2026-08-05',account:bank.id,currency:'USD',accountRate:'265',amount:'500',category:'PR placements',fee:'10'});
  const refund=b.save('sale-refund',{date:'2026-08-06',target:sale.id,account:bank.id,amount:'200',accountRate:'270'});
  assert.equal(refund.currency,'USD');assert.equal(refund.accountRate,'270');
  assert.equal(refund.journal?.find(l=>l.account_id===cashCode(bank.id))?.amount_minor,'5400000');
  assert.equal(balance(b.events,cashCode(bank.id),'PKR'),7585000n);
  assert.equal(financials(b.events).income,30000n);assert.equal(financials(b.events).map.get('fees'),1000n);
  assert.equal(financials(b.events).map.get('fx-loss'),377n);assert.equal(financials(b.events).expenses,1377n);
  assert.equal(editValues(refund,b.events).accountRate,'270');
  const statement=b.save('statement',{date:'2026-08-06',account:bank.id,status:'out',amount:'54000',reference:'Refund'});
  b.save('match',{date:'2026-08-06',target:statement.id,destination:refund.id});
});

test('exchange differences on a refund are recorded while the original fee remains an expense',()=>{
  const b=books('PKR');
  const sale=b.save('sale',{date:'2026-08-05',account:b.bank.id,currency:'USD',accountRate:'265',amount:'500',category:'PR placements',fee:'10'});
  const refund=b.save('sale-refund',{date:'2026-08-06',target:sale.id,account:b.bank.id,amount:'200',accountRate:'270'});
  assert.equal(refund.journal?.find(l=>l.account_id==='sales-credits')?.functional_minor,'5300000');
  assert.equal(refund.journal?.find(l=>l.account_id==='fx-loss')?.functional_minor,'100000');
  assert.equal(financials(b.events).income,7950000n);
  assert.equal(financials(b.events).expenses,365000n);
});

test('successive foreign-currency refunds fully reverse the original revenue including rounding',()=>{
  const b=books();
  const sale=b.save('sale',{date:'2026-08-05',account:b.bank.id,currency:'GBP',accountRate:'1.3333333333',amount:'1',category:'PR placements',fee:'0.01'});
  for(const amount of ['0.33','0.33','0.34'])b.save('sale-refund',{date:'2026-08-06',target:sale.id,account:b.bank.id,amount,accountRate:'1.4'});
  assert.equal(refundableSaleAmount(b.events,sale),0n);
  assert.equal(financials(b.events).income,0n);
  assert.equal(financials(b.events).map.get('fees'),1n);
  assert.equal(financials(b.events).map.get('fx-loss'),7n);
  assert.equal(financials(b.events).cash,-8n);
  const cashReport=buildReport(b.events,'Profit and loss',{...defaultOptions('2026-08-01','2026-08-31'),basis:'Cash management'});
  assert.ok(cashReport.rows.some(row=>row.includes('Net income')&&JSON.stringify(row).includes('-0.08')));
});

test('a paid sale inside a split deposit can be refunded without undoing the deposit',()=>{
  const b=books(),deposit=b.save('deposit',{date:'2026-08-05',account:b.bank.id,party:b.client.id,amount:'500',splits:[
    {type:'sale',category:'PR placements',amount:'300',fee:'10'},{type:'advance',amount:'200'},
  ]});
  const sale=b.events.find(e=>e.kind==='sale'&&e.parentDeposit===deposit.id)!;
  const refund=b.save('sale-refund',{date:'2026-08-06',target:sale.id,account:b.bank.id,amount:'300'});
  assert.equal(refund.target,sale.id);assert.equal(financials(b.events).income,0n);assert.equal(financials(b.events).expenses,1000n);
  assert.throws(()=>b.save('undo-entry',{date:'2026-08-07',target:deposit.id,expected:changeStamp(deposit),reason:'Undo'}),/linked/);
});

test('manual payment fees and taxes use the same grouped expense accounts',()=>{
  const b=books(),fee=paymentExpenseCategory('fees'),tax=paymentExpenseCategory('payment-tax'),extra=paymentExpenseCategory('payment-extra-charges');
  assert.deepEqual(categoryOptions(b.events,false).filter(c=>c.value.startsWith('@payment/')).map(c=>c.value),[paymentExpenseCategoryKey]);
  assert.equal(categoryLabel(b.events,false,tax),'Payment deductions');
  const expense=b.save('expense',{date:'2026-08-05',account:b.bank.id,amount:'10',splits:[{category:fee,amount:'4'},{category:tax,amount:'5'},{category:extra,amount:'1'}]});
  const bill=b.save('bill',{date:'2026-08-05',due:'2026-08-15',currency:'USD',amount:'7',category:tax});
  assert.deepEqual(expense.journal?.filter(l=>l.side==='debit').map(l=>l.account_id),['fees','payment-tax','payment-extra-charges']);
  assert.equal(bill.journal?.find(l=>l.side==='debit')?.account_id,'payment-tax');
  assert.equal(paymentDeductions(b.events,[expense,bill]).length,0);
  assert.equal(dashboardCharts(b.events,'2026-08-31',12).groups.find(g=>g.key===paymentExpenseGroup)?.amount,1700n);
  b.save('payment-expense-name',{date:'2026-08-05',title:'Taxes and fees'});
  assert.equal(categoryLabel(b.events,false,tax),'Taxes and fees');
  assert.throws(()=>b.save('expense-category',{date:'2026-08-05',title:'Invalid child',parentCategory:tax}),/parent category/);
});
