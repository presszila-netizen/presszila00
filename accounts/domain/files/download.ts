import {csvLine,numberCell,textCell} from './csv';
import type {ReportTable} from './table';
export async function downloadFile(table:ReportTable,format:'csv'|'xlsx'|'pdf'){
  let blob:Blob;
  if(format==='csv'){
    const preface=[[table.title,table.context],...(table.filters??[]).map(t=>[t]),table.headings].map(r=>csvLine(r.map(textCell))).join('');
    const contents=table.rows.map(r=>csvLine(r.map(c=>typeof c==='string'?textCell(c):numberCell(c.decimal)))).join('');
    blob=new Blob(['\ufeff',preface,contents],{type:'text/csv;charset=utf-8'});
  }else if(format==='xlsx'){
    const {encodeWorkbook}=await import('./workbook');blob=new Blob([new Uint8Array(encodeWorkbook(table))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }else{
    const {encodeReportPdf}=await import('./pdf');blob=new Blob([new Uint8Array(await encodeReportPdf(table))],{type:'application/pdf'});
  }
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='PRESSZILA-'+table.title.replace(/[^\p{L}\p{N}-]+/gu,'-')+'.'+format;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
