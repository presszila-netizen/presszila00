import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balance,cashCode,financials,prepare,type Event,type Fields} from '../accounts/domain/books';
import {changeStamp,projectRecords} from '../accounts/domain/record-changes';
import {accountActivity} from '../accounts/domain/account-activity';
import {hasBackdatedCashChange} from '../accounts/domain/account-values';
import {divideRoundHalfEven,formatMinor,parseMinor} from '../accounts/domain/accounting/money';
import {defaultOptions} from '../accounts/domain/report-catalog';
import {buildReport} from '../accounts/domain/report-center';

function books(){
  let events:Event[]=[],seq=0;
  const save=(kind:string,fields:Fields)=>{const rows=prepare(events,kind,fields,'valuation-test-'+(++seq));events=projectRecords([...events,...rows]);return rows[0];};
  save('setup',{date:'2026-01-01',title:'Valuation fixture',currency:'USD'});
  const account=save('account',{date:'2026-01-01',title:'PKR account',currency:'PKR'});
  return {save,account,get events(){return events;}};
}
const opening=(b:ReturnType<typeof books>,amount='26500',rate='265')=>b.save('opening',{date:'2026-01-02',account:b.account.id,amount,rate,reference:'Opening balance'});
const native=(b:ReturnType<typeof books>,a=b.account)=>balance(b.events,cashCode(a.id),'PKR');
const book=(b:ReturnType<typeof books>,a=b.account)=>balance(b.events,cashCode(a.id));
const signed=(s:string,side:string)=>BigInt(s)*(side==='debit'?1n:-1n);
const balanced=(e:Event)=>e.journal!.reduce((n,l)=>n+signed(l.functional_minor,l.side),0n);

test('foreign currency postings retain an exact half-even conversion when the reciprocal rate is rounded',()=>{
  const b=books(),open=opening(b,'10436.40','240');
  assert.equal(native(b),1043640n);assert.equal(book(b),4348n);assert.equal(balanced(open),0n);
  assert.match(open.journal!.find(line=>line.account_id===cashCode(b.account.id))!.rate_source,/Manual: 240 PKR per USD/);
});

test('foreign journal validation preserves exact conversions at amount and rate boundaries',()=>{
  for(const amount of ['0.01','0.02','10436.40','999999999999.99'])for(const rate of ['240','265','0.000000000000000001','99999999999999999999.999999999999999999']){
    const b=books(),open=opening(b,amount,rate);assert.equal(balanced(open),0n);
  }
});

test('partial foreign-currency expenses use the historical cash value and recognize the exchange difference',()=>{
  const b=books();opening(b);
  const first=b.save('expense',{date:'2026-01-03',account:b.account.id,amount:'13250',rate:'250',category:'Software'});
  assert.equal(native(b),1325000n);assert.equal(book(b),5000n);assert.equal(financials(b.events).map.get('fx-gain'),-300n);assert.equal(balanced(first),0n);
  const second=b.save('expense',{date:'2026-01-04',account:b.account.id,amount:'13250',rate:'220',category:'Software'});
  assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(financials(b.events).map.get('fx-gain'),-1323n);
  assert.equal(financials(b.events).profit,-10000n);assert.equal(balanced(second),0n);
});

test('receiving money into an overdrawn foreign account settles its historical book value',()=>{
  const b=books();
  b.save('expense',{date:'2026-01-02',account:b.account.id,amount:'26500',rate:'265',category:'Software'});
  const deposit=b.save('opening',{date:'2026-01-03',account:b.account.id,amount:'26500',rate:'250',reference:'Deposit'});
  assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(financials(b.events).map.get('fx-loss'),600n);assert.equal(balanced(deposit),0n);
});

test('a withdrawal crossing zero carries the existing value and values the overdraft at the transaction rate',()=>{
  const b=books();opening(b);
  const expense=b.save('expense',{date:'2026-01-03',account:b.account.id,amount:'53000',rate:'250',category:'Software'});
  assert.equal(native(b),-2650000n);assert.equal(book(b),-10600n);assert.equal(financials(b.events).map.get('fx-gain'),-600n);assert.equal(balanced(expense),0n);
  const sale=b.save('sale',{date:'2026-01-04',account:b.account.id,amount:'26500',rate:'250',category:'PR placements'});
  assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(balanced(sale),0n);
});

test('closing a foreign account at a different rate clears the remaining book value with a balanced FX entry',()=>{
  const b=books(),open=opening(b),original=JSON.stringify(open);
  const expense=b.save('expense',{date:'2026-01-03',account:b.account.id,amount:'26500',rate:'250',category:'Software'});
  assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(JSON.stringify(open),original);
  assert.equal(expense.journal!.find(l=>l.account_id==='cash/'+b.account.id&&l.valuation_only)?.functional_minor,'600');
  assert.equal(expense.journal!.find(l=>l.account_id==='fx-gain'&&l.valuation_only)?.functional_minor,'600');
  assert.equal(financials(b.events).profit,-10000n);assert.equal(balanced(expense),0n);
  const report=accountActivity(b.events,b.account,'2026-12-31');
  const adj=report.rows.find(row=>row[5]==='Book value only')!;
  assert.equal(adj[6],'PKR');assert.equal((adj[7] as {decimal:string}).decimal,'0.00');
  assert.equal(report.rows.reduce((n,row)=>n+parseMinor((row[7] as {decimal:string}).decimal,'PKR'),0n),0n);
});

test('a same-currency transfer carries the book value without creating a gain or changing PKR',()=>{
  const b=books();opening(b);
  const destination=b.save('account',{date:'2026-01-01',title:'Investments',currency:'PKR'});
  const transfer=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:'26500',received:'26500',fee:'0',rate:'250',reference:'Transfer'});
  assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(native(b,destination),2650000n);assert.equal(book(b,destination),10000n);
  assert.equal(financials(b.events).map.get('fx-gain')??0n,0n);assert.equal(financials(b.events).map.get('fx-loss')??0n,0n);assert.equal(balanced(transfer),0n);
});

test('a partial PKR-to-PKR transfer carries a proportional book value without asking for a new rate',()=>{
  const b=books();opening(b,'265000','265');
  const destination=b.save('account',{date:'2026-01-01',title:'Savings',currency:'PKR'});
  const t=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:'53000',received:'53000',fee:'0',reference:'Transfer'});
  assert.equal(native(b),21200000n);assert.equal(book(b),80000n);assert.equal(native(b,destination),5300000n);assert.equal(book(b,destination),20000n);
  assert.equal(financials(b.events).map.get('fx-gain')??0n,0n);assert.equal(financials(b.events).map.get('fx-loss')??0n,0n);assert.equal(balanced(t),0n);
  assert.match(t.journal!.find(line=>line.account_id===cashCode(b.account.id)&&!line.valuation_only)!.rate_source,/Derived/);
});

test('same-currency transfers require a rate if a fee or an uncovered amount needs valuation',()=>{
  const b=books();opening(b);
  const destination=b.save('account',{date:'2026-01-01',title:'Fee account',currency:'PKR'});
  const fields={date:'2026-01-03',account:b.account.id,destination:destination.id,amount:'26000',received:'26000',reference:'Transfer'};
  assert.throws(()=>b.save('transfer',{...fields,fee:'100'}),/exchange rate/);
  assert.throws(()=>b.save('transfer',{...fields,amount:'27000',received:'27000',fee:'0'}),/exchange rate/);
});

test('same-currency transfers use the source value even when a different rate is supplied',()=>{
  const b=books();opening(b,'265000','265');
  const destination=b.save('account',{date:'2026-01-01',title:'Current account',currency:'PKR'});
  const t=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:'53000',received:'53000',fee:'0',rate:'250',reference:'Transfer'});
  assert.equal(book(b),80000n);assert.equal(book(b,destination),20000n);
  assert.equal(financials(b.events).map.get('fx-gain')??0n,0n);assert.equal(financials(b.events).map.get('fx-loss')??0n,0n);assert.equal(balanced(t),0n);
});

test('split foreign spending closes both balances exactly across rates and rounding cases',()=>{
  for(let i=1;i<=100;i++){
    const b=books(),amount=BigInt(1000+i*97),first=amount/3n,second=amount-first;
    opening(b,formatMinor(amount,'PKR'),String(200+i));
    const x=b.save('expense',{date:'2026-01-03',account:b.account.id,amount:formatMinor(first,'PKR'),rate:String(220+i),category:'Software'});
    const y=b.save('expense',{date:'2026-01-04',account:b.account.id,amount:formatMinor(second,'PKR'),rate:String(190+i),category:'Software'});
    assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(balanced(x),0n);assert.equal(balanced(y),0n);
  }
});

test('partial same-currency transfers conserve book value across rounding cases',()=>{
  for(let i=1;i<=100;i++){
    const b=books(),amount=BigInt(10000+i*109),sent=amount/3n;opening(b,formatMinor(amount,'PKR'),String(200+i));
    const start=book(b),destination=b.save('account',{date:'2026-01-01',title:'Rounding destination',currency:'PKR'});
    const t=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:formatMinor(sent,'PKR'),received:formatMinor(sent,'PKR'),fee:'0',rate:String(230+i),reference:'Rounding transfer'});
    assert.equal(book(b,destination),divideRoundHalfEven(start*sent,amount));assert.equal(book(b)+book(b,destination),start);
    assert.equal(financials(b.events).map.get('fx-gain')??0n,0n);assert.equal(financials(b.events).map.get('fx-loss')??0n,0n);assert.equal(balanced(t),0n);
  }
});

test('transfers without a new rate preserve exact book value despite derived-rate rounding',()=>{
  for(let i=1;i<=100;i++){
    const b=books(),amount=BigInt(1000000+i*1091),sent=amount/3n;opening(b,formatMinor(amount,'PKR'),String(200+i));
    const start=book(b),destination=b.save('account',{date:'2026-01-01',title:'Derived rate destination',currency:'PKR'});
    const t=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:formatMinor(sent,'PKR'),received:formatMinor(sent,'PKR'),fee:'0',reference:'Derived transfer'});
    assert.equal(book(b,destination),divideRoundHalfEven(start*sent,amount));assert.equal(book(b)+book(b,destination),start);assert.equal(balanced(t),0n);
  }
});

test('a same-currency transfer with a fee allocates the book value and recognizes only the fee difference',()=>{
  const b=books();opening(b);
  const destination=b.save('account',{date:'2026-01-01',title:'Investment account',currency:'PKR'});
  const t=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:'26000',received:'26000',fee:'500',rate:'250',reference:'Transfer with fee'});
  assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(native(b,destination),2600000n);assert.equal(book(b,destination),9811n);
  assert.equal(financials(b.events).map.get('fees'),200n);assert.equal(financials(b.events).map.get('fx-gain'),-11n);assert.equal(balanced(t),0n);
});

test('a transfer that also clears an overdrawn destination closes both foreign book values',()=>{
  const b=books();opening(b);
  const destination=b.save('account',{date:'2026-01-01',title:'Overdrawn account',currency:'PKR'});
  b.save('expense',{date:'2026-01-02',account:destination.id,amount:'26500',rate:'250',category:'Software'});
  const t=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:'26500',received:'26500',fee:'0',rate:'250',reference:'Transfer'});
  assert.equal(native(b),0n);assert.equal(book(b),0n);assert.equal(native(b,destination),0n);assert.equal(book(b,destination),0n);assert.equal(balanced(t),0n);
});

test('a same-currency transfer partially settling an overdraft uses the destination liability value',()=>{
  const b=books();opening(b);
  const destination=b.save('account',{date:'2026-01-01',title:'Overdrawn destination',currency:'PKR'});
  b.save('expense',{date:'2026-01-02',account:destination.id,amount:'26500',rate:'250',category:'Software'});
  const t=b.save('transfer',{date:'2026-01-03',account:b.account.id,destination:destination.id,amount:'13250',received:'13250',fee:'0',rate:'250',reference:'Partial transfer'});
  assert.equal(native(b),1325000n);assert.equal(book(b),5000n);assert.equal(native(b,destination),-1325000n);assert.equal(book(b,destination),-5300n);
  assert.equal(financials(b.events).map.get('fx-gain'),-300n);assert.equal(balanced(t),0n);
});

test('explicit revaluation updates book value and exchange result without changing cash or previous entries, and can be undone',()=>{
  const b=books(),open=opening(b,'213298.05','252.10151522314672'),original=JSON.stringify(open);
  assert.equal(native(b),21329805n);assert.equal(book(b),84608n);
  const adjustment=b.save('cash-revaluation',{date:'2026-02-01',account:b.account.id,rate:'265'});
  assert.equal(native(b),21329805n);assert.equal(book(b),80490n);assert.equal(financials(b.events).map.get('fx-loss'),4118n);
  assert.equal(JSON.stringify(open),original);assert.equal(balanced(adjustment),0n);
  assert.ok(adjustment.journal!.every(line=>line.valuation_only));
  const flow=buildReport(b.events,'Cash flow statement',defaultOptions('2026-01-01','2026-12-31'));
  const flowRow=(label:string)=>flow.rows.find(row=>row[0]===label)!;
  assert.equal((flowRow('Cash from operating activities').at(-1) as {decimal:string}).decimal,'0.00');
  assert.equal((flowRow('Exchange effects on cash').at(-1) as {decimal:string}).decimal,'-41.18');
  const movements=accountActivity(b.events,b.account,'2026-12-31');
  assert.equal(movements.rows[0][5],'Book value only');assert.equal((movements.rows[0][7] as {decimal:string}).decimal,'0.00');
  const cashMovements=buildReport(b.events,'Cash movements',defaultOptions('2026-01-01','2026-12-31'));
  assert.ok(cashMovements.rows.some(row=>row.some(cell=>typeof cell==='string'&&cell.includes('book value adjustment'))));
  b.save('undo-entry',{date:'2026-02-02',target:adjustment.id,expected:changeStamp(adjustment),reason:'Undo test adjustment'});
  assert.equal(native(b),21329805n);assert.equal(book(b),84608n);assert.equal(financials(b.events).profit,0n);
});

test('a backdated movement is flagged for historical exchange review without modifying existing entries',()=>{
  const b=books();opening(b);
  const expense=b.save('expense',{date:'2026-01-04',account:b.account.id,amount:'10000',rate:'250',category:'Software'});
  const original=JSON.stringify(expense.journal);assert.equal(hasBackdatedCashChange(b.events,b.account.id),false);
  b.save('sale',{date:'2026-01-03',account:b.account.id,amount:'26500',rate:'265',category:'PR placements'});
  assert.equal(hasBackdatedCashChange(b.events,b.account.id),true);assert.equal(JSON.stringify(expense.journal),original);
  b.save('cash-revaluation',{date:'2026-02-01',account:b.account.id,rate:'260'});
  assert.equal(hasBackdatedCashChange(b.events,b.account.id),true);
});

test('a legacy residual can be corrected without a rate when its foreign balance is zero',()=>{
  const b=books();opening(b);
  const close=b.save('expense',{date:'2026-01-03',account:b.account.id,amount:'26500',rate:'250',category:'Software'});
  const legacy=b.events.map(row=>row.id===close.id?{...row,journal:row.journal!.filter(l=>!l.valuation_only)}:row);
  assert.equal(balance(legacy,cashCode(b.account.id),'PKR'),0n);assert.equal(balance(legacy,cashCode(b.account.id)),-600n);
  const [adjustment]=prepare(legacy,'cash-revaluation',{date:'2026-01-04',account:b.account.id,rate:''},'legacy-adjustment');
  const after=projectRecords([...legacy,adjustment]);
  assert.equal(balance(after,cashCode(b.account.id),'PKR'),0n);assert.equal(balance(after,cashCode(b.account.id)),0n);assert.equal(balanced(adjustment),0n);
  assert.equal(adjustment.journal!.find(l=>l.account_id==='fx-gain')?.functional_minor,'600');
});

test('revaluation rejects invalid rates, stale dates, base-currency accounts, no change, and closed periods',()=>{
  const b=books();opening(b);
  assert.throws(()=>b.save('cash-revaluation',{date:'2026-01-03',account:b.account.id,rate:'0'}),/positive exchange rate/);
  assert.throws(()=>b.save('cash-revaluation',{date:'2026-01-01',account:b.account.id,rate:'265'}),/latest movement/);
  const usd=b.events.find(e=>e.kind==='account'&&e.currency==='USD')!;
  assert.throws(()=>b.save('cash-revaluation',{date:'2026-01-03',account:usd.id,rate:'265'}),/different currency/);
  assert.throws(()=>b.save('cash-revaluation',{date:'2026-01-03',account:b.account.id,rate:'265'}),/already matches/);
  b.save('period-lock',{date:'2026-02-01',due:'2026-01-31',reason:'Closed'});
  assert.throws(()=>b.save('cash-revaluation',{date:'2026-01-30',account:b.account.id,rate:'250'}),/locked/);
});
