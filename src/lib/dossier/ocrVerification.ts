import {recognizePage,type OcrPage} from './ocr.ts';
import {redactRaster} from './ocrRaster.ts';
import {termPattern} from './terms.ts';
import {socialUrls} from './sources.ts';

// Experimental: residual recognition is an additional check, not proof of anonymity.
export async function verifiedRaster(png:Uint8Array,page:OcrPage,terms:string[]):Promise<Uint8Array>{
 const all=[...terms,...socialUrls(page.text)];
 const pattern=termPattern(all);
 const result=await redactRaster(png,page,all);
 const after=await recognizePage(result);
 const residual=[after.text,after.lines.flat().map(w=>w.text).join(' ')];
 if(residual.some(t=>{if(socialUrls(t).length)return true; if(!pattern)return false;pattern.lastIndex=0;return pattern.test(t);}))throw new Error('Donnée OCR résiduelle : export bloqué');
 return result;
}
