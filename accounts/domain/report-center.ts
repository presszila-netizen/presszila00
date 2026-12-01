import {clientLedger} from './client-ledger';
import {isAudit} from './record-changes';
import type {Event} from './books';
import {listReports,snapshotKeys,statementKeys,type ReportOptions} from './report-catalog';
import {detailReport} from './report-details';
import {reportTags} from './report-data';
import {statement} from './statements';

export function buildReport(all:Event[],key:string,opt:ReportOptions){
  const spec=listReports.find(r=>r.key===key);if(!spec)throw Error('Choose a report.');
  if(key==='Client ledger')return clientLedger(all,opt.clientId,opt.from,opt.to);
  const snapshot=snapshotKeys.includes(key),index=new Map(all.map(e=>[e.id,e]));
  const o={...opt,tag:snapshot?'':opt.tag,type:snapshot?'':opt.type};
  if(!['General ledger','General journal','Cash movements'].includes(key))all=all.filter(e=>!isAudit(e));
  const selected=all.filter(e=>(!o.tag||reportTags(index,e).includes(o.tag))&&(!o.type||e.kind===o.type));
  const t=statementKeys.includes(key)?statement(all,selected,key,o):detailReport(all,selected,key,o,spec.label);
  if(snapshot)t.context='As of '+o.to+' · Main currency '+(all[0]?.currency??'USD');
  t.filters=[...(o.tag?['Tag · '+o.tag]:[]),...(o.type?['Transaction · '+o.type]:[])];
  if(['Profit and loss','Income statement % of sales'].includes(key))t.filters.push('Basis · '+o.basis);
  if(key==='Expense summary')t.filters.push('Grouped by '+o.group.toLowerCase());
  if(!o.totals&&statementKeys.includes(key)&&o.columns!=='Total'){
    t.headings.pop();t.rows.forEach(r=>r.pop());t.sources.forEach(r=>r.pop());
  }
  return t;
}
