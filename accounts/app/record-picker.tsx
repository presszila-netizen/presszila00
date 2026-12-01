'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {currencies,type Fields} from '../domain/books';

export type PickOption={value:string;label:string};
export type InlineSave=(kind:string,fields:Fields,file?:File,stay?:boolean)=>Promise<string|undefined>;
type Props={label:string;choices:PickOption[];value:string;onChange:(value:string)=>void;entity?:string;required?:boolean;busy:boolean;save:InlineSave;date:string;base:string};
export function RecordPicker({label,choices,value,onChange,entity,required,busy,save,date,base}:Props){
  const id=useId(),input=useRef<HTMLInputElement>(null);
  const [open,setOpen]=useState(false),[query,setQuery]=useState<string|null>(null),[index,setIndex]=useState(-1),[currency,setCurrency]=useState(base),[problem,setProblem]=useState('');
  const selected=choices.find(o=>o.value===value),typed=(query??'').trim();
  const found=choices.filter(o=>o.label.toLowerCase().includes(typed.toLowerCase())).slice(0,35);
  const exact=choices.some(o=>o.label.toLowerCase()===typed.toLowerCase()||(entity==='account'&&o.label.toLowerCase()===(typed+' · '+currency).toLowerCase()));
  const create=!!entity&&!!typed&&!exact;
  const entityLabel=entity?.endsWith('category')?'category':entity;
  useEffect(()=>{input.current?.setCustomValidity(query!==null&&query.trim()?'Choose a result or add the new record.':required&&!value?'Choose '+label.toLowerCase()+'.':'');},[query,required,value,label]);
  function choose(v:string){setProblem('');onChange(v);setQuery(null);setOpen(false);setIndex(-1);}
  async function add(){
    if(!entity||!create||busy)return;
    const key=await save(entity,{date,title:typed,...(entity==='account'?{currency}:{})},undefined,true);
    if(key)choose(entity.endsWith('category')?typed:key);
    else setProblem('Could not add this '+entityLabel+'. Review the message above and try again.');
  }
  return <div className="record-picker" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)){setOpen(false);setIndex(-1);}}}>
    <label htmlFor={id}>{label}{!required?' (optional)':''}</label>
    <div className="picker-input"><input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open?id+'-options':undefined} aria-activedescendant={open&&index>=0?id+'-o'+index:undefined}
      autoComplete="off" disabled={busy} required={required} maxLength={200} placeholder="Search or choose…" value={query??selected?.label??''}
      onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setProblem('');if(!e.target.value)onChange('');setOpen(true);setIndex(-1);}}
      onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setQuery(null);setOpen(false);setIndex(-1);return;}
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);setIndex(n=>Math.max(-1,Math.min(found.length-1,n+(e.key==='ArrowDown'?1:-1))));}
        if(e.key==='Enter'&&open){e.preventDefault();if(index>=0&&found[index])choose(found[index].value);else if(found.length===1&&!create)choose(found[0].value);else if(create&&!found.length)void add();}
      }}/>
      {(value||query)&&<button type="button" className="picker-clear" disabled={busy} aria-label={'Clear '+label} onClick={()=>{choose('');input.current?.focus();}}>×</button>}</div>
    {open&&<div className="picker-pop"><div role="listbox" id={id+'-options'} aria-label={label}>
      {found.map((o,i)=><button type="button" role="option" aria-selected={o.value===value} id={id+'-o'+i} key={o.value} className={index===i?'active':''} onClick={()=>choose(o.value)}>{o.label}</button>)}</div>
      {!found.length&&<small>{typed?'No matching records.':'No records yet.'}</small>}
      {create&&<div className="create-choice">{entity==='account'&&<label>New account currency<select value={currency} onChange={e=>setCurrency(e.target.value)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>}
        <button type="button" disabled={busy} onClick={()=>void add()}>+ Add “{typed}” as {entityLabel}</button></div>}
      {!typed&&entity&&<small>Type a new name to add a {entityLabel} here.</small>}
    </div>}
    {problem&&<small role="alert">{problem}</small>}
  </div>;
}
