import {ocrBoxes} from './ocrGeometry.ts';
import type {OcrPage} from './ocr.ts';

// Produce new pixels, never a visual overlay on the original PDF.
export async function redactRaster(png:Uint8Array,page:OcrPage,terms:string[]):Promise<Uint8Array>{
 const bitmap=await createImageBitmap(new Blob([new Uint8Array(png)],{type:'image/png'}));
 try{
  const canvas=document.createElement('canvas');
  canvas.width=bitmap.width;canvas.height=bitmap.height;
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw new Error('Canvas indisponible');
  ctx.drawImage(bitmap,0,0);
  ctx.fillStyle='#000';
  for(const b of ocrBoxes(page,terms)){
   if(![b.x0,b.y0,b.x1,b.y1].every(Number.isFinite)||b.x0<0||b.y0<0||b.x1>canvas.width||b.y1>canvas.height||b.x1<=b.x0||b.y1<=b.y0)throw new Error('Coordonnées OCR invalides');
   const x=Math.max(0,Math.floor(b.x0)-3),y=Math.max(0,Math.floor(b.y0)-3);
   const right=Math.min(canvas.width,Math.ceil(b.x1)+3),bottom=Math.min(canvas.height,Math.ceil(b.y1)+3);
   ctx.fillRect(x,y,right-x,bottom-y);
   const pixels=ctx.getImageData(x,y,right-x,bottom-y).data;
   for(let i=0;i<pixels.length;i+=4)if(pixels[i]||pixels[i+1]||pixels[i+2]||pixels[i+3]!==255)throw new Error('Caviardage pixel incomplet');
  }
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Encodage PNG impossible')),'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
 }finally{bitmap.close();}
}
