import {bookUrl} from '../../../domain/workspace-mode';
import {database} from '../common';
import {suppliedLogo,suppliedLogoPath} from '../../../domain/brand';

export type PublishedBrand={logo:string;object:string|null;mime:string|null;version:string};
export async function publishedBrand(_company=true):Promise<PublishedBrand>{
  // Search only for the owner's explicitly published logo in the company book.
  const row=await database().prepare(`SELECT payload FROM company_book_operations WHERE scope=CONCAT('company/visitor/',(
    SELECT identity FROM team_members WHERE tenant=? AND owner_slot=1 AND state='active'))
    AND JSON_SEARCH(payload,'one','company-logo',NULL,'$[*].kind') IS NOT NULL ORDER BY revision DESC LIMIT 1`)
    .bind('presszila').first<{payload:string}>();
  const event=row&&JSON.parse(row.payload).findLast((item:{kind:string})=>item.kind==='company-logo');
  return event?{logo:event.logo,object:event.object??null,mime:event.mime??null,version:event.id}:{logo:suppliedLogo,object:null,mime:null,version:suppliedLogo};
}
export function publishedSource(b:PublishedBrand,company=true){return b.logo===suppliedLogo?suppliedLogoPath:b.logo?bookUrl('/api/branding/logo?v='+encodeURIComponent(b.version),company):'';}
