import {companyRequest} from '../../../../domain/workspace-mode';
import {privateFiles} from '../../../../server/database';
import {failure,security} from '../../common';
import {publishedBrand} from '../current';
import {suppliedLogo,suppliedLogoPath,logoMime} from '../../../../domain/brand';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{
  const b=await publishedBrand(req?companyRequest(req):false);
  if(!b.logo)return new Response(null,{status:204,headers:security});
  if(b.logo===suppliedLogo)return new Response(null,{status:302,headers:{...security,Location:suppliedLogoPath}});
  if(!b.object||!logoMime(b.mime??''))return new Response(null,{status:404,headers:security});
  const file=await privateFiles?.get(b.object);
  if(!file)return new Response(null,{status:404,headers:security});
  return new Response(file.body as unknown as BodyInit,{headers:{...security,'Content-Type':b.mime!,'Content-Length':String(file.size),'Content-Disposition':'inline'}});
}catch(e){return failure(e);}}
