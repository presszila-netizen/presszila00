import {createHash,timingSafeEqual} from 'node:crypto';
import {BookError} from '../domain/books';
import {normalEmail} from '../domain/team';
import type {teamRequest} from '../app/api/team-context';

export async function verifyOwnerKey(r:ReturnType<typeof teamRequest>,candidate:unknown){
  const secret=process.env.PRESSZILA_OWNER_SETUP_KEY;
  if(!secret||secret.length<32||!r.ownerEmail)throw new BookError('Configure the owner email and a private setup key in GoDaddy Settings.',503);
  await r.passwords.throttle('shared','owner-setup');
  const digest=(value:string)=>createHash('sha256').update(value).digest();
  if(typeof candidate!=='string'||!timingSafeEqual(digest(candidate),digest(secret)))throw new BookError('The owner setup key is incorrect.',403);
  const email=normalEmail(r.ownerEmail);
  const owner=await r.db.prepare('SELECT identity,email FROM team_members WHERE tenant=? AND owner_slot=1').bind('presszila').first<{identity:string;email:string}>();
  if(owner&&owner.email!==email)throw new BookError('The configured email must match the existing owner.',403);
  return {id:owner?.identity??'godaddy/company-owner',email,name:email};
}
