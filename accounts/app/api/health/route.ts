import {companyRequest} from '../../../domain/workspace-mode';
import {privateFiles} from '../../../server/database';
import { database,failure,json } from '../common';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{
  const company=req?companyRequest(req):false;
  if(company){
    await database().prepare('SELECT revision FROM company_book_operations LIMIT 0').all();
    await database().prepare('SELECT company_access FROM team_members LIMIT 0').all();
  }else await database().prepare('SELECT revision FROM test_book_operations LIMIT 0').all();
  return json({application:'PRESSZILA Accounts',environment:company?'company':'isolated-test',database:'available',documentStore:!!privateFiles});
}catch(e){return failure(e);}}
