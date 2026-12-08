const word = /[\p{L}\p{M}\p{N}_]/u;
export function termPattern(terms:string[]):RegExp|null {
  const pattern=[...new Set(terms.map(s=>s.trim()).filter(s=>s.length>1))].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')).join('|');
  return pattern?new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:'+pattern+')(?![\\p{L}\\p{M}\\p{N}_])','giu'):null;
}
export function completeDetectedWords(text:string,start:number,end:number):string {
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||start>=end)return '';
  while(start>0&&word.test(text[start-1])&&word.test(text[start]))start--;
  while(end<text.length&&word.test(text[end-1])&&word.test(text[end]))end++;
  return text.slice(start,end).trim();
}
