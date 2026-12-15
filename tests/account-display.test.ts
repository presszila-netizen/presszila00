import assert from 'node:assert/strict';
import {test} from 'node:test';
import {strFromU8,unzipSync} from 'fflate';
import {formatMinor,groupDecimal,parseMinor,ungroupInput} from '../accounts/domain/accounting/money';
import {estimateAccountValue} from '../accounts/domain/account-values';
import {balance,cashCode,money,prepare,type Event,type Fields} from '../accounts/domain/books';
import {projectRecords,changeStamp,editValues} from '../accounts/domain/record-changes';
import {accountActivity} from '../accounts/domain/account-activity';
import {cellText} from '../accounts/domain/files/table';
import {numberCell} from '../accounts/domain/files/csv';
import {encodeWorkbook} from '../accounts/domain/files/workbook';

test('amounts are grouped for display without losing exact digits or changing raw decimals',()=>{
  assert.equal(groupDecimal('213298.05'),'213,298.05');
  assert.equal(groupDecimal('-12345678901234567890.12'),'-12,345,678,901,234,567,890.12');
  assert.equal(groupDecimal('1000.'),'1,000.');
  assert.equal(formatMinor(21329805n,'PKR'),'213298.05');
  assert.equal(money(21329805n,'PKR'),'PKR 213,298.05');
  assert.equal(cellText({decimal:'213298.05'}),'213,298.05');
  assert.equal(ungroupInput('213,298.05'),'213298.05');
  assert.equal(parseMinor(ungroupInput('213,298.05'),'PKR'),21329805n);
  assert.equal(ungroupInput('21,32.98'),'21,32.98');
  assert.throws(()=>parseMinor(ungroupInput('21,32.98'),'PKR'));
});

test('account estimates use the entered rate and never alter recorded amounts',()=>{
  const original=21329805n,recorded=84608n;
  assert.equal(estimateAccountValue(original,'PKR','USD','265'),80490n);
  assert.equal(estimateAccountValue(40000000n,'PKR','USD','265'),150943n);
  assert.equal(estimateAccountValue(0n,'PKR','USD','265'),0n);
  assert.equal(estimateAccountValue(-26500n,'PKR','USD','265'),-100n);
  assert.equal(estimateAccountValue(original,'PKR','USD',''),null);
  assert.equal(estimateAccountValue(original,'PKR','USD','0'),null);
  assert.equal(estimateAccountValue(recorded,'USD','USD',''),recorded);
  assert.equal(original,21329805n);assert.equal(recorded,84608n);
});

test('exports keep financial values numeric and preserve exact ungrouped CSV values',()=>{
  const bytes=encodeWorkbook({title:'Fixture',context:'USD',headings:['Amount'],rows:[[{decimal:'213298.05'}],[{decimal:'1234567890123456.78'}]]});
  const zip=unzipSync(bytes),sheet=strFromU8(zip['xl/worksheets/sheet1.xml']),styles=strFromU8(zip['xl/styles.xml']);
  assert.match(sheet,/<v>213298\.05<\/v>/);
  assert.match(sheet,/1,234,567,890,123,456\.78/);
  assert.match(styles,/numFmtId="4"/);
  assert.equal(numberCell('213298.05'),'213298.05');
  assert.throws(()=>numberCell('213,298.05'));
});

test('account movement export includes reversals and reconciles through the selected date',()=>{
  let events:Event[]=[],seq=0;
  const save=(kind:string,fields:Fields)=>{const result=prepare(events,kind,fields,'display-test-'+(++seq));events=projectRecords([...events,...result]);return result[0];};
  save('setup',{date:'2026-01-01',title:'Fixture',currency:'USD'});
  const account=save('account',{date:'2026-01-01',title:'PKR account',currency:'PKR'});
  save('opening',{date:'2026-01-02',account:account.id,amount:'100000',rate:'250',reference:'Opening'});
  const expense=save('expense',{date:'2026-01-03',account:account.id,amount:'10000',rate:'260',category:'Software'});
  save('correct-entry',{date:'2026-01-04',target:expense.id,expected:changeStamp(expense),reason:'Correct amount',values:{...editValues(expense,events),amount:'5000',splits:[{category:'Software',amount:'5000'}]}});
  save('expense',{date:'2027-01-01',account:account.id,amount:'100',rate:'260',category:'Software'});
  const asOf='2026-12-31',through=events.filter(e=>e.date<=asOf),report=accountActivity(events,account,asOf);
  const sum=(column:number,c:'PKR'|'USD')=>report.rows.reduce((n,row)=>n+parseMinor((row[column] as {decimal:string}).decimal,c),0n);
  assert.equal(sum(7,'PKR'),balance(through,cashCode(account.id),'PKR'));
  assert.equal(sum(8,'USD'),balance(through,cashCode(account.id)));
  assert.ok(report.rows.some(row=>row.includes('Reversal')));
  assert.ok(report.rows.every(row=>String(row[0])<=asOf));
});
