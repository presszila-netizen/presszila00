import type {SqlDatabase} from '../server/database';
import {TeamAccess,permit} from './team';
import {BookError} from './books';

// The caller cannot supply an identity, tenant or books scope to this fictional check.
export async function verifyTeam(db:SqlDatabase){
  const tenant='verify/team/'+crypto.randomUUID(),time=1700000000;
  const owner={id:'fixture-owner',email:'owner@example.invalid',name:'Fixture owner'},partner={id:'fixture-partner',email:'partner@example.invalid',name:'Fixture partner'};
  const team=new TeamAccess(db,tenant,owner.email);
  try{
    const a=await team.open(owner,'',time);
    await team.invite(partner.email,partner.name,'viewer',time);
    const b=await team.open(partner,'',time+10);
    await team.touch(partner.id,b.session.key,20,time+30);
    await team.touch(partner.id,b.session.key,20,time+30);
    await team.finish(partner.id,b.token,time+35);
    const h=await team.history('',partner.email,time+40);
    let denied=false;try{permit(b.session.role,'owner');}catch(e){denied=e instanceof BookError&&e.status===403;}
    const row=h.sessions[0];
    if(!denied||a.session.scope!==b.session.scope||row?.activeSeconds!==20||row.status!=='Signed out'||row.ended!==time+35||row.lastSeen!==time+30)throw Error('Shared access verification failed.');
    return {sharedBooks:true,historySaved:true,activeSeconds:20,ownerOnlyHistory:true};
  }finally{
    await db.batch([db.prepare('DELETE FROM team_visits WHERE tenant=?').bind(tenant),db.prepare('DELETE FROM team_members WHERE tenant=?').bind(tenant)]);
  }
}
