// Check dimensions before a company image is exposed on sign-in or embedded in a PDF.
export function validLogoImage(bytes:Uint8Array,mime:string){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const size=(w:number,h:number)=>w>0&&h>0&&w<=4096&&h<=4096&&w*h<=8_000_000;
  if(mime==='image/png'&&bytes.length>=45){
    if(![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||view.getUint32(8)!==13||view.getUint32(12)!==0x49484452||!size(view.getUint32(16),view.getUint32(20)))return false;
    let data=false;
    for(let i=8;i+12<=bytes.length;){
      const length=view.getUint32(i),type=view.getUint32(i+4);i+=length+12;if(i>bytes.length)return false;
      if(type===0x49444154&&length)data=true;
      if(type===0x49454e44)return length===0&&data&&i===bytes.length;
    }
  }
  if(mime==='image/jpeg'&&bytes.length>=12&&bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217){
    let dimensions=false;
    for(let i=2;i+4<=bytes.length;){
      if(bytes[i++]!==255)return false;
      while(bytes[i]===255)i++;
      const type=bytes[i++];if(i+2>bytes.length)return false;
      const length=view.getUint16(i);if(length<2||i+length>bytes.length)return false;
      if([192,193,194].includes(type)){if(length<8||!size(view.getUint16(i+5),view.getUint16(i+3)))return false;dimensions=true;}
      if(type===218)return dimensions&&i+length<bytes.length-2;
      i+=length;
    }
  }
  return false;
}
