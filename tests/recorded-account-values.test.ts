import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balance,cashCode,prepare,type Event,type Fields} from '../accounts/domain/books';
import {changeStamp,projectRecords} from '../accounts/domain/record-changes';
import {tableFor} from '../accounts/domain/reports';

function fixture(){
  let events:Event[]=[],seq=0;
  const save=(kind:string,fields:Fields)=>{const result=prepare(events,kind,fields,'book-value-test-'+(++seq));events=projectRecords([...events,...result]);return result[0];};
  save('setup',{date:'2026-01-01',title:'Fixture',currency:'USD'});
  const account=save('account',{date:'2026-01-01',title:'PKR bank',currency:'PKR'});
  return {save,account,get events(){return events;}};
}
const tableRow=(events:Event[],account:Event,to='2026-12-31')=>{
  const table=tableFor(events,'Account balances','2026-01-01',to);
  const row=table.rows.find(r=>r[0]===account.title);assert.ok(row);return row;
};
const decimal=(value:unknown)=>{assert.ok(value&&typeof value==='object'&&'decimal' in value);return value.decimal;};

test('account values use each recorded transaction rather than a new display rate',()=>{
  const b=fixture();
  for(const [date,rate] of [['2026-01-02','265'],['2026-01-03','270']]){
    b.save('sale',{date,account:b.account.id,currency:'USD',amount:'100',accountRate:rate,category:'PR placements'});
  }
  const row=tableRow(b.events,b.account);
  assert.equal(decimal(row[2]),'53500.00');assert.equal(decimal(row[3]),'200.00');
  const earlier=tableRow(b.events,b.account,'2026-01-02');
  assert.equal(decimal(earlier[2]),'26500.00');assert.equal(decimal(earlier[3]),'100.00');
});

test('recorded values include saved exchange adjustments and their undo without changing the account currency balance',()=>{
  const b=fixture();
  b.save('opening',{date:'2026-01-02',account:b.account.id,amount:'26500',rate:'265',reference:'Opening'});
  const before=JSON.stringify(b.events);
  const adjustment=b.save('cash-revaluation',{date:'2026-01-03',account:b.account.id,rate:'250'});
  assert.equal(decimal(tableRow(b.events,b.account)[2]),'26500.00');assert.equal(decimal(tableRow(b.events,b.account)[3]),'106.00');
  assert.equal(JSON.stringify(b.events.slice(0,-1)),before);
  b.save('undo-entry',{date:'2026-01-04',target:adjustment.id,expected:changeStamp(adjustment),reason:'Undo test'});
  const after=tableRow(b.events,b.account);
  assert.equal(decimal(after[2]),'26500.00');assert.equal(decimal(after[3]),'100.00');
  assert.equal(balance(b.events,cashCode(b.account.id),'PKR'),2650000n);
});
