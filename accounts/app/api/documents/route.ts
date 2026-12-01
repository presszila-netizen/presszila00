import {permit} from '../../../domain/team';
import {validLogoImage} from '../../../domain/logo-file';
import {companyLogo} from '../../../domain/brand';
import {context} from '../team-context';
import {privateFiles} from '../../../server/database';
import {failure,json,limitedBody,security,verifyOrigin} from '../common';
import {BookError,type Event} from '../../../domain/books';
import {append,hash,readBooks,requestKey} from '../../../domain/store';
export const dynamic='force-dynamic';
const maxBytes=2*1024*1024;
function files(){if(!privateFiles)throw new BookError('The private document store requires setup.',503);return privateFiles;}
export async function GET(req:Request){try{
  const {scope,db}=await context(req),id=new URL(req.url).searchParams.get('id');
  const book=await readBooks(db,scope);
  const doc=book.events.find(e=>e.kind==='document'&&e.id===id);
  if(!doc?.object)throw new BookError('Document unavailable.',404);
  const object=await files().get(doc.object);
  if(!object)throw new BookError('File unavailable.',404);
  const image=new URL(req.url).searchParams.get('image')==='1'&&['image/png','image/jpeg'].includes(doc.mime??'');
  return new Response(object.body as unknown as BodyInit,{headers:{...security,'Content-Type':image?doc.mime!:'application/octet-stream','Content-Length':String(object.size),
    'Content-Disposition':image?'inline':"attachment; filename*=UTF-8''"+encodeURIComponent(doc.title).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}});
}catch(e){return failure(e);}}
export async function POST(req:Request){try{
  const {scope,db,person,role}=await context(req,'write');verifyOrigin(req);
  if(!req.headers.get('content-type')?.startsWith('multipart/form-data;'))throw new BookError('Choose a file.',415);
  const body=await limitedBody(req,maxBytes+8192);
  const form=await new Response(body,{headers:{'Content-Type':req.headers.get('content-type')!}}).formData();
  const branding=form.get('purpose')==='company-logo';
  if(branding)permit(role,'owner');
  const f=form.get('file'),id=form.get('requestId'),rev=Number(form.get('revision')),date=String(form.get('date')??'');
  if(!f||typeof f==='string'||!requestKey(id)||!Number.isInteger(rev)||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
    throw new BookError('Check the file and upload date.');
  if(f.size<1||f.size>maxBytes||!f.name||f.name.length>160||/[\u0000-\u001f/\\]/u.test(f.name))throw new BookError('Choose a PDF, JPEG or PNG of up to 2 MiB.');
  const bytes=await f.arrayBuffer(),b=new Uint8Array(bytes);
  const starts=(...v:number[])=>v.every((n,i)=>b[i]===n);
  const mime=starts(0x25,0x50,0x44,0x46,0x2d)?'application/pdf':starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a)?'image/png':starts(0xff,0xd8,0xff)?'image/jpeg':'';
  if(!mime||mime!==f.type)throw new BookError('The file content and selected file type must agree.');
  const existing=await readBooks(db,scope);if(!existing.revision)throw new BookError('Set up your books first.');
  if(branding&&!validLogoImage(b,mime))throw new BookError('Use a valid PNG or JPG up to 4,096 pixels per side and 8 megapixels.');
  const documentId=branding?id+'-file':id;
  const digest=await hash(bytes),key=(await hash(scope))+'/'+documentId+'/'+digest;
  const prior=existing.events.find(e=>e.id===documentId);
  if(prior){if(prior.kind==='document'&&prior.digest===digest&&prior.title===f.name&&prior.date===date&&Boolean(prior.logoAsset)===branding)return json(existing);
    throw new BookError('This upload identifier is already used.',409);}
  if(existing.revision!==rev)throw new BookError('A change was saved. Refresh before uploading.',409);
  const expectedLogo=String(form.get('expectedLogo')??'');
  if(branding&&expectedLogo!==companyLogo(existing.events))throw new BookError('The company logo changed. Refresh before uploading.',409);
  const doc:Event={id:documentId,kind:'document',date,title:f.name,object:key,mime,bytes:f.size,digest,...(branding?{logoAsset:true}:{})};
  await files().put(key,bytes,{httpMetadata:{contentType:mime}});
  return json(await append(db,scope,{revision:rev,requestId:id,kind:branding?'company-logo':'document',fields:branding?{date,logo:documentId,expectedLogo}:{}},doc,(person.email||person.username+' ('+person.id+')')));
}catch(e){return failure(e);}}
