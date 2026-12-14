import type {OcrPage} from './ocr.ts';
import {ocrBoxes} from './ocrGeometry.ts';
// Reconstruct recognized text on a blank canvas. Never copy source pixels.
export async function reconstructOcr(page:OcrPage,width:number,height:number,terms:string[]):Promise<Uint8Array>{
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>40000000)throw new Error('Dimensions OCR invalides');
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Canvas indisponible');
 ctx.fillStyle='white';ctx.fillRect(0,0,width,height);
 const boxes=ocrBoxes(page,terms);
 for(const w of page.lines.flat()){
  const b=w.bbox;
  if(![b.x0,b.y0,b.x1,b.y1].every(Number.isFinite)||b.x0<0||b.y0<0||b.x1>width||b.y1>height||b.x1<=b.x0||b.y1<=b.y0)throw new Error('Coordonnées OCR invalides');
  ctx.fillStyle='black';
  if(w.confidence<60||boxes.some(x=>x.x0<b.x1&&x.x1>b.x0&&x.y0<b.y1&&x.y1>b.y0)){ctx.fillRect(b.x0,b.y0,b.x1-b.x0,b.y1-b.y0);continue;}
  ctx.font=`${Math.max(1,(b.y1-b.y0)*0.85)}px sans-serif`;ctx.textBaseline='bottom';ctx.fillText(w.text,b.x0,b.y1,b.x1-b.x0);
 }
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Encodage impossible')),'image/png'));
 return new Uint8Array(await blob.arrayBuffer());
}
