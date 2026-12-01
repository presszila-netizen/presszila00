import {failure,json} from '../../common';
import {context} from '../../team-context';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{
  const r=await context(req,'owner'),q=new URL(req.url).searchParams;
  return json(await r.team.history(q.get('after')??'',q.get('email')??''));
}catch(e){return failure(e);}}
