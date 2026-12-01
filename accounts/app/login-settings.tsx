'use client';
import {accountsPath} from '../path.mjs';
import {useCallback,useEffect,useState} from 'react';
import {creationHint,protectedMinimum,type PasswordRule} from '../domain/password-rule';
import {MyLogin} from './my-login';
import {TeamSettings} from './team-settings';

const endpoint=accountsPath('/api/team/password-rules');
async function ruleRequest(change?:{enabled:boolean;revision:number}):Promise<PasswordRule>{
  const response=await fetch(endpoint,{cache:'no-store',...(change?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)}:{})});
  const data=await response.json();
  if(!response.ok)throw Error(data&&typeof data==='object'&&'error' in data&&typeof data.error==='string'?data.error:'Could not load password rules.');
  if(!data||typeof data!=='object'||!('enabled' in data)||typeof data.enabled!=='boolean'||!('revision' in data)||typeof data.revision!=='number')throw Error('Could not read the saved password rules.');
  return {enabled:data.enabled,revision:data.revision};
}
export function LoginSettings({owner,username,updated}:{owner:boolean;username?:string;updated?:(v:unknown)=>void}){
  const [rule,setRule]=useState<PasswordRule|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const accept=useCallback((r:PasswordRule)=>setRule(prev=>prev&&prev.revision>r.revision?prev:r),[]);
  const load=useCallback(async()=>{try{accept(await ruleRequest());}catch(e){setError(e instanceof Error?e.message:'Could not read password rules.');}},[accept]);
  useEffect(()=>{
    let mounted=true;
    queueMicrotask(()=>{if(mounted)void load();});
    window.addEventListener('focus',load);
    return ()=>{mounted=false;window.removeEventListener('focus',load);};
  },[load]);
  const change=async()=>{if(!rule||saving)return;setSaving(true);setError('');
    try{accept(await ruleRequest({enabled:!rule.enabled,revision:rule.revision}));}
    catch(e){setError(e instanceof Error?e.message:'Could not save password rules.');await load();}
    finally{setSaving(false);}
  };
  return <>{(owner||error)&&<section className="panel password-rules"><h2>Password rules</h2>
    {owner&&<><div className="rule-choice"><span>Require at least {protectedMinimum} characters</span>
      <button type="button" className="rule-switch" role="switch" aria-label="Require at least 15 characters" aria-checked={rule?.enabled??false}
        disabled={saving||!rule} onClick={change}><i aria-hidden="true"/>{rule?(rule.enabled?'On':'Off'):'Loading…'}</button></div>
      <p>{rule?creationHint(rule.enabled)+' ':''}Applies when someone sets a new password. Symbols, numbers and capital letters are optional.</p></>}
    {error&&<p className="alert" role="alert">{error} <button className="linkbutton" onClick={()=>{setError('');void load();}}>Reload rules</button></p>}
  </section>}
    {rule&&<><MyLogin strict={rule.enabled} username={username} updated={updated}/>
      {owner&&<TeamSettings key={username} strict={rule.enabled}/>}</>}
    {!owner&&!rule&&!error&&<p role="status">Loading login settings…</p>}
  </>;
}
