import {companyRequest} from '../../../../domain/workspace-mode';
import {failure,json,limitedBody,verifyOrigin} from '../../common';
import {context,teamRequest,visitCookie} from '../../team-context';
import {verifyOwnerKey} from '../../../../server/owner';
import {MAX_SESSION} from '../../../../domain/team';
import {BookError} from '../../../../domain/books';
export const dynamic='force-dynamic';
const publicInfo=(s:{role:string;name:string;email:string;username:string;started:number})=>({role:s.role,name:s.name,email:s.email,username:s.username,started:s.started});
const cookie=(token:string)=>visitCookie+'='+token+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age='+(token?MAX_SESSION:0);
export async function GET(req:Request){try{return json(publicInfo(await context(req)));}catch(e){return failure(e);}}
export async function POST(req:Request){try{
  verifyOrigin(req);
  if(!req.headers.get('content-type')?.startsWith('application/json'))throw new BookError('Use the sign-in form.',415);
  const data=JSON.parse(new TextDecoder().decode(await limitedBody(req,64*1024))),r=teamRequest(req);
  const address='shared';

  if(data?.action==='change-login'){
    const s=await context(req);
    const result=await r.passwords.changeMyLogin(s.person.id,data.currentPassword,data.username,data.password,address);
    const response=json(publicInfo(result.session));response.headers.set('Set-Cookie',cookie(result.token));return response;
  }
  if(data?.action==='login'||data?.action==='activate'||data?.action==='owner-setup'||data?.action==='owner-recover'){
    const result=data.action==='login'?await r.passwords.login(data.username,data.password,address)
      :data.action==='activate'?await r.passwords.enroll(data.username,data.password,data.token,address)
      :await r.passwords.enrollOwner(await verifyOwnerKey(r,data.ownerKey),r.ownerEmail,data.username,data.password,data.action==='owner-recover');
    if(companyRequest(req)&&!result.session.companyAccess){
      await r.db.prepare('UPDATE team_visits SET ended=?,end_reason=? WHERE tenant=? AND visit_key=?').bind(Math.floor(Date.now()/1000),'company-denied','presszila',result.session.key).run();
      throw new BookError('Ask the owner to give your login company access in Settings.',403);
    }
    const response=json(publicInfo(result.session));response.headers.set('Set-Cookie',cookie(result.token));return response;
  }
  if(data?.action==='logout'){
    try{const s=await context(req);
      if(Number.isInteger(data.seconds)&&data.seconds>0&&data.seconds<=30)await r.team.touch(s.person.id,s.key,data.seconds);
      await r.team.finish(s.person.id,r.token);
    }catch(e){if(!(e instanceof BookError&&e.status===401))throw e;}
    const response=json({ok:true});response.headers.set('Set-Cookie',cookie(''));return response;
  }
  if(data?.action==='activity'){const s=await context(req);await r.team.touch(s.person.id,s.key,data.seconds);return json({ok:true});}
  throw new BookError('Use your PRESSZILA username and password.',401);
}catch(e){return failure(e);}}
