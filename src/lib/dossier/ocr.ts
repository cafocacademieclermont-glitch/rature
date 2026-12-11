// Local recognition; only model assets are fetched, never document bytes.
import {createWorker} from 'tesseract.js';
export type OcrWord={text:string;confidence:number;bbox:{x0:number;y0:number;x1:number;y1:number}};
export type OcrPage={text:string;lines:OcrWord[][]};
export async function recognizePage(png:Uint8Array):Promise<OcrPage>{
 const worker=await createWorker('fra+eng');
 try{
  const result=await worker.recognize(new Blob([new Uint8Array(png)],{type:'image/png'}),{}, {blocks:true,text:true});
  const text=result.data.text.trim();
  const lines=(result.data.blocks??[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.map(l=>l.words.map(w=>({text:w.text,confidence:w.confidence,bbox:w.bbox}))))).filter(l=>l.length);
  if(!text||!lines.length||result.data.confidence<60)throw new Error('OCR insuffisant : export bloqué');
  return {text,lines};
 }finally{await worker.terminate();}
}
