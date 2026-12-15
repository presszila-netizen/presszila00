'use client';
import {useState} from 'react';
import {activeDraft,asCurrency,balance,cashCode,categoryOptions,currencies,money,openAmount,refundableSaleAmount,workspaceCurrency,type Event} from '../domain/books';
import {canManage,changeStamp,directoryKinds,editableRows,editValues,isAudit,references} from '../domain/record-changes';
import {EntryForm,today} from './forms';
import {TransactionEntry} from './transaction-entry';
import {FileButtons,RecordDetail,Records,kindName} from './records';
import {paymentExpenseCode} from '../domain/payment-expenses';
import {accountActivity} from '../domain/account-activity';
import {RevalueAccount} from './revalue-account';
import type {InlineSave} from './record-picker';

type Props={record:Event;events:Event[];busy:boolean;save:InlineSave;close:()=>void;launch:(kind:string,id:string)=>void};
export function ManageRecord({record,events,busy,save,close,launch}:Props){
  const [original]=useState(record),[step,setStep]=useState('view'),[reason,setReason]=useState('');
  const [name,setName]=useState(record.title),[partnerRole,setPartnerRole]=useState(record.partnerRole??''),[detail,setDetail]=useState(record.detail??''),[currency,setCurrency]=useState(asCurrency(record));
  const [parentCategory,setParentCategory]=useState(record.parentCategory??'');
  const r=step==='view'?record:original;
  const directory=directoryKinds.includes(r.kind),editable=editableRows.includes(r.kind),related=events.filter(e=>references(e,r));
  const activeParents=new Set(categoryOptions(events,r.kind==='sale-category').map(category=>category.value));
  const used=related.length>0,linked=related.filter(e=>!isAudit(e)&&e.parentDeposit!==r.id),draft=r.kind==='draft',posted=!!r.journal||r.kind==='deposit';
  const textType=kindName(r.kind).toLowerCase(),canDelete=(directory||editable||draft||r.kind==='match')&&!used;
  const canEdit=directory||(editable&&!used)||(posted&&!r.parentDeposit&&!['invoice','cash-revaluation'].includes(r.kind)&&!linked.length);
  const corrections=events.filter(e=>e.id!==r.id&&e.parentDeposit!==r.id);
  const stop=()=>{setStep('view');setReason('');};
  const change:InlineSave=async(kind,values,file,stay)=>{
    if(stay)return save(kind,values,file,true);
    return save(directory||editable?'record-edit':'correct-entry',{date:today(),target:r.id,expected:changeStamp(r),reason,values});
  };
  const removeLabel=r.kind==='match'?'Remove match':draft?'Delete draft':'Delete';
  const reasonField=<label className="change-reason">Reason for this change<input form={step==='edit'&&!directory?'edit-record-fields':undefined} required maxLength={350} value={reason} onChange={e=>setReason(e.target.value)} placeholder="For example, entered twice by mistake"/></label>;
  const btn=(label:string,act:string,style='secondary')=><button type="button" className={style} disabled={busy} onClick={()=>setStep(act)}>{label}</button>;
  const actionLabel=step==='delete'?removeLabel:step==='archive'?'Archive':step==='restore'?'Restore':r.kind==='invoice'?'Void invoice':'Undo entry';
  return <div className="manage-record"><div className="record-heading"><div><span className="record-kind">{kindName(r.kind)}{r.archived?' · Archived':''}</span><h3>{r.number?r.number+' · ':''}{r.title}</h3></div><button type="button" className="linkbutton" onClick={close} disabled={busy}>Back to list</button></div>
    {r.kind==='account'&&<p className="account-amount">Money in this account <strong>{money(balance(events.filter(e=>e.date<=today()),cashCode(r.id),asCurrency(r)),asCurrency(r))}</strong></p>}
    {step==='view'?<>
      <div className="quick manage-buttons">
        {r.archived?btn('Restore','restore','primary'):<>
          {r.parentDeposit?<button className="primary" onClick={()=>launch('manage-record',r.parentDeposit!)}>Manage whole deposit</button>:<>
            {canEdit&&btn(posted?'Edit entry':'Edit','edit','primary')}
            {draft&&activeDraft(events,r)&&<button className="primary" onClick={()=>launch('custom-invoice',r.id)}>Edit draft</button>}
            {r.kind==='invoice'&&openAmount(events,r)>0n&&<button className="secondary" onClick={()=>launch('credit',r.id)}>Reduce invoice amount</button>}
            {r.kind==='account'&&asCurrency(r)!==workspaceCurrency(events)&&btn('Update book value','revalue')}
            {posted&&!linked.length&&btn(r.kind==='invoice'?'Void invoice':'Undo entry','undo','danger-button')}
          </>}
          {r.kind==='sale'&&refundableSaleAmount(events,r)>0n&&<button className="secondary" onClick={()=>launch('sale-refund',r.id)}>Record sale refund</button>}
          {directory&&used&&btn('Archive','archive')}
          {canDelete&&(!draft||activeDraft(events,r))&&btn(removeLabel,'delete','danger-button')}
          {r.kind==='period-lock'&&<button className="secondary" onClick={()=>launch('period-lock','')}>Change closing date</button>}
        </>}
      </div>
      {directory&&used&&!r.archived&&<p>Other entries use this {textType}. Archive it to keep its history and hide it from new entries.</p>}
      {(posted||editable)&&linked.length>0&&<p>To change this entry, first open and undo or remove its linked entries below.</p>}
      <RecordDetail record={r} events={events} onAction={launch} showManage={false}/>
      {r.kind==='account'&&<details className="numbers"><summary>Download account movements</summary><p>Includes each entry's account amount, recorded book value and rate through today so you can check the balance.</p><FileButtons table={accountActivity(events,r,today())}/></details>}
      {linked.length>0&&<section><h3>Linked entries</h3><Records events={events} rows={linked} withSearch={linked.length>8}/></section>}
    </>:step==='revalue'?<RevalueAccount account={r} events={events} busy={busy} save={save} cancel={stop}/>:step==='edit'?<>
      {directory?<form className="entry-form" onSubmit={e=>{e.preventDefault();void change(r.kind,{title:name,detail,partnerRole,currency,parentCategory});}}>
        <div className="fields"><label>{r.kind==='account'?'Account name':'Name'}<input required maxLength={r.kind==='document'?160:200} value={name} onChange={e=>setName(e.target.value)}/></label>
        {r.kind==='account'&&<label>Currency<select disabled={used} value={currency} onChange={e=>setCurrency(e.target.value as typeof currency)}>{currencies.map(c=><option key={c}>{c}</option>)}</select>{used&&<small>Existing payments use this currency.</small>}</label>}
        {r.kind==='partner'&&<label>Role title (optional)<input maxLength={50} value={partnerRole} onChange={e=>setPartnerRole(e.target.value)}/></label>}
        {r.kind.endsWith('-category')&&<label>Parent category (optional)<select value={parentCategory} onChange={e=>setParentCategory(e.target.value)}><option value="">No parent</option>{categoryOptions(events,r.kind==='sale-category',true).filter(c=>!paymentExpenseCode(c.value)&&c.value!==(r.categoryKey??r.title)&&(c.value===r.parentCategory||activeParents.has(c.value))).map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>}
        <label className="wide">Notes or contact details<textarea maxLength={400} value={detail} onChange={e=>setDetail(e.target.value)}/></label>{reasonField}</div>
        <div className="form-actions"><button className="primary" disabled={busy}>Save changes</button><button type="button" className="secondary" onClick={stop} disabled={busy}>Cancel</button></div></form>
      :<>{posted&&<p>Saving reverses the original amounts and records the corrected entry. You can see both in the activity log.</p>}{reasonField}
        {(['expense','sale','bill','deposit'] as const).find(k=>k===r.kind)?<TransactionEntry kind={r.kind as 'expense'|'sale'|'bill'|'deposit'} events={corrections} busy={busy} formId="edit-record-fields" save={change} initial={editValues(r,events)} submitLabel="Save changes" cancel={stop}/>:
        <EntryForm kind={r.kind} events={corrections} busy={busy} formId="edit-record-fields" onSave={change} initial={editValues(r,events)} submitLabel="Save changes" onCancel={stop}/>}
      </>}
    </>:<form className="entry-form" onSubmit={e=>{e.preventDefault();void save(step==='undo'?'undo-entry':'record-'+step,{target:r.id,date:today(),reason,expected:changeStamp(r)});}}>
      <h3>{actionLabel} “{r.title}”?</h3><p>{step==='delete'?'This removes it from your lists. The activity log keeps a record of the change.':step==='archive'?'You can restore this later. Existing balances and entries stay available.':step==='restore'?'This makes it available for new entries again.':'This cancels its effect on the books. The original entry and its reversal stay in the activity log.'}</p>
      {reasonField}<div className="form-actions"><button type="submit" className={step==='delete'||step==='undo'?'danger-button':'primary'} disabled={busy}>Confirm {actionLabel.toLowerCase()}</button><button type="button" className="secondary" onClick={stop} disabled={busy}>Cancel</button></div></form>}
    {!canManage(r)&&<small>Saved in your history.</small>}
  </div>;
}
