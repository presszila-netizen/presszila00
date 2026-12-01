import {accountsPath} from '../../path.mjs';
import { PDFDocument,rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { wrapParagraph } from './pdf-text';
import { cellText,type ReportTable } from './table';

export class ReportLayoutError extends Error {}
export async function encodeReportPdf(table:ReportTable) {
  const doc=await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const response=await fetch(accountsPath('/fonts/DejaVuSans.ttf'));
  if(!response.ok) throw new Error('The PDF font could not be loaded.');
  const font=await doc.embedFont(await response.arrayBuffer(),{subset:true});
  doc.setTitle(table.title); doc.setCreator('PRESSZILA Accounts');
  const supported=new Set(font.getCharacterSet());
  const size=8.5,leading=12,margin=32,width=842,height=595,footer=38;
  const bodyWidth=width-2*margin;
  const weights=table.headings.map(label=>/account name|counterparty|document|description|entry \/ reference/i.test(label)?1.8:1);
  const weight=weights.reduce((a,b)=>a+b,0);
  const widths=weights.map(w=>bodyWidth*w/weight);
  const dark=rgb(.09,.17,.30),muted=rgb(.31,.39,.48),lineColor=rgb(.84,.88,.92);
  let page=doc.addPage([width,height]),y=height-margin;
  function wrapped(text:string,maxWidth:number,fontSize=size) {
    const paragraphs=text.replace(/\r\n?/g,'\n').replace(/\t/g,'    ').split('\n');
    for(const part of paragraphs) {
      for(const ch of part) if(!supported.has(ch.codePointAt(0)!)) throw new ReportLayoutError('A character in this report is unavailable in the PDF font. Use Excel or CSV.');
    }
    return paragraphs.flatMap(part=>wrapParagraph(part,font,fontSize,maxWidth));
  }
  const headings=table.headings.map((heading,i)=>wrapped(heading,widths[i]-10));
  const titleLines=wrapped(table.title,bodyWidth,19);
  const filterLines=(table.filters??[]).flatMap(value=>wrapped(value,bodyWidth));
  function startPage() {
    y=height-margin;
    page.drawText('PRESSZILA ACCOUNTS',{x:margin,y,size:9,font,color:muted});
    for(const title of titleLines){y-=24;page.drawText(title,{x:margin,y,size:19,font,color:dark});}
    y-=18;page.drawText(table.context,{x:margin,y,size:9,font,color:muted});
    for(const text of filterLines) {
      y-=leading;page.drawText(text,{x:margin,y,size,font,color:muted});
    }
    y-=14;
    const headerHeight=Math.max(...headings.map(column=>column.length))*leading+9;
    page.drawRectangle({x:margin,y:y-headerHeight,width:bodyWidth,height:headerHeight,color:rgb(.91,.94,.98)});
    let x=margin;
    headings.forEach((column,i)=>{
      column.forEach((label,j)=>page.drawText(label,{x:x+4,y:y-12-j*leading,size,font,color:dark})); x+=widths[i];
    });
    y-=headerHeight;
  }
  function nextPage() {
    if(doc.getPageCount()>=600) throw new ReportLayoutError('This PDF exceeds 600 pages. Narrow the report filters or choose Excel or CSV.');
    page=doc.addPage([width,height]);startPage();
  }
  startPage();
  for(const [index,row] of table.rows.entries()){
    const style=table.styles?.[index];
    if(style==='section'){
      if(y-36<footer)nextPage();
      page.drawRectangle({x:margin,y:y-18,width:bodyWidth,height:18,color:rgb(.88,.93,.99)});
      page.drawText(cellText(row[0]),{x:margin+5,y:y-13,size:9,font,color:rgb(.12,.24,.43)});y-=20;continue;
    }
    const columns=row.map((cell,col)=>wrapped(cellText(cell),widths[col]-10));
    const lineCount=Math.max(...columns.map(column=>column.length));
    const fullHeight=lineCount*leading+8;
    if(fullHeight < height-155-filterLines.length*leading && y-fullHeight<footer) nextPage();
    if((style==='total'||style==='subtotal')&&y-fullHeight>=footer)page.drawRectangle({x:margin,y:y-fullHeight,width:bodyWidth,height:fullHeight,color:style==='total'?rgb(.87,.96,.94):rgb(.95,.97,.99)});
    for(let j=0;j<lineCount;j++){
      if(y-leading-6<footer) nextPage();
      let x=margin;
      columns.forEach((col,i)=>{
        const text=col[j]||'';
        if(text) {
          const left=typeof row[i]==='string'?x+4:x+widths[i]-5-font.widthOfTextAtSize(text,size);
          page.drawText(text,{x:left,y:y-leading,size,font,color:dark});
        }
        x+=widths[i];
      });
      y-=leading;
    }
    y-=6;page.drawLine({start:{x:margin,y},end:{x:width-margin,y},thickness:.35,color:lineColor});y-=2;
  }
  if(!table.rows.length) page.drawText('No matching records.',{x:margin+4,y:y-16,size,font,color:muted});
  const pages=doc.getPages();
  pages.forEach((p,i)=>p.drawText(`Page ${i+1} of ${pages.length}`,{x:width-103,y:19,size:8,font,color:muted}));
  return doc.save();
}
