import {permit} from '../../../domain/team';
import {context} from '../team-context';
import { failure,json,limitedBody,verifyOrigin } from '../common';
import { readBooks,append } from '../../../domain/store';
import { BookError } from '../../../domain/books';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{const {db,scope}=await context(req);return json(await readBooks(db,scope));}catch(e){return failure(e);}}
export async function POST(req:Request){
  try{
    const {db,scope,role,person}=await context(req,'write');verifyOrigin(req);
    if(!req.headers.get('content-type')?.startsWith('application/json'))throw new BookError('Use the workspace form.',415);
    const body=JSON.parse(new TextDecoder().decode(await limitedBody(req,24576)));
    if(!body||typeof body!=='object')throw new BookError('Invalid request.',400);
    if(['setup','period-lock','company-logo'].includes(body.kind))permit(role,'owner');
    return json(await append(db,scope,body,undefined,(person.email||person.username+' ('+person.id+')')));
  }catch(e){return failure(e);}
}
