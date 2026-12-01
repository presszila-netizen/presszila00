import {accountsPath} from '../path.mjs';
export function bookUrl(path: string, company: boolean) {
  const url = accountsPath(path);
  if (!company) return url;
  return url + (path.includes('?') ? '&' : '?') + 'workspace=company';
}

export function companyRequest(req: Request) {
  return true;
}
