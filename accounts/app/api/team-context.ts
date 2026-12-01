import {companyRequest} from '../../domain/workspace-mode';
import {BookError} from '../../domain/books';
import {TeamAccess,permit,type TeamIdentity} from '../../domain/team';
import {PasswordAccess} from '../../domain/password-access';
import {hash} from '../../domain/store';
import {database} from './common';
export const visitCookie='__Host-presszila-visit';
export function teamRequest(req:Request){
  const token=req.headers.get('cookie')?.split(';').map(c=>c.trim()).find(c=>c.startsWith(visitCookie+'='))?.slice(visitCookie.length+1)??'';
  const db=database(),ownerEmail=process.env.PRESSZILA_BOOKS_OWNER_EMAIL??'',team=new TeamAccess(db,'presszila',ownerEmail);
  return {team,token,db,ownerEmail,passwords:new PasswordAccess(db,'presszila',team)};
}
export async function context(req:Request,permission:'read'|'write'|'owner'='read'){
  const r=teamRequest(req);
  if(!/^[a-f0-9]{64}$/.test(r.token))throw new BookError('Sign in to PRESSZILA Accounts.',401);
  const visit=await r.db.prepare("SELECT identity FROM team_visits WHERE tenant=? AND visit_key=? AND auth_version IS NOT NULL AND ended IS NULL")
    .bind('presszila',await hash(r.token)).first<{identity:string}>();
  if(!visit)throw new BookError('Sign in to PRESSZILA Accounts.',401);
  const session=await r.team.current(visit.identity,r.token);permit(session.role,permission);
  const company=companyRequest(req);
  if(company&&!session.companyAccess)throw new BookError('Ask the owner to give your login company access in Settings.',403);
  return {...r,...session,scope:company?'company/'+session.scope:session.scope,person:{id:visit.identity,name:session.name,email:session.email,username:session.username}};
}
