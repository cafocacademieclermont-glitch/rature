export function termPattern(terms:string[]):RegExp|null {
  const pattern=[...new Set(terms.map(s=>s.trim()).filter(s=>s.length>1))].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')).join('|');
  return pattern?new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:'+pattern+')(?![\\p{L}\\p{M}\\p{N}_])','giu'):null;
}
export function completeDetectedWords(text:string,start:number,end:number):string {
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||start>=end)return '';
  const compound=/[\p{L}\p{M}\p{N}_]+(?:[-‐‑'’][\p{L}\p{M}\p{N}_]+)*/gu;
  for(const m of text.matchAll(compound)){
    const a=m.index??0,b=a+m[0].length;
    if(a<start&&start<b)start=a;
    if(a<end&&end<b)end=b;
  }
  return text.slice(start,end).trim();
}

 // Only reject a known grammatical fragment in an explicit non-nominative context.
 // A matching identity elsewhere always overrides this rule.
export function isGrammaticalFragment(term:string,line:string,type:string):boolean{
 if(!['PER','PRENOM_PERSONNE','NOM_PERSONNE'].includes(type))return false;
 if(/^(?:le|la|les|de|du|des|un|une|et|ou|ne|pas)$/u.test(term)){
 const matches=[...line.matchAll(new RegExp('(?<![\\p{L}\\p{M}])'+term+'(?![\\p{L}\\p{M}])','giu'))];
 return matches.length>0&&matches.every(m=>{
 const before=line.slice(0,m.index),after=line.slice((m.index??0)+m[0].length);
 // Require lowercase occurrence and an ordinary lowercase following word.
 return m[0]===term&&/\s+\p{Ll}{2,}/u.test(after.slice(0,40))&&/^\s+\p{Ll}{2,}/u.test(after)&&!/(?:\bM(?:me|lle)?\.?|\bnom|\bprénom|\bidentité)\s*:?\s*$/iu.test(before);
 });
 }
 if(term!=='re')return false;
 return /\bcorrectement\s+re\s*$/u.test(line.trim())||/\bcorrectement\s+re\s+réglementairement\b/u.test(line);
}
