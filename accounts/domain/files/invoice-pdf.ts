import {accountsPath} from '../../path.mjs';
import {logoSource} from '../brand';
import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {wrapParagraph} from './pdf-text';
import type {InvoiceView} from '../invoice-view';

export async function invoicePdf(v:InvoiceView,company=false){
  const doc=await PDFDocument.create();doc.registerFontkit(fontkit);
  const response=await fetch(accountsPath('/fonts/DejaVuSans.ttf'));if(!response.ok)throw Error('The invoice font could not be loaded.');
  const font=await doc.embedFont(await response.arrayBuffer(),{subset:true}),supported=new Set(font.getCharacterSet());
  const colors=v.accent.slice(1).match(/../g)!.map(x=>parseInt(x,16)/255),accent=rgb(colors[0],colors[1],colors[2]),ink=rgb(.09,.14,.22);
  doc.setTitle(v.title);doc.setCreator('PRESSZILA Accounts');
  const width=595,height=842,left=42,right=553,body=right-left;
  let page=doc.addPage([width,height]),y=height-48;
  const pageTrim=()=>{page.drawRectangle({x:left,y:height-31,width:body,height:5,color:accent});page.drawRectangle({x:left,y:29,width:body,height:2,color:accent});};
  pageTrim();
  function room(h:number){if(y-h<50){page=doc.addPage([width,height]);pageTrim();y=height-49;}}
  function wrap(value:string,size:number,w:number){
    const text=value.replace(/\r\n?/g,'\n').replace(/\t/g,'    ');
    for(const c of text)if(c!=='\n'&&!supported.has(c.codePointAt(0)!))throw Error('The invoice font does not support a character. Change that character to download the PDF.');
    return text.split('\n').flatMap(s=>wrapParagraph(s,font,size,w));
  }
  function write(value:string,size=10,color=ink){
    for(const line of wrap(value,size,body)){room(size+5);page.drawText(line,{x:left,y:y-size,size,font,color});y-=size+5;}
  }
  if(v.logo){
    const file=await fetch(logoSource(v.logo,company));if(!file.ok)throw Error('Your saved logo could not be loaded.');
    const data=new Uint8Array(await file.arrayBuffer()),image=data[0]===137?await doc.embedPng(data):await doc.embedJpg(data),s=image.scaleToFit(140,52);
    page.drawImage(image,{x:left,y:y-s.height,width:s.width,height:s.height});y-=s.height+10;
  }else write(v.sender,19,accent);
  write(v.status.toUpperCase(),9,accent);y-=6;
  function columns(values:string[],positions:number[],widths:number[],size=9){
    const cols=values.map((v,i)=>wrap(v,size,widths[i]));
    for(let j=0;j<Math.max(...cols.map(c=>c.length));j++){room(size+5);cols.forEach((col,i)=>{if(col[j])page.drawText(col[j],{x:positions[i],y:y-size,size,font,color:ink});});y-=size+5;}
  }
  columns(['BILL TO','FROM'],[left,321],[245,232]);
  columns([v.client,v.sender],[left,321],[245,232],12);columns([v.billing,v.address],[left,321],[245,232]);y-=9;
  write(v.title,17);write('Invoice # '+v.number);write('Issued '+v.issue+'     Due '+v.due+'     Currency '+v.currency);y-=9;
  const x=[left,300,401,448],w=[247,94,40,105];columns(['Item','Price','Qty','Total'],x,w);
  for(const r of v.rows){room(24);page.drawLine({start:{x:left,y},end:{x:right,y},thickness:.4,color:accent});y-=5;
    columns([[r.name,r.description].filter(Boolean).join('\n'),r.rate,r.quantity,r.total],x,w);y-=5;}
  y-=6;
  for(const [label,amount] of v.totals)columns([label,amount],[300,439],[129,114],label==='Amount due'?11:10);
  for(const [label,txt] of v.notes){y-=8;room(32);write(label,10,accent);write(txt);}
  doc.getPages().forEach((p,i)=>p.drawText('Page '+(i+1)+' / '+doc.getPageCount(),{x:right-75,y:15,size:8,font,color:ink}));
  return doc.save();
}
export async function downloadInvoice(v:InvoiceView,company=false){
  const blob=new Blob([new Uint8Array(await invoicePdf(v,company))],{type:'application/pdf'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='PRESSZILA-'+(v.status==='Draft'?'draft':v.number).replace(/[^a-zA-Z0-9._-]/g,'-')+'.pdf';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
