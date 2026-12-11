import {termPattern} from './terms.ts';
export type MaskSpan={start:number;length:number};
export function occurrenceSpans(line:string,terms:string[]|RegExp|null):MaskSpan[]{
 const pattern=Array.isArray(terms)?termPattern(terms):terms;
 return [...(pattern?line.matchAll(pattern):[])].map(m=>({start:m.index??0,length:m[0].length}));
}
export function applySpans(line:string,spans:MaskSpan[]):string{
 let result=line;
 for(const span of [...spans].sort((a,b)=>b.start-a.start))result=result.slice(0,span.start)+'[MASQUÉ]'+result.slice(span.start+span.length);
 return result;
}

