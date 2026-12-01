import {saveInvitation} from './invite-store';
import type {SqlDatabase} from '../server/database';
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {BookError} from './books';
import {protectedMinimum,creationHint} from './password-rule';
import {acceptsNewPassword,readPasswordRule} from './password-rule-store';
import {hash} from './store';
import {INVITE_SECONDS,MAX_SESSION,TeamAccess,memberKey,normalEmail,type TeamIdentity} from './team';

type Db=Pick<SqlDatabase,'prepare'|'batch'>;
type Credential={identity:string;email:string;name:string;username:string;password_hash:string;credential_version:string};
const now=()=>Math.floor(Date.now()/1000);
const opaque=()=>randomBytes(32).toString('hex');
const invalid=()=>new BookError('Check your username and password.',401);
const expired=()=>new BookError('This setup link has expired or was already used. Ask the owner for a new link.',410);
const username=(v:unknown)=>typeof v==='string'?v.trim().toLowerCase():'';
const validName=(v:string)=>/^[a-z0-9][a-z0-9._-]{2,39}$/.test(v);
const dummy='s1$'+'0'.repeat(32)+'$'+'0'.repeat(64);
const derive=(password:string,salt:string)=>new Promise<Buffer>((resolve,reject)=>
  scrypt(password,Buffer.from(salt,'hex'),32,{N:32768,r:8,p:3,maxmem:48*1024*1024},(err,key)=>err?reject(err):resolve(key)));
// Bound hashing input and request memory independently of the owner’s minimum-length preference.
const maxPasswordBytes=4096;
async function verifier(password:unknown){
  if(typeof password!=='string'||password.length===0)throw new BookError('Enter a password.');
  if(Buffer.byteLength(password,'utf8')>maxPasswordBytes)throw new BookError('This password exceeds the 4 KiB input limit.');
  const salt=randomBytes(16).toString('hex');
  return {hash:'s1$'+salt+'$'+(await derive(password,salt)).toString('hex'),meetsMinimum:Array.from(password).length>=protectedMinimum};
}
function checkedUsername(input:unknown){
  const name=username(input);
  if(!validName(name))throw new BookError('Use 3–40 letters, numbers, dots, dashes or underscores for the username.');
  return name;
}
async function matchesPassword(password:unknown,stored:string){
  if(typeof password!=='string'||password.length===0||Buffer.byteLength(password,'utf8')>maxPasswordBytes)return false;
  const [,salt,expected]=stored.split('$');
  return timingSafeEqual(await derive(password,salt),Buffer.from(expected,'hex'));
}
export function teamRoleLabel(v:unknown){const label=typeof v==='string'?v.trim():'';if(label.length>50||/[\u0000-\u001f]/.test(label))throw new BookError('Keep the role title within 50 characters.');return label;}
export class PasswordAccess {
  private db:Db;private tenant:string;private team:TeamAccess;
  constructor(db:Db,tenant:string,team:TeamAccess){this.db=db;this.tenant=tenant;this.team=team;}
  async throttle(address:string,account:string,time=now()){
    const window=900,bucket=Math.floor(time/window);
    const limits:[string,number][]=[['ip/'+address,address==='shared'?100:35],['user/'+account,12]];
    for(const [scope,limit] of limits){
      const key=await hash(this.tenant+'/'+scope+'/'+bucket);
      const r=await this.db.prepare('INSERT INTO login_limits(bucket,count,expires) VALUES (?,1,?) ON DUPLICATE KEY UPDATE count=IF(count<?,count+1,count)')
        .bind(key,(bucket+1)*window,limit).run();
      if(!r.meta.changes)throw new BookError('Too many attempts. Try again in 15 minutes.',429);
    }
    await this.db.prepare('DELETE FROM login_limits WHERE expires<=? LIMIT 16').bind(time).run();
  }
  async login(user:unknown,password:unknown,address:string,time=now()){
    const name=username(user);await this.throttle(address,name.slice(0,254),time);
    const emailLogin=name.includes('@')&&name.length<=254;
    if(!validName(name)&&!emailLogin)throw invalid();
    const column=emailLogin?'email':'username';
    const member=await this.db.prepare(`SELECT identity,email,name,username,password_hash,credential_version FROM team_members WHERE tenant=? AND ${column}=? AND state='active' AND password_hash IS NOT NULL`).bind(this.tenant,name).first<Credential>();
    if(!await matchesPassword(password,member?.password_hash||dummy)||!member)throw invalid();
    return this.issueSession(member.identity,member.credential_version,time);
  }
  private async issueSession(identity:string,version:string,time:number){
    const token=opaque();
    const r=await this.db.prepare(`INSERT INTO team_visits(visit_key,tenant,identity,email,name,started,last_seen,expires,active_seconds,auth_version)
      SELECT ?,tenant,identity,email,name,?,?,?,0,credential_version FROM team_members
      WHERE tenant=? AND identity=? AND state='active' AND credential_version=?`).bind(await hash(token),time,time,time+MAX_SESSION,this.tenant,identity,version).run();
    if(!r.meta.changes)throw invalid();
    return {token,session:await this.team.current(identity,token,time)};
  }
  async createUser(input:{companyAccess?:unknown;username?:unknown;password?:unknown;name?:unknown;email?:unknown;role?:unknown;label?:unknown},time=now()){
    const username=checkedUsername(input.username),name=typeof input.name==='string'?input.name.trim():'';
    const key=input.email===''||input.email===undefined?'local:'+crypto.randomUUID():normalEmail(input.email);
    if(!name||name.length>100||!['viewer','editor'].includes(String(input.role)))throw new BookError('Enter a name and choose Viewer or Editor.');
    const label=teamRoleLabel(input.label),credential=await verifier(input.password);
    const result=await this.db.prepare(`INSERT INTO team_members
      (tenant,email,identity,name,role,role_label,state,invited_at,updated_at,username,password_hash,credential_version,company_access)
      SELECT ?,?,?,?,?,?,'active',?,?,?,?,?,? WHERE ${acceptsNewPassword}`)
      .bind(this.tenant,key,'partner/'+crypto.randomUUID(),name,String(input.role),label,time,time,username,credential.hash,crypto.randomUUID(),Number(input.companyAccess===true),Number(credential.meetsMinimum),this.tenant).runIfUnique();
    if(!result.meta.changes){
      await this.checkMinimum(credential.meetsMinimum);
      throw new BookError('That username or email already belongs to a user. Choose another or manage the existing account.',409);
    }
  }
  async changeMyLogin(identity:string,currentPassword:unknown,user:unknown,newPassword:unknown,address:string,time=now()){
    await this.throttle(address,'change/'+identity,time);
    const member=await this.db.prepare("SELECT email,credential_version,password_hash FROM team_members WHERE tenant=? AND identity=? AND state='active'").bind(this.tenant,identity).first<Credential>();
    if(!member?.password_hash||!await matchesPassword(currentPassword,member.password_hash))throw new BookError('The current password is incorrect.',403);
    const version=await this.savePassword(identity,member.email,user,newPassword,member.credential_version,false,time,newPassword===''?member.password_hash:undefined);
    return this.issueSession(identity,version,time);
  }
  async changePartnerLogin(key:unknown,user:unknown,password:unknown,time=now()){
    const member=await this.db.prepare("SELECT identity,email,credential_version FROM team_members WHERE tenant=? AND email=? AND owner_slot IS NULL AND state='active'")
      .bind(this.tenant,memberKey(key)).first<Credential>();
    if(!member?.identity)throw new BookError('Choose an active partner.',404);
    await this.savePassword(member.identity,member.email,user,password,member.credential_version,false,time);
  }
  async invite(emailInput:unknown,nameInput:unknown,role:unknown,label:unknown,time=now()){
    const email=normalEmail(emailInput),name=typeof nameInput==='string'?nameInput.trim():'';
    if(!name||name.length>100||!['viewer','editor'].includes(String(role)))throw new BookError('Enter the partner name and choose their access.');
    const token=opaque(),expires=time+INVITE_SECONDS;
    const r=await saveInvitation(this.db,this.tenant,email,name,String(role),teamRoleLabel(label),time,expires,await hash(token));
    if(!r.meta.changes)throw new BookError('This partner already has access. Use Change role or New setup link.',409);
    return {token,expires};
  }
  async resetLink(emailInput:unknown,time=now()){
    const token=opaque(),expires=time+3600;
    const r=await this.db.prepare("UPDATE team_members SET invite_digest=?,invite_until=?,updated_at=? WHERE tenant=? AND email=? AND owner_slot IS NULL AND state IN ('active','pending')")
      .bind(await hash(token),expires,time,this.tenant,memberKey(emailInput)).run();
    if(!r.meta.changes)throw new BookError('Choose an active or invited partner.',404);
    return {token,expires};
  }
  async enroll(user:unknown,password:unknown,token:unknown,address:string,time=now()){
    if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw expired();
    const digest=await hash(token);await this.throttle(address,'link/'+digest,time);
    const member=await this.db.prepare("SELECT email,identity FROM team_members WHERE tenant=? AND invite_digest=? AND invite_until>? AND state IN ('active','pending') AND owner_slot IS NULL").bind(this.tenant,digest,time).first<{email:string;identity:string|null}>();
    if(!member)throw expired();
    const id=member.identity||'partner/'+crypto.randomUUID();
    const version=await this.savePassword(id,member.email,user,password,digest,true,time);
    return this.issueSession(id,version,time);
  }
  private async verifiedOwner(person:TeamIdentity,ownerEmail:string,time:number){
    if(!ownerEmail||normalEmail(person.email)!==normalEmail(ownerEmail))throw new BookError('Only the verified site owner can set up the owner login.',403);
    await this.team.bindOwner(person,time);
    const member=await this.db.prepare("SELECT identity,credential_version FROM team_members WHERE tenant=? AND owner_slot=1 AND email=? AND state='active'")
      .bind(this.tenant,normalEmail(person.email)).first<{identity:string;credential_version:string|null}>();
    if(member?.identity!==person.id)throw new BookError('Verify the original site owner account.',403);
    return member;
  }
  async starterOwner(person:TeamIdentity,ownerEmail:string,time=now()){
    const member=await this.verifiedOwner(person,ownerEmail,time);
    if(member.credential_version)throw new BookError('Your owner login already exists. Sign in or use owner recovery.',409);
    const username='owner-'+randomBytes(4).toString('hex'),password=randomBytes(18).toString('base64url');
    await this.savePassword(person.id,normalEmail(person.email),username,password,null,false,time);
    return {username,password};
  }
  async enrollOwner(person:TeamIdentity,ownerEmail:string,user:unknown,password:unknown,recovery:boolean,time=now()){
    const member=await this.verifiedOwner(person,ownerEmail,time);
    if(member.credential_version&&!recovery)throw new BookError('The owner login already exists. Sign in or choose owner recovery.',409);
    const version=await this.savePassword(person.id,normalEmail(person.email),user,password,member.credential_version,false,time);
    return this.issueSession(person.id,version,time);
  }
  private async checkMinimum(meetsMinimum:boolean){
    if(!meetsMinimum&&(await readPasswordRule(this.db,this.tenant)).enabled)throw new BookError(creationHint(true));
  }
  private async savePassword(id:string,email:string,user:unknown,password:unknown,expected:string|null,byInvite:boolean,time:number,existingHash?:string){
    const name=checkedUsername(user),version=crypto.randomUUID();
    // A username-only edit keeps the verified password exactly as it was.
    const credential=existingHash?{hash:existingHash,meetsMinimum:true}:await verifier(password);
    const guard=byInvite?"owner_slot IS NULL AND invite_digest=? AND invite_until>?":"state='active' AND identity=? AND credential_version <=> ?";
    const checks=byInvite?[expected,time]:[id,expected];
    const set=this.db.prepare(`UPDATE team_members SET username=?,password_hash=?,credential_version=?,identity=?,state='active',invite_digest=NULL,invite_until=NULL,updated_at=?
      WHERE tenant=? AND email=? AND state!='revoked' AND ${guard} AND ${acceptsNewPassword}`).bind(name,credential.hash,version,id,time,this.tenant,email,...checks,Number(credential.meetsMinimum),this.tenant);
    const close=this.db.prepare(`UPDATE team_visits SET ended=?,end_reason='reset' WHERE tenant=? AND identity=? AND ended IS NULL AND EXISTS
      (SELECT 1 FROM team_members WHERE tenant=? AND identity=? AND credential_version=?)`).bind(time,this.tenant,id,this.tenant,id,version);
    const result=await this.db.batch([set,close],true);
    if(!result[0].meta.changes){
      await this.checkMinimum(credential.meetsMinimum);
      throw new BookError('The username is taken or this login changed. Refresh and try again.',409);
    }
    return version;
  }
}
