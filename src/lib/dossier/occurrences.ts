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

 // Conservative phrase evidence: never exempt a whole identity or a standalone cell.
export function contextualSpans(line:string,terms:string[]|RegExp|null):MaskSpan[]{
 return occurrenceSpans(line,terms).filter(span=>{
  const word=line.slice(span.start,span.start+span.length);
  const before=line.slice(0,span.start),after=line.slice(span.start+span.length);
  if(/(?:\bM(?:me|lle)?\.?|\bnom|\bprénom|\bidentité)\s*:?\s*$/iu.test(before))return true;
  if(/[\t;|]/u.test(line))return true;
  if(/^(?:la|le|les|de|du|des)$/u.test(word)&&/^\s+(?:formation|formations|document|documents|service|services|compétences|projet|projets|travail|remboursement|conditions|procédure|procédures)\b/u.test(after))return false;
  return true;
 });
}
