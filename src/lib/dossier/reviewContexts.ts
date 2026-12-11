import {termPattern} from './terms.ts';
export function reviewContexts(pages:string[],term:string):string[]{
 const pattern=termPattern([term]);if(!pattern)return [];
 return pages.flatMap((page,i)=>page.split(/\r?\n/u).filter(line=>{pattern.lastIndex=0;return pattern.test(line);}).map(line=>`Page/bloc ${i+1} : ${line}`));
}
export function selectedForFile(terms:string[],excluded:string[]):string[]{
 return terms.filter(t=>!excluded.includes(t));
}
