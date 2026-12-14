import {verifiedRaster} from './ocrVerification.ts';
import {rasterPdf} from './ocrPdf.ts';
import type {OcrPage} from './ocr.ts';
export type RasterInput={png:Uint8Array;ocr:OcrPage;width:number;height:number};
// Experimental pipeline; caller must independently validate non-text content.
export async function buildOcrPreview(pages:RasterInput[],terms:string[]):Promise<Uint8Array>{
 if(!pages.length)throw new Error('Aucune page OCR');
 const sanitized=[];
 for(const page of pages){
  const png=await verifiedRaster(page.png,page.ocr,terms);
  sanitized.push({png,width:page.width,height:page.height});
 }
 return rasterPdf(sanitized);
}
