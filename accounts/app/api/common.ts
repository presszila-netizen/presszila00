import type {PeerCertificate} from 'node:tls';
import {databaseConnection} from '../../server/database';
import { BookError } from '../../domain/books';
export const security={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
export const json=(value:unknown,status=200)=>Response.json(value,{status,headers:security});
export function database(){
  return databaseConnection;
}
export function verifyOrigin(req:Request){
  const origin=req.headers.get('origin');
  let allowed=false;
  try {
    const url=new URL(origin??'');
    const configured=process.env.PRESSZILA_PUBLIC_ORIGIN;
    allowed=url.origin===origin&&(configured?url.origin===configured:(url.protocol==='https:'||url.protocol==='http:')&&url.host===req.headers.get('host'));
  } catch { /* A missing or malformed origin cannot submit changes. */ }
  if(!allowed)throw new BookError('Open the form on this site and try again.',403);
}
export async function limitedBody(req:Request,limit:number){
  if(Number(req.headers.get('content-length')||0)>limit)throw new BookError('The upload is too large.',413);
  const reader=req.body?.getReader();if(!reader)throw new BookError('Request body required.');
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;
    if(size>limit){await reader.cancel();throw new BookError('The upload is too large.',413);}chunks.push(part.value);}
  const data=new Uint8Array(size);let offset=0;for(const piece of chunks){data.set(piece,offset);offset+=piece.length;}return data;
}
// mysql2 replaces the underlying Node TLS error code during the handshake.
// Record only recognized reasons; the original message may contain hostnames.
function handshakeReason(message: string): string {
  if (/self[- ]signed certificate|unable to get (?:local )?issuer certificate|unable to verify the first certificate|certificate is not trusted/i.test(message)) return 'untrusted-certificate-chain';
  if (/does not match certificate|not in the cert's list|not cert's CN/i.test(message)) return 'hostname-mismatch';
  if (/certificate has expired/i.test(message)) return 'expired-certificate';
  if (/certificate is not yet valid/i.test(message)) return 'certificate-not-yet-valid';
  if (/wrong version number|unsupported protocol|protocol version/i.test(message)) return 'tls-protocol-mismatch';
  if (/ECONNRESET|socket hang up|disconnected before secure TLS connection/i.test(message)) return 'connection-closed';
  return 'unclassified';
}
// Read only identity fields from Node's TLS error. Never log the entire
// certificate, connection options, error message, or connection string.
function tlsLogDetails(error: Error & { host?: string; cert?: PeerCertificate }) {
  const tlsReason = handshakeReason(error.message);
  if (tlsReason !== 'hostname-mismatch') return {tlsReason};

  const safeName = (name: unknown) =>
    typeof name === 'string' && /^(?:\*\.)?[a-zA-Z0-9_.:%-]{1,253}$/.test(name) ? name : undefined;
  const san = error.cert?.subjectaltname;
  const certificateNames = san
    ? san.split(', ').filter(value => /^(?:DNS:|IP Address:)/.test(value))
        .map(value => safeName(value.replace(/^(?:DNS:|IP Address:)/, ''))).filter(Boolean).slice(0, 12)
    : [safeName(error.cert?.subject?.CN)].filter(Boolean);
  return {tlsReason, configuredHost: safeName(process.env.DB_HOST), checkedHost: safeName(error.host), certificateNames};
}
export function failure(error:unknown){
  if(error instanceof BookError)return json({error:error.message},error.status);
  if(error instanceof SyntaxError)return json({error:'Invalid form data.'},400);
  // Business validation errors originate in the shared accounting library. Never expose database errors.
  if(error instanceof Error&&/^(Functional amount|Journal must|Original amount|At least two|Amount exceeds|Rate must |Invalid account, currency)/.test(error.message))
    return json({error:'These amounts and rates do not produce a balanced entry. Check the currencies and exchange rates.'},422);
  // Driver messages and stacks can contain SQL, hostnames, or connection details.
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  const errno = error instanceof Error && 'errno' in error ? error.errno : undefined;
  console.error('Company operation failed', {
    type: error instanceof Error ? error.name : 'unknown',
    code: typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : undefined,
    ...(code === 'HANDSHAKE_SSL_ERROR' && error instanceof Error ? tlsLogDetails(error) : {}),
    errno: typeof errno === 'number' && Number.isSafeInteger(errno) ? errno : undefined,
  });
  return json({error:'The complete operation could not be verified. Refresh and retry with the same details.'},503);
}
