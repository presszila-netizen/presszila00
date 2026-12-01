import {readPasswordRule} from '../../domain/password-rule-store';
import {database} from '../api/common';
import {publishedBrand,publishedSource} from '../api/branding/current';
import {TeamGate} from '../team-gate';
export const dynamic='force-dynamic';
export default async function Activate({searchParams}:{searchParams:Promise<{workspace?:string}>}){
  const company=true;
  const [rule,brandSrc]=await Promise.all([readPasswordRule(database(),'presszila'),publishedBrand(company).then(b=>publishedSource(b,company)).catch(()=>'')]);
  return <TeamGate company={company} activation strict={rule.enabled} brandSrc={brandSrc}/>;
}
