import {companyRequest} from '../../../../domain/workspace-mode';
import {failure,json,limitedBody,verifyOrigin} from '../../common';
import {context} from '../../team-context';
import {BookError} from '../../../../domain/books';
import {memberKey} from '../../../../domain/team';
import {teamRoleLabel} from '../../../../domain/password-access';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{const r=await context(req,'owner');return json({members:await r.team.members()});}catch(e){return failure(e);}}
export async function POST(req:Request){try{
  verifyOrigin(req);const r=await context(req,'owner'),data=JSON.parse(new TextDecoder().decode(await limitedBody(req,64*1024)));
  let setup:{token:string;expires:number}|undefined;
  const key=data?.memberKey??data?.email;
  if(data?.action==='create')await r.passwords.createUser({...data,companyAccess:companyRequest(req)});
  else if(data?.action==='set-login')await r.passwords.changePartnerLogin(key,data.username,data.password);
  else if(data?.action==='invite')setup=await r.passwords.invite(data.email,data.name,data.role,data.label);
  else if(data?.action==='reset')setup=await r.passwords.resetLink(key);
  else if(data?.action==='revoke')await r.team.revoke(key);
  else if(data?.action==='company-access'){
    if(typeof data.enabled!=='boolean')throw new BookError('Choose whether to allow company access.');
    const result=await r.db.prepare("UPDATE team_members SET company_access=?,updated_at=? WHERE tenant=? AND email=? AND state='active' AND owner_slot IS NULL AND company_access=?")
      .bind(Number(data.enabled),Math.floor(Date.now()/1000),'presszila',memberKey(key),Number(!data.enabled)).run();
    if(!result.meta.changes)throw new BookError('Refresh the user list to check current access.',409);
  }else if(data?.action==='role'){
    if(!['viewer','editor'].includes(data.role))throw new BookError('Choose an access level.');
    const result=await r.db.prepare("UPDATE team_members SET role=?,role_label=?,updated_at=? WHERE tenant=? AND email=? AND owner_slot IS NULL AND state!='revoked' AND role=? AND coalesce(role_label,'')=?")
      .bind(data.role,teamRoleLabel(data.label),Math.floor(Date.now()/1000),'presszila',memberKey(key),String(data.expectedRole),String(data.expectedLabel??'')).run();
    if(!result.meta.changes)throw new BookError('This partner changed. Refresh the list and check their role.',409);
  }else throw new BookError('Choose an access action.');
  return json({members:await r.team.members(),...(setup?{setup}:{})});
}catch(e){return failure(e);}}
