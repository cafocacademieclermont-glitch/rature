import type {OcrPage,OcrWord} from './ocr.ts';
import {termPattern} from './terms.ts';
export function ocrBoxes(page:OcrPage,terms:string[]):OcrWord['bbox'][]{
 const pattern=termPattern(terms);if(!pattern)return [];
 const words=page.lines.flat();
 let text='';const ranges=words.map(w=>{const start=text.length;text+=w.text+' ';return {start,end:start+w.text.length,word:w};});
 const selected=new Set<OcrWord>();
 for(const m of text.matchAll(pattern))for(const r of ranges)if(r.start<m.index+m[0].length&&r.end>m.index)selected.add(r.word);
 return [...selected].map(w=>w.bbox);
}
