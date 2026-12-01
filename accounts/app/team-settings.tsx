'use client';
import {accountsPath} from '../path.mjs';
import {useCompanyBooks} from './company-books';
import {bookUrl} from '../domain/workspace-mode';
import {minimumLength,creationHint} from '../domain/password-rule';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import type {TeamMember,HistoryRow} from '../domain/team';

import {TeamRoster} from './team-roster';

const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const stamp=(value:number)=>clock.format(new Date(value*1000));
function duration(seconds:number){const h=Math.floor(seconds/3600),m=Math.floor((seconds%3600)/60);return h?h+' hr '+m+' min':m?m+' min '+seconds%60+' sec':seconds+' sec';}
async function request<T>(path:string,body?:Record<string,unknown>):Promise<T>{
  const r=await fetch(accountsPath('/api/team/')+path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const d=await r.json();if(!r.ok)throw Error(d&&typeof d==='object'&&'error' in d&&typeof d.error==='string'?d.error:'Could not load team access.');return d as T;
}
export function TeamSettings({strict=false}:{strict?:boolean}={}){
  const company=useCompanyBooks();
  const [members,setMembers]=useState<TeamMember[]>([]),[sessions,setSessions]=useState<HistoryRow[]>([]),[next,setNext]=useState(''),[who,setWho]=useState('');
  const [observed,setObserved]=useState(0);
  const [email,setEmail]=useState(''),[name,setName]=useState(''),[role,setRole]=useState('viewer'),[user,setUser]=useState(''),[password,setPassword]=useState(''),[show,setShow]=useState(false),[error,setError]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[label,setLabel]=useState(''),[link,setLink]=useState(''),[refresh,setRefresh]=useState(0);
  const dataPath=useCallback((after='')=>'history?'+new URLSearchParams({email:who,after}),[who]);
  useEffect(()=>{let live=true;
    void Promise.all([request<{members:TeamMember[]}>('members'),request<{sessions:HistoryRow[];next:string}>(dataPath())]).then(([m,h])=>{if(live){setMembers(m.members);setSessions(h.sessions);setNext(h.next);setObserved(Math.floor(Date.now()/1000));setLoaded(true);}})
      .catch(e=>{if(live)setError(e.message);});return ()=>{live=false;};
  },[dataPath,refresh]);
  const refreshHistory=()=>{setLoaded(false);setNext('');setError('');setRefresh(v=>v+1);};
  const change=async(action:string,address:string,fields:Record<string,string|boolean>={})=>{
    if(busy)return false;setBusy(true);setError('');setNote('');setLink('');
    try{const d=await request<{members:TeamMember[];setup?:{token:string;expires:number}}>(bookUrl('members',company),{action,memberKey:address,...fields});setMembers(d.members);
      if(d.setup){setLink(window.location.origin+bookUrl('/activate',company)+'#invite='+d.setup.token);setNote('Share this private setup link directly with '+address+'. It can be used once, until '+stamp(d.setup.expires)+' (Karachi).');}
      else if(action==='create')setNote('User created. Give them the app link, username and the password you set. They can sign in now.');
      else if(action==='set-login')setNote('New login saved. Give the updated details to the partner.');
      else if(action==='company-access')setNote(fields.enabled?'Company access granted.':'Company access removed.');
      else setNote(action==='role'?'Partner role saved.':'Access removed and open sessions closed.');
      if(action==='create'){setEmail('');setName('');setLabel('');setUser('');setPassword('');setShow(false);setRole('viewer');}
      refreshHistory();return true;
    }catch(e){setError(e instanceof Error?e.message:'Could not save access.');return false;}finally{setBusy(false);}
  };
  const submit=(e:FormEvent)=>{e.preventDefault();void change('create','',{role,name,label,email,username:user,password});};
  return <div className="team-settings" id="partner-logins"><section className="panel"><h2>Users and roles</h2>
    <p>Create a login for each person. {company?'Users you create here can open the company admin page. Give each person this link and their own login.':'Give them the username and password you choose here.'}</p>
    <form className="entry-form" onSubmit={submit}><div className="fields"><label>Partner name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Username<input value={user} onChange={e=>setUser(e.target.value)} required minLength={3} maxLength={40} autoCapitalize="none" spellCheck={false} autoComplete="off"/></label>
      <label>Password for this user<input type={show?'text':'password'} required autoComplete="new-password" minLength={minimumLength(strict)} value={password} onChange={e=>setPassword(e.target.value)}/><small>{creationHint(strict)} Keep a copy to give to this person.</small></label>
      <button type="button" className="linkbutton password-toggle" onClick={()=>setShow(!show)}>{show?'Hide password':'Show password'}</button>
      <label>Partner email (optional)<input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Access level<select value={role} onChange={e=>setRole(e.target.value)}><option value="viewer">Viewer · read only</option><option value="editor">Editor · can edit books</option></select></label>
      <label>Role title (optional)<input maxLength={50} value={label} placeholder="e.g. Agency partner" onChange={e=>setLabel(e.target.value)}/></label></div>
      <button className="primary" disabled={busy}>Create user</button></form>
    {note&&<p className="notice" role="status">{note}</p>}{error&&<p className="alert" role="alert">{error}</p>}
    {link&&<div className="setup-link"><label>Private setup link<input readOnly value={link} onFocus={e=>e.target.select()}/></label>
      <button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(link);setNote('Link copied. Share it privately with the partner.');}catch{setNote('Tap and hold the link to copy it.');}}}>Copy link</button>
      <button className="linkbutton" onClick={()=>setLink('')}>Hide link</button></div>}
    <TeamRoster strict={strict} members={members} busy={busy} observed={observed} change={(action,m,fields)=>change(action,m.memberKey??m.email,fields)}/>
  </section><section className="panel"><div className="panel-head"><div><h2>Login history</h2><p>Workspace visits in Karachi time. Active time is estimated while the app is visible and recently used.</p></div>
    <button className="secondary" disabled={busy} onClick={refreshHistory}>Refresh history</button></div>
    <label className="search-label">Show visits for<select value={who} disabled={busy} onChange={e=>{setWho(e.target.value);setLoaded(false);setNext('');setError('');}}><option value="">Everyone</option>{members.map(m=><option key={m.memberKey??m.email} value={m.memberKey??m.email}>{m.name} · {m.username||m.email}</option>)}</select></label>
    {!loaded?<p role="status">{error?'History unavailable.':'Loading visits…'}</p>:!sessions.length?<p>No recorded visits for this selection.</p>:<div className="team-visits">{sessions.map((v,i)=><article key={v.email+v.started+i}><header><div><b>{v.name}</b><small>{v.email}</small></div><strong>{v.status}</strong></header><dl>
      <div><dt>Signed in</dt><dd>{stamp(v.started)}</dd></div><div><dt>Last activity</dt><dd>{stamp(v.lastSeen)}</dd></div><div><dt>Session ended</dt><dd>{v.ended?stamp(v.ended):'Still open'}</dd></div><div><dt>Time signed in</dt><dd>{duration(v.signedSeconds)}</dd></div><div><dt>Estimated active time</dt><dd>{duration(v.activeSeconds)}</dd></div></dl></article>)}</div>}
    {next&&<button className="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{const h=await request<{sessions:HistoryRow[];next:string}>(dataPath(next));setSessions(rows=>[...rows,...h.sessions]);setNext(h.next);}catch(e){setError(e instanceof Error?e.message:'Could not load visits.');}finally{setBusy(false);}}}>Show older visits</button>}
    <p>Sessions close after 30 minutes without activity or 12 hours from sign-in. Visitors who close a tab can appear as away until the session times out.</p>
  </section></div>;
}
