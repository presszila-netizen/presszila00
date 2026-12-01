import type {SqlDatabase} from '../server/database';

export async function saveInvitation(db:Pick<SqlDatabase,'prepare'>,tenant:string,email:string,name:string,role:string,label:string,time:number,expires:number,digest:string|null){
  const insert=await db.prepare(`INSERT INTO team_members(tenant,email,name,role,role_label,state,invited_at,invite_until,updated_at,invite_digest)
    VALUES(?,?,?,?,?,'pending',?,?,?,?)`).bind(tenant,email,name,role,label,time,expires,time,digest).runIfUnique();
  if(insert.meta.changes)return insert;
  return db.prepare(`UPDATE team_members SET name=?,role=?,role_label=?,state='pending',invite_until=?,invite_digest=?,updated_at=?
    WHERE tenant=? AND email=? AND state!='active' AND owner_slot IS NULL`).bind(name,role,label,expires,digest,time,tenant,email).run();
}
