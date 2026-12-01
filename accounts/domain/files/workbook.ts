import {strToU8,zipSync} from 'fflate';
import {cellText,type Cell,type ReportTable} from './table';

const ss='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const content='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xml=(s:string)=>strToU8(xmlHeader+s);
function xmlText(value:string) {
  if(value.length>32767) throw new Error('Text exceeds the Excel cell limit');
  // SpreadsheetML represents literal control characters with these escapes.
  return value.replace(/_x[\da-f]{4}_/gi,match=>'_x005F_'+match.slice(1))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu,ch=>'_x'+ch.charCodeAt(0).toString(16).padStart(4,'0')+'_')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function cellXml(cell:Cell,index:number,row:number,heading:boolean,style='detail') {
  const ref=String.fromCharCode(65+index)+row;
  const styleIndex=style==='section'?3:style==='subtotal'||style==='total'?4:0;
  if(typeof cell!=='string'){
    if(!/^-?\d+\.\d{2}$/.test(cell.decimal)) throw new Error('Invalid financial cell');
    // Excel supports fifteen significant digits. Longer exact amounts travel as literal text.
    if(cell.decimal.replace(/[-.]/g,'').replace(/^0+/,'').length<=15) return `<c r="${ref}" s="${styleIndex===4?5:2}" t="n"><v>${cell.decimal}</v></c>`;
  }
  return `<c r="${ref}" s="${heading?1:styleIndex}" t="inlineStr"><is><t xml:space="preserve">${xmlText(cellText(cell))}</t></is></c>`;
}
export function encodeWorkbook(table:ReportTable) {
  const filterRows=(table.filters??[]).map(text=>[text]);
  const headerRow=3+filterRows.length;
  const values:Cell[][]=[[table.title],[table.context],...filterRows,table.headings,...table.rows];
  const widths=table.headings.map((label,i)=>{
    let width=label.length+2;
    for(const row of table.rows) width=Math.max(width,Math.min(55,cellText(row[i]).length+2));
    return Math.max(12,width);
  });
  const data=values.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>cellXml(v,j,i+1,i===0||i+1===headerRow,table.styles?.[i-headerRow])).join('')}</row>`).join('');
  return zipSync({
    '[Content_Types].xml':xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${content}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${content}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${content}styles+xml"/></Types>`),
    '_rels/.rels':xml(`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml':xml(`<workbook xmlns="${ss}" xmlns:r="${rel}"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels':xml(`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml':xml(`<styleSheet xmlns="${ss}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FF193867"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2ECFC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3F5EF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="2" fontId="1" fillId="3" borderId="0" xfId="0" applyFill="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    'xl/worksheets/sheet1.xml':xml(`<worksheet xmlns="${ss}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow+1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData></worksheet>`),
  },{level:3});
}
