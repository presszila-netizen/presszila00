'use client';
import {useCompanyBooks} from './company-books';
import {minimumLength} from '../domain/password-rule';
import {useState} from 'react';
import type {TeamMember,TeamRole} from '../domain/team';
export const roleNames:Record<TeamRole,string>={owner:'Owner',editor:'Editor',viewer:'Viewer'};
export function RoleBadge({role,label}:{role:TeamRole;label?:string}){return <span className={'role-badge role-'+role}>{label||roleNames[role]}</span>;}
type Action=(action:string,member:TeamMember,fields?:Record<string,string|boolean>)=>Promise<boolean>;
export function TeamRoster({members,busy,observed,change,strict=false}:{strict?:boolean;members:TeamMember[];busy:boolean;observed:number;change:Action}){
  const company=useCompanyBooks();
  const [editing,setEditing]=useState(''),[removing,setRemoving]=useState(''),[role,setRole]=useState('viewer'),[label,setLabel]=useState('');
  const [login,setLogin]=useState(''),[user,setUser]=useState(''),[pass,setPass]=useState('');
  const key=(m:TeamMember)=>m.memberKey??m.email;
  const edit=(m:TeamMember)=>{setEditing(key(m));setLogin('');setPass('');setRemoving('');setRole(m.role);setLabel(m.role_label||'');};
  return <div className="team-roster">{members.map(m=><div key={key(m)} className="partner-entry">
    <div><div className="partner-heading"><b>{m.name}</b> <RoleBadge role={m.role} label={m.role_label}/></div>
      <small>{m.username?'@'+m.username+(m.email?' · ':''):''}{m.email}</small>
      <small>{m.role_label?roleNames[m.role]+' access · ':''}{m.state==='pending'?(Number(m.invite_until)<=observed?'Setup link expired':'Waiting for first sign-in'):m.state}</small></div>
    {m.role!=='owner'&&m.state!=='revoked'&&<div className="partner-actions">{editing===key(m)?<form onSubmit={async e=>{e.preventDefault();if(await change('role',m,{role,label,expectedRole:m.role,expectedLabel:m.role_label||''}))setEditing('');}}>
      <label>Access level<select value={role} onChange={e=>setRole(e.target.value)}><option value="viewer">Viewer · read only</option><option value="editor">Editor · can edit books</option></select></label>
      <label>Role title (optional)<input value={label} maxLength={50} placeholder="e.g. Accountant" onChange={e=>setLabel(e.target.value)}/></label>
      <button className="primary" disabled={busy}>Save role</button> <button type="button" className="secondary" disabled={busy} onClick={()=>setEditing('')}>Cancel</button></form>:
      login===key(m)?<form onSubmit={async e=>{e.preventDefault();if(await change('set-login',m,{username:user,password:pass})){setLogin('');setPass('');}}}>
        <label>Partner username<input required minLength={3} maxLength={40} autoCapitalize="none" spellCheck={false} value={user} onChange={e=>setUser(e.target.value)}/></label>
        <label>New partner password<input required minLength={minimumLength(strict)} autoComplete="new-password" type="password" value={pass} onChange={e=>setPass(e.target.value)}/></label>
        <button className="primary" disabled={busy}>Save partner login</button> <button className="secondary" type="button" disabled={busy} onClick={()=>{setLogin('');setPass('');}}>Cancel</button>
        </form>:
      removing===key(m)?<><button className="danger-button" disabled={busy} onClick={async()=>{if(await change('revoke',m))setRemoving('');}}>Confirm removal</button><button className="secondary" onClick={()=>setRemoving('')}>Cancel</button></>:
      <>{company&&m.state==='active'&&<button className="secondary" disabled={busy} onClick={()=>void change('company-access',m,{enabled:!m.company_access})}>{m.company_access?'Remove company access':'Allow company access'}</button>}<button className="secondary" disabled={busy} onClick={()=>edit(m)}>Change role</button>{m.state==='active'?<button className="subbutton" disabled={busy} onClick={()=>{setLogin(key(m));setUser(m.username||'');setPass('');setEditing('');setRemoving('');}}>Change partner login</button>:<button className="subbutton" disabled={busy} onClick={()=>void change('reset',m)}>New setup link</button>}<button className="linkbutton" disabled={busy} onClick={()=>setRemoving(key(m))}>Remove access</button></>}</div>}
  </div>)}</div>;
}
