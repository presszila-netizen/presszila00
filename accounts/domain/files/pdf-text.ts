import type { PDFFont } from 'pdf-lib';

export function wrapParagraph(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (!text) return [''];
  const lines:string[]=[];
  let rest=text;
  while (rest.length) {
    if (font.widthOfTextAtSize(rest,size)<=maxWidth) {lines.push(rest); break;}
    const chars=Array.from(rest);
    let low=1,high=chars.length;
    while(low<high) {
      const middle=Math.ceil((low+high)/2);
      if(font.widthOfTextAtSize(chars.slice(0,middle).join(''),size)<=maxWidth) low=middle;
      else high=middle-1;
    }
    let take=low;
    const available=chars.slice(0,take).join('');
    const whitespace=available.lastIndexOf(' ');
    if(whitespace>0) take=Array.from(available.slice(0,whitespace)).length;
    lines.push(chars.slice(0,take).join('').trimEnd());
    rest=chars.slice(take).join('').replace(/^ +/,'');
  }
  return lines;
}
