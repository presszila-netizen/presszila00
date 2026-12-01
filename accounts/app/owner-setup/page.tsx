import {accountsPath} from '../../path.mjs';
import {database} from '../api/common';
import {TeamGate} from '../team-gate';
import {readPasswordRule} from '../../domain/password-rule-store';
import {suppliedLogoPath} from '../../domain/brand';
export const dynamic='force-dynamic';
export default async function OwnerSetup(){
  let info='';
  if(!process.env.PRESSZILA_BOOKS_OWNER_EMAIL||(process.env.PRESSZILA_OWNER_SETUP_KEY?.length??0)<32)
    info='In GoDaddy app settings, enter your email as PRESSZILA_BOOKS_OWNER_EMAIL and a private key of at least 32 characters as PRESSZILA_OWNER_SETUP_KEY. Save the settings and restart your app.';
  if(!info){try{
    const existing=await database().prepare("SELECT 1 AS ready FROM team_members WHERE tenant=? AND owner_slot=1 AND credential_version IS NOT NULL").bind('presszila').first();
    const rule=await readPasswordRule(database(),'presszila');
    return <TeamGate company strict={rule.enabled} brandSrc={suppliedLogoPath} ownerSetup ownerRecovery={Boolean(existing)}/>;
  }catch{info='Enable the managed MySQL database for this app and check its connection settings in GoDaddy.';}}
  return <main className="onboarding"><section className="panel team-login"><h1>Set up your company login</h1><p>{info}</p><a href={accountsPath("/admin")}>Back to sign in</a></section></main>;
}
