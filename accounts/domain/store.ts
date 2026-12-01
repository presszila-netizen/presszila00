import type {SqlDatabase} from '../server/database';
import {projectRecords} from './record-changes';
import { BookError,prepare,type Event,type Fields } from './books';

export type Operation={requestId:string;revision:number;kind:string;fields:Fields};
export type Snapshot={revision:number;events:Event[]};
export type Connection=Pick<SqlDatabase,'prepare'>;
export const requestKey=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9-]{8,80}$/.test(v);
function canonical(v:unknown):string{
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(typeof v==='object'&&v!==null)return '{'+Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+':'+canonical(x)).join(',')+'}';
  return JSON.stringify(v)??'null';
}
export async function hash(value:string|ArrayBuffer){
  const bytes=typeof value==='string'?new TextEncoder().encode(value):value;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
}
// Table names come from this closed pair. Scope values are always bound SQL parameters.
function booksTable(scope:string){
  return scope.startsWith('company/')?'company_book_operations':'test_book_operations';
}
export async function readBooks(db:Connection,scope:string):Promise<Snapshot>{
  const table=booksTable(scope);
  const head=await db.prepare('SELECT max(revision) AS revision FROM '+table+' WHERE scope=?').bind(scope).first<{revision:number|null}>();
  const revision=head?.revision??0, events:Event[]=[];
  let cursor=0;
  while(cursor<revision){
    const page=await db.prepare('SELECT revision,payload FROM '+table+' WHERE scope=? AND revision>? AND revision<=? ORDER BY revision LIMIT 40')
      .bind(scope,cursor,revision).all<{revision:number;payload:string}>();
    if(!page.success||!page.results.length)throw new BookError('Could not read the complete books. Try again.',503);
    for(const row of page.results){if(row.revision!==cursor+1)throw new BookError('Incomplete book history.',503);events.push(...JSON.parse(row.payload) as Event[]);cursor=row.revision;}
  }
  return {revision,events:projectRecords(events)};
}
export async function append(db:Connection,scope:string,input:Operation,document?:Event,actor?:string):Promise<Snapshot>{
  if(!requestKey(input.requestId)||!Number.isSafeInteger(input.revision)||input.revision<0||typeof input.kind!=='string'||!input.fields||typeof input.fields!=='object'||Array.isArray(input.fields))throw new BookError('Invalid request.');
  const company=scope.startsWith('company/'),table=booksTable(scope);
  if(company&&input.kind==='setup'&&input.fields.samples===true)throw new BookError('Sample entries belong in the test workspace.');
  const fingerprint=await hash(canonical({kind:input.kind,fields:input.fields,document,...(actor?{actor}:{})}));
  // Compare-and-swap at the primary database permits one append per revision.
  // One row holds the financial source and all balanced lines, including a whole sample setup.
  const same=async()=>{
    const prior=await db.prepare('select fingerprint from '+table+' where scope=? and request_id=?').bind(scope,input.requestId).first<{fingerprint:string}>();
    if(prior&&prior.fingerprint!==fingerprint)throw new BookError('This request identifier already belongs to a different operation.',409);
    return !!prior;
  };
  if(await same())return readBooks(db,scope);
  const before=await readBooks(db,scope);
  if(input.revision!==before.revision){
    if(await same())return readBooks(db,scope);
    throw new BookError('Another change was saved. Refresh the form and submit again.',409);
  }
  if(company&&!before.revision&&input.kind!=='setup')throw new BookError('Ask the owner to set up the company books first.');
  if(!company&&before.revision>=750)throw new BookError('This test workspace has reached its 750-operation limit. Your existing records remain readable.');
  if(document&&(!before.events.length||!['document','company-logo'].includes(input.kind)))throw new BookError('Create the workspace before uploading a document.');
  const originals=document?(input.kind==='company-logo'?[document,...prepare([...before.events,document],input.kind,input.fields,input.requestId)]:[document]):prepare(before.events,input.kind,input.fields,input.requestId);
  if(company&&input.kind==='setup')originals[0].companyBooks=true;
  const records=actor?originals.map(e=>({...e,recordedBy:actor})):originals;
  const inserted=await db.prepare('insert into '+table+'(scope,revision,request_id,fingerprint,payload,recorded_at) values (?,?,?,?,?,?)')
    .bind(scope,before.revision+1,input.requestId,fingerprint,JSON.stringify(records),new Date().toISOString()).runIfUnique();
  if(!inserted.meta.changes){
    if(await same())return readBooks(db,scope);
    throw new BookError('A different change was saved first. Refresh and review the current balance.',409);
  }
  return {revision:before.revision+1,events:projectRecords([...before.events,...records])};
}
