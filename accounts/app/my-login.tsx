'use client';
import {accountsPath} from '../path.mjs';
import {minimumLength,creationHint} from '../domain/password-rule';
import {useState,type FormEvent} from 'react';

export function MyLogin({username='',updated,strict=false}:{strict?:boolean;username?:string;updated?:(value:unknown)=>void}){
  const [editing,setEditing]=useState(false),[user,setUser]=useState(username),[current,setCurrent]=useState(''),[password,setPassword]=useState(''),[repeat,setRepeat]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const close=()=>{setCurrent('');setPassword('');setRepeat('');setError('');setEditing(false);};
  const save=async(e:FormEvent)=>{e.preventDefault();if(busy)return;setError('');setMessage('');
    if(password!==repeat){setError('The new passwords must match.');return;}
    setBusy(true);
    try{const r=await fetch(accountsPath('/api/team/session'),{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'change-login',username:user,currentPassword:current,password})});
      const result=await r.json();if(!r.ok)throw Error(result&&typeof result==='object'&&'error' in result&&typeof result.error==='string'?result.error:'Could not update your login.');
      if(!result||typeof result!=='object'||!('username' in result)||typeof result.username!=='string')throw Error('Sign in again to check your updated login.');
      updated?.(result);setUser(result.username);close();setMessage('Your login is saved. Use it the next time you sign in.');
    }catch(e){setError(e instanceof Error?e.message:'Could not save your login.');}finally{setBusy(false);}
  };
  return <section className="panel my-login"><h2>My login</h2>
    {!editing?<><p>Username <strong>{username||user}</strong></p><button className="secondary" onClick={()=>{setUser(username||user);setMessage('');setEditing(true);}}>Change my login</button></>:
    <form className="entry-form" onSubmit={save}><div className="fields">
      <label>Username<input required value={user} onChange={e=>setUser(e.target.value)} minLength={3} maxLength={40} autoComplete="username" autoCapitalize="none" spellCheck={false}/></label>
      <label>Current password<input required type="password" autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)}/></label>
      <label>New password<input type="password" autoComplete="new-password" minLength={minimumLength(strict)} value={password} onChange={e=>setPassword(e.target.value)}/><small>{creationHint(strict)} Leave blank to change just the username.</small></label>
      <label>Confirm new password<input type="password" autoComplete="new-password" required={!!password} value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
    </div><button className="primary" disabled={busy}>Save my login</button> <button type="button" className="secondary" disabled={busy} onClick={close}>Cancel</button></form>}
    {error&&<p className="alert" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}</section>;
}
