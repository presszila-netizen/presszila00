import {saveInvitation} from './invite-store';
import type {SqlDatabase} from '../server/database';
import {BookError} from './books';
import {hash} from './store';

export type TeamRole='owner'|'editor'|'viewer';
export type TeamIdentity={id:string;email:string;name:string};
export type TeamMember={company_access?:number;memberKey?:string;email:string;name:string;role:TeamRole;state:'active'|'pending'|'revoked';invite_until:number|null;role_label?:string;username?:string};
export type VisitRow={visit_key:string;tenant:string;identity:string;email:string;name:string;started:number;last_seen:number;active_seconds:number;expires:number;ended:number|null;end_reason:string|null};
export type HistoryRow={email:string;name:string;started:number;lastSeen:number;ended:number|null;activeSeconds:number;signedSeconds:number;status:string};
type Database=Pick<SqlDatabase,'prepare'|'batch'>;
export const IDLE_SECONDS=30*60,MAX_SESSION=12*3600,INVITE_SECONDS=7*86400;
const pageSize=25;
const unauthorized=()=>new BookError('Open your workspace again to continue.',401);
const denied=()=>new BookError('This account has no active invitation to these books. Ask the owner to check your email address and access.',403);
const nowSeconds=()=>Math.floor(Date.now()/1000);
export function normalEmail(input:unknown){
  const email=typeof input==='string'?input.trim().toLowerCase():'';
  if(email.length>254||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email)||email.indexOf('@')!==email.lastIndexOf('@'))throw new BookError('Enter a valid email address.');
  return email;
}
// Legacy memberships use their email as their stable key. Username-only members have an opaque key.
const localMember=/^local:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function memberKey(input:unknown){return typeof input==='string'&&localMember.test(input)?input:normalEmail(input);}
export function contactEmail(key:string){return localMember.test(key)?'':key;}
export function visitHistory(v:VisitRow,now:number):HistoryRow{
  const timeout=Math.min(v.last_seen+IDLE_SECONDS,v.expires);
  const ended=v.ended===null?(now>=timeout?timeout:null):Math.min(v.ended,timeout);
  const status=ended===null?(now-v.last_seen<=75?'Recently active':'Away'):ended===timeout?'Timed out':v.end_reason==='revoked'?'Access removed':v.end_reason==='reset'?'Password changed':'Signed out';
  return {email:contactEmail(v.email),name:v.name,started:v.started,lastSeen:v.last_seen,ended,activeSeconds:v.active_seconds,signedSeconds:Math.max(0,(ended??now)-v.started),status};
}
export class TeamAccess{
  private db:Database;
  private tenant:string;
  private ownerEmail:string;
  constructor(db:Database,tenant:string,ownerEmail:string){this.db=db;this.tenant=tenant;this.ownerEmail=ownerEmail;}
  async bindOwner(person:TeamIdentity,now:number){
    const email=normalEmail(person.email);
    // Only the pinned, provider-verified owner may bind the pre-existing personal books.
    if(this.ownerEmail&&email===this.ownerEmail.trim().toLowerCase()){
      await this.db.prepare("INSERT INTO team_members(tenant,email,identity,name,role,state,invited_at,updated_at,owner_slot) VALUES (?,?,?,?,'owner','active',?,?,1)")
        .bind(this.tenant,email,person.id,person.name,now,now).runIfUnique();
    }
  }
  private async identify(person:TeamIdentity,now:number){
    const email=normalEmail(person.email);await this.bindOwner(person,now);
    await this.db.prepare("UPDATE team_members SET identity=?,state='active',updated_at=? WHERE tenant=? AND email=? AND state='pending' AND identity IS NULL AND invite_until>?")
      .bind(person.id,now,this.tenant,email,now).run();
    const m=await this.db.prepare("SELECT email,name,role,state,invite_until FROM team_members WHERE tenant=? AND identity=? AND state='active'").bind(this.tenant,person.id).first<TeamMember>();
    if(!m)throw denied();
    return m;
  }
  async current(identity:string,token:string,now=nowSeconds()){
    if(!/^[0-9a-f]{64}$/.test(token))throw unauthorized();
    const key=await hash(token);
    const row=await this.db.prepare(`SELECT v.*,m.role,m.company_access,m.username,m.name AS member_name,o.identity AS owner_identity FROM team_visits v
      JOIN team_members m ON m.tenant=v.tenant AND m.identity=v.identity AND m.state='active'
      JOIN team_members o ON o.tenant=v.tenant AND o.owner_slot=1 AND o.state='active'
      WHERE (v.auth_version IS NULL OR v.auth_version=m.credential_version) AND v.visit_key=? AND v.tenant=? AND v.identity=? AND v.ended IS NULL AND v.expires>? AND v.last_seen>?`)
      .bind(key,this.tenant,identity,now,now-IDLE_SECONDS).first<VisitRow&{role:TeamRole;company_access:number;member_name:string;username:string|null;owner_identity:string}>();
    if(!row)throw unauthorized();
    return {key,companyAccess:row.role==='owner'||row.company_access===1,scope:'visitor/'+row.owner_identity,role:row.role,name:row.member_name,email:contactEmail(row.email),username:row.username??'',started:row.started};
  }
  async open(person:TeamIdentity,token:string,now=nowSeconds()){
    if(token){try{return {token,session:await this.current(person.id,token,now)};}catch(e){if(!(e instanceof BookError&&e.status===401))throw e;}}
    await this.identify(person,now);
    const fresh=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
    await this.db.prepare(`INSERT INTO team_visits(visit_key,tenant,identity,email,name,started,last_seen,expires,active_seconds)
      SELECT ?,tenant,identity,email,name,?,?,?,0 FROM team_members WHERE tenant=? AND identity=? AND state='active'`)
      .bind(await hash(fresh),now,now,now+MAX_SESSION,this.tenant,person.id).run();
    return {token:fresh,session:await this.current(person.id,fresh,now)};
  }
  async touch(identity:string,key:string,seconds:number,now=nowSeconds()){
    if(!Number.isInteger(seconds)||seconds<0||seconds>30)throw new BookError('Invalid activity interval.');
    const result=await this.db.prepare(`UPDATE team_visits SET active_seconds=active_seconds+
      CASE WHEN ?-last_seen>60 THEN 0 ELSE least(?,greatest(0,?-last_seen)) END,last_seen=greatest(last_seen,?)
      WHERE visit_key=? AND tenant=? AND identity=? AND expires>? AND ended IS NULL AND last_seen>? AND EXISTS
      (SELECT 1 FROM team_members m WHERE m.tenant=team_visits.tenant AND m.identity=team_visits.identity AND m.state='active')`)
      .bind(now,seconds,now,now,key,this.tenant,identity,now,now-IDLE_SECONDS).run();
    if(!result.meta.changes){
      const current=await this.db.prepare(`SELECT 1 AS valid FROM team_visits v JOIN team_members m ON m.tenant=v.tenant AND m.identity=v.identity AND m.state='active'
        WHERE v.visit_key=? AND v.tenant=? AND v.identity=? AND v.expires>? AND v.ended IS NULL AND v.last_seen>?`).bind(key,this.tenant,identity,now,now-IDLE_SECONDS).first();
      if(!current)throw unauthorized();
    }
  }
  async finish(identity:string,token:string,now=nowSeconds()){
    if(!token)return;
    await this.db.prepare("UPDATE team_visits SET ended=?,end_reason='logout' WHERE visit_key=? AND tenant=? AND identity=? AND ended IS NULL")
      .bind(now,await hash(token),this.tenant,identity).run();
  }
  async members(){return (await this.db.prepare('SELECT email,name,role,state,invite_until,role_label,username,company_access FROM team_members WHERE tenant=? ORDER BY owner_slot DESC,name,email')
    .bind(this.tenant).all<TeamMember>()).results.map(m=>({...m,memberKey:m.email,email:contactEmail(m.email)}));}
  async invite(rawEmail:unknown,rawName:unknown,role:unknown,now=nowSeconds()){
    const email=normalEmail(rawEmail),name=typeof rawName==='string'?rawName.trim():'';
    if(!name||name.length>100||!['viewer','editor'].includes(String(role)))throw new BookError('Enter a name and choose the access level.');
    const result=await saveInvitation(this.db,this.tenant,email,name,String(role),'',now,now+INVITE_SECONDS,null);
    if(!result.meta.changes)throw new BookError('This person already has access.',409);
  }
  async revoke(rawEmail:unknown,now=nowSeconds()){
    const email=memberKey(rawEmail);
    const result=await this.db.batch([
      this.db.prepare("UPDATE team_visits SET ended=?,end_reason='revoked' WHERE tenant=? AND ended IS NULL AND identity IN (SELECT identity FROM team_members WHERE tenant=? AND email=? AND owner_slot IS NULL)").bind(now,this.tenant,this.tenant,email),
      this.db.prepare("UPDATE team_members SET state='revoked',company_access=0,updated_at=?,password_hash=NULL,username=NULL,credential_version=NULL,invite_digest=NULL,invite_until=NULL WHERE tenant=? AND email=? AND owner_slot IS NULL AND state!='revoked'").bind(now,this.tenant,email),
    ]);
    if(!result[1].meta.changes)throw new BookError('No removable partner found.',404);
  }
  async history(after:string,who:string,now=nowSeconds()){
    const parts=after?after.split('.'):[],timestamp=Number(parts[0]);
    if(after&&(parts.length!==2||!Number.isSafeInteger(timestamp)||timestamp<0||!/^[a-f0-9]{64}$/.test(parts[1])))throw new BookError('Invalid history page.');
    const filtered=who?memberKey(who):'';
    const rows=(await this.db.prepare(`SELECT * FROM team_visits WHERE tenant=? AND (?='' OR email=?)
      AND (?='' OR started<? OR (started=? AND visit_key<?)) ORDER BY started DESC,visit_key DESC LIMIT ${pageSize+1}`)
      .bind(this.tenant,filtered,filtered,after,after?timestamp:0,after?timestamp:0,parts[1]??'').all<VisitRow>()).results;
    const page=rows.slice(0,pageSize),last=page.at(-1);
    return {sessions:page.map(r=>visitHistory(r,now)),next:rows.length>pageSize&&last?last.started+'.'+last.visit_key:''};
  }
}
export function permit(role:TeamRole,action:'read'|'write'|'owner'){
  if(action==='owner'&&role!=='owner')throw new BookError('Only the owner can manage access and company settings.',403);
  if(action==='write'&&role==='viewer')throw new BookError('Your account has view-only access.',403);
}
