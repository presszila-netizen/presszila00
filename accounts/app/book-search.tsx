'use client';
import {dashboardText} from './dashboard-language';
import {isAudit} from '../domain/record-changes';
import {useState} from 'react';
import {matchesRecord} from '../domain/reports';
import type {Event} from '../domain/books';
import type {InlineSave} from './record-picker';
import {today} from './forms';
import {Records} from './records';

export function BookSearch({events,save,busy,urdu,readOnly=false}:{readOnly?:boolean;urdu:boolean;events:Event[];save:InlineSave;busy:boolean}){
  const say=(text:string)=>dashboardText(urdu,text);
  const [query,setQuery]=useState(''),[kind,setKind]=useState('client');
  const name=query.trim(),matches=name?events.filter(e=>!isAudit(e)&&matchesRecord(events,e,name)):[];
  const exists=events.some(e=>e.kind===kind&&e.title.toLowerCase()===name.toLowerCase());
  return <section className="panel"><h2>{readOnly?(urdu?'Entry dhoondein':'Find a record'):say('Find or add something')}</h2>
    <label className="search-label">{say('Search for a client, campaign, payment or bill')}<input type="search" maxLength={200} placeholder={say('Name, invoice number, tag or reference')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {name&&<>{!readOnly&&<div className="find-create"><label>{say('Add as')}<select value={kind} onChange={e=>setKind(e.target.value)}>{['client','supplier','campaign','partner'].map(k=><option key={k} value={k}>{k[0].toUpperCase()+k.slice(1)}</option>)}</select></label>
      <button type="button" className="secondary" disabled={busy||exists} onClick={()=>void save(kind,{date:today(),title:name},undefined,true)}>{exists?say('Already in your books'):'+ Add “'+name+'” as '+kind}</button></div>}
      <Records events={events} rows={matches} withSearch={false} empty="No matching records."/></>}
  </section>;
}
