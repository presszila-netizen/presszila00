import {accountsPath} from '../path.mjs';
import {bookUrl} from './workspace-mode';
import type {Event} from './books';
export const suppliedLogo='brand:presszila-v1';
export const suppliedLogoPath=accountsPath('/brand/presszila-mark-v1.png');
export function companyLogo(events:Event[]):string{
  const setting=events.findLast(e=>e.kind==='company-logo');
  return setting?setting.logo??'':suppliedLogo;
}
export function logoSource(ref:string,company=false):string{
  return ref===suppliedLogo?suppliedLogoPath:bookUrl('/api/documents?id='+encodeURIComponent(ref)+'&image=1',company);
}
export const logoMime=(mime?:string)=>mime==='image/png'||mime==='image/jpeg';
