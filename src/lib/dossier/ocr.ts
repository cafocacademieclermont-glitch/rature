// Local recognition; only model assets are fetched, never document bytes.
import {createWorker} from 'tesseract.js';
export async function recognizePage(png:Uint8Array):Promise<string>{
 const worker=await createWorker('fra+eng');
 try{
  const result=await worker.recognize(new Blob([new Uint8Array(png)],{type:'image/png'}));
  const text=result.data.text.trim();
  if(!text||result.data.confidence<60)throw new Error('OCR insuffisant : export bloqué');
  return text;
 }finally{await worker.terminate();}
}
