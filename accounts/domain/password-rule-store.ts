import type {SqlDatabase} from '../server/database';
import {BookError} from './books';
import {defaultPasswordRule,type PasswordRule} from './password-rule';

type Db=Pick<SqlDatabase,'prepare'>;
const current='FROM team_password_rules WHERE tenant=? ORDER BY revision DESC LIMIT 1';
// Used within credential writes so a policy change and a new password have one database order.
export const acceptsNewPassword='(?=1 OR COALESCE((SELECT enabled '+current+'),0)=0)';

export async function readPasswordRule(db:Db,tenant:string):Promise<PasswordRule>{
  const row=await db.prepare('SELECT enabled,revision '+current).bind(tenant).first<{enabled:number;revision:number}>();
  return row?{enabled:row.enabled===1,revision:row.revision}:defaultPasswordRule;
}
export async function setPasswordRule(db:Db,tenant:string,actor:string,enabled:unknown,expected:unknown):Promise<PasswordRule>{
  if(typeof enabled!=='boolean'||typeof expected!=='number'||!Number.isSafeInteger(expected)||expected<0)
    throw new BookError('Refresh the password rules and choose On or Off.');
  const revision=expected+1;
  const write=await db.prepare(`INSERT INTO team_password_rules(tenant,revision,enabled,changed_by,changed_at)
    SELECT ?,?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM team_password_rules WHERE tenant=?),0)=?`)
    .bind(tenant,revision,Number(enabled),actor,Math.floor(Date.now()/1000),tenant,expected).runIfUnique();
  if(!write.meta.changes){
    const current=await readPasswordRule(db,tenant);
    if(current.revision===revision&&current.enabled===enabled)return current;
    throw new BookError('The password rules changed. Check the current setting before trying again.',409);
  }
  return {enabled,revision};
}
