'use client';
import {accountsPath} from '../path.mjs';
import {useCallback,useEffect,useRef,useState} from 'react';
import {CompanyBooks} from './company-books';
import {bookUrl} from '../domain/workspace-mode';
import type {TeamRole} from '../domain/team';
import {Workspace} from './workspace';
import {PartnerLogin} from './partner-login';

export type SignedMember={username?:string;name:string;email:string;role:TeamRole;started:number};
function memberResponse(value:unknown):SignedMember{
  if(!value||typeof value!=='object'||!('role' in value)||!['owner','editor','viewer'].includes(String(value.role))||!('name' in value)||typeof value.name!=='string'||!('email' in value)||typeof value.email!=='string'||!('started' in value)||typeof value.started!=='number')throw Error('Invalid session response. Try signing in again.');
  return {name:value.name,email:value.email,username:'username' in value&&typeof value.username==='string'?value.username:undefined,role:value.role as TeamRole,started:value.started};
}
const problem=(v:unknown)=>v&&typeof v==='object'&&'error' in v&&typeof v.error==='string'?v.error:'Could not open the books.';
const sessionPath='/api/team/session';
const post=(path:string,action:string,seconds?:number)=>fetch(path,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,seconds})});
export function TeamGate({company=false,strict=false,brandSrc,ownerSetup=false,ownerRecovery=false,activation=false}:{company?:boolean;strict?:boolean;brandSrc?:string;ownerSetup?:boolean;ownerRecovery?:boolean;activation?:boolean}){
  const endpoint=bookUrl(sessionPath,company),home=accountsPath(company?'/admin':'/');
  const unreported=useRef<()=>number>(()=>0);
  const [entryFinished,setEntryFinished]=useState(false);
  const [member,setMember]=useState<SignedMember|null>(null),[pending,setPending]=useState(true),[message,setMessage]=useState('');
  const closed=useCallback(()=>{setMember(null);setMessage('Your session has ended. Open the books again to continue.');},[]);
  useEffect(()=>{
    let live=true;
    if(ownerSetup||activation){queueMicrotask(()=>{if(live)setPending(false);});return ()=>{live=false;};}
    void fetch(endpoint,{cache:'no-store'}).then(async r=>{const d=await r.json();if(live){if(r.ok)setMember(memberResponse(d));else if(r.status!==401)setMessage(problem(d));}}).catch(()=>{if(live)setMessage('Could not check your session. Try again.');}).finally(()=>{if(live)setPending(false);});
    return ()=>{live=false;};
  },[ownerSetup,activation,endpoint]);
  useEffect(()=>{
    if(!member)return;
    let live=true,inFlight=false,previous=Date.now(),lastInput=previous,lastCheck=0,focused=!document.hidden&&document.hasFocus();
    const input=()=>{lastInput=Date.now();};
    const consume=()=>{
      const now=Date.now(),since=previous;previous=now;
      return focused&&now-since<=30000?Math.max(0,Math.min(30,Math.floor((Math.min(now,lastInput+60000)-since)/1000))):0;
    };
    unreported.current=consume;
    const check=async()=>{
      if(inFlight||document.hidden)return;
      const now=Date.now(),seconds=consume();
      const active=focused&&document.hasFocus()&&now-lastInput<60000;
      if(!active&&!seconds&&now-lastCheck<60000)return;
      inFlight=true;lastCheck=now;
      try{
        const r=active||seconds?await post(endpoint,'activity',seconds):await fetch(endpoint,{cache:'no-store'});
        if(live&&(r.status===401||r.status===403||r.redirected))closed();
      }catch{/* Server inactivity limits still apply while the device is offline. */}finally{inFlight=false;}
    };
    const hide=()=>{const seconds=consume();focused=false;if(seconds)void post(endpoint,'activity',seconds).catch(()=>{});};
    const foreground=()=>{if(document.hidden||!document.hasFocus()){hide();return;}focused=true;previous=Date.now();input();lastCheck=0;void check();};
    const signals=['pointerdown','keydown','scroll','touchstart','wheel'];
    for(const event of signals)window.addEventListener(event,input,{passive:true,capture:true});
    document.addEventListener('visibilitychange',foreground);window.addEventListener('focus',foreground);window.addEventListener('blur',hide);
    const timer=window.setInterval(()=>void check(),20000);
    return ()=>{live=false;unreported.current=()=>0;clearInterval(timer);for(const event of signals)window.removeEventListener(event,input,true);
      document.removeEventListener('visibilitychange',foreground);window.removeEventListener('focus',foreground);window.removeEventListener('blur',hide);};
  },[member,closed,endpoint]);
  const open=async(body:Record<string,string>)=>{if(pending)return false;setPending(true);setMessage('');try{
    const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body)}),data=await r.json();
    if(!r.ok)throw Error(problem(data));setMember(memberResponse(data));
    setEntryFinished(true);if(ownerSetup||activation)window.history.replaceState(null,'',home);return true;
  }catch(e){setMessage(e instanceof Error?e.message:'Could not sign in.');return false;}finally{setPending(false);}};
  const logout=async()=>{setPending(true);try{
    const r=await post(endpoint,'logout',unreported.current());if(!r.ok&&r.status!==401)throw Error('Could not sign out. Please try again.');
    window.location.replace(home);
  }catch(e){setMessage(e instanceof Error?e.message:'Could not sign out.');}finally{setPending(false);}};
  if(member)return <CompanyBooks.Provider value={company}>{message&&<p className="alert" role="alert">{message}</p>}<Workspace openingLogo={brandSrc} member={member} loginUpdated={value=>setMember(memberResponse(value))} signOut={logout} onSessionLost={closed}/></CompanyBooks.Provider>;

  return <PartnerLogin company={company} strict={strict} activation={activation&&!entryFinished} brandSrc={brandSrc} ownerSetup={ownerSetup&&!entryFinished} ownerRecovery={ownerRecovery} pending={pending} message={message} submit={open}/>;
}
