import {accountsPath} from '../../path.mjs';
import type {Metadata} from 'next';
import {publishedBrand, publishedSource} from '../api/branding/current';
import {TeamGate} from '../team-gate';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title:'PRESSZILA Accounts · Company admin', description:'Private company accounts for authorized PRESSZILA staff.',
  robots:{index:false,follow:false}, icons:{icon:accountsPath('/api/branding/logo?workspace=company')},
};
export default async function CompanyAdmin(){
  const brandSrc=await publishedBrand(true).then(b=>publishedSource(b,true)).catch(()=>undefined);
  return <TeamGate company brandSrc={brandSrc}/>;
}
