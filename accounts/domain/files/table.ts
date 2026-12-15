import {groupDecimal} from '../accounting/money';
export type Cell=string|{decimal:string};
export type ReportTable={title:string;context:string;filters?:string[];styles?:('section'|'detail'|'subtotal'|'total')[];headings:string[];rows:Cell[][]};
export const cellText=(v:Cell)=>typeof v==='string'?v:groupDecimal(v.decimal);
