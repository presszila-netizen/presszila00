'use client';
import {accountsPath} from '../path.mjs';
import {minimumLength,creationHint} from '../domain/password-rule';
import {useEffect,useState,type FormEvent} from 'react';
import {Brand} from './workspace';
export function PartnerLogin({company=false,strict=false,brandSrc,ownerSetup=false,ownerRecovery=false,activation=false,pending,message,submit}:{company?:boolean;strict?:boolean;brandSrc?:string;ownerSetup?:boolean;ownerRecovery?:boolean;activation?:boolean;pending:boolean;message:string;submit:(body:Record<string,string>)=>Promise<boolean>}){
  const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[token,setToken]=useState('');
  const [ownerKey,setOwnerKey]=useState('');
  const [local,setLocal]=useState(''),[reveal,setReveal]=useState(false);
  useEffect(()=>{const v=new URLSearchParams(window.location.hash.slice(1)).get('invite');
    if(v){queueMicrotask(()=>setToken(v));window.history.replaceState(null,'',window.location.pathname+window.location.search);}
  },[]);
  const setup=Boolean(ownerSetup||activation);
  const go=async(e:FormEvent)=>{e.preventDefault();setLocal('');if(activation&&!token){setLocal('Reopen the full setup link from the owner.');return;}
    if(setup&&password!==repeat){setLocal('The two passwords must match.');return;}
    await submit({action:ownerSetup?(ownerRecovery?'owner-recover':'owner-setup'):token?'activate':'login',username,password,...(ownerSetup?{ownerKey}:{}),...(token?{token}:{})});
  };
  return <main className="onboarding login-screen"><Brand src={brandSrc}/><section className="panel team-login">
    <h1>{ownerSetup?(ownerRecovery?'Recover owner login':'Create your owner login'):activation?'Set up your partner login':company?'Company admin sign-in':'Sign in to PRESSZILA'}</h1>
    <p>{setup?'Choose a username and a password you will use to open the books.':company?'Sign in with your PRESSZILA staff username and password.':'Use the login details your owner gave you.'}</p>
    <form onSubmit={go} className="entry-form">{ownerSetup&&<label>Owner setup key<input type="password" required autoComplete="off" value={ownerKey} onChange={e=>setOwnerKey(e.target.value)}/></label>}<label>{setup?'Username':'Username or email'}<input name="username" autoCapitalize="none" spellCheck={false} autoComplete="username" required maxLength={setup?40:254} minLength={setup?3:1} value={username} onChange={e=>setUsername(e.target.value)}/></label>
      <label>Password<input name="password" type={reveal?'text':'password'} autoComplete={setup?'new-password':'current-password'} required minLength={minimumLength(setup&&strict)} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      {setup&&<><small>{creationHint(strict)}</small><label>Confirm password<input type={reveal?'text':'password'} autoComplete="new-password" required minLength={minimumLength(strict)} value={repeat} onChange={e=>setRepeat(e.target.value)}/></label></>}
      <button type="button" className="linkbutton password-toggle" aria-pressed={reveal} onClick={()=>setReveal(!reveal)}>{reveal?'Hide password':'Show password'}</button>
      {(message||local)&&<p className="alert" role="alert">{local||message}</p>}
      <button className="primary" disabled={pending}>{pending?'Please wait…':setup?'Save login and open books':'Sign in'}</button>
    </form>
    {!setup&&<div><a href={accountsPath(company?"/owner-setup?workspace=company":"/owner-setup")}>First owner login or recovery</a><p>Partners can get their username and password from the owner.</p></div>}
    {!company&&!setup&&<p><a href={accountsPath("/admin")}>Open company admin</a></p>}
    <small>The owner can see your sign-in time, last activity and estimated time using the books.</small>
  </section></main>;
}
