import {failure,json,limitedBody,verifyOrigin} from '../../common';
import {context} from '../../team-context';
import {readPasswordRule,setPasswordRule} from '../../../../domain/password-rule-store';
export const dynamic='force-dynamic';
export async function GET(req:Request){
  try{const {db}=await context(req);return json(await readPasswordRule(db,'presszila'));}catch(e){return failure(e);}
}
export async function POST(req:Request){
  try{
    verifyOrigin(req);
    const {db,person}=await context(req,'owner');
    const data=JSON.parse(new TextDecoder().decode(await limitedBody(req,512)));
    return json(await setPasswordRule(db,'presszila',person.id,data?.enabled,data?.revision));
  }catch(e){return failure(e);}
}
