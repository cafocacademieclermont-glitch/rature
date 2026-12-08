import type {LocalDetection} from './localDetection.ts';
export type PositionedLine={text:string;x:number;y:number;right:number};
export function rosterDetections(pages:PositionedLine[][]):LocalDetection[]{
 const result:LocalDetection[]=[];
 const roster=pages.some(p=>/liste\s+(?:des|de)\s+(?:participants|stagiaires|inscrits)|liste\s+nominative/iu.test(p.map(l=>l.text).join(' ')));
 if(!roster)return result;
 const header=pages.flat().find(l=>/^(?:stagiaires|participants|nom et prénom)$/iu.test(l.text.trim()));
 if(!header)return result;
 const add=(text:string,type:string)=>{if(text.trim().length>1)result.push({text:text.trim(),type});};
 for(const page of pages){
   const rows=page.filter(l=>/^\s*\d{1,4}\s*[-–.]\s*/u.test(l.text)&&l.x<=header.right+10).sort((a,b)=>a.y-b.y);
   for(const [i,row] of rows.entries()){
     const next=rows[i+1]?.y??Infinity;
     const identity=row.text.replace(/^\s*\d{1,4}\s*[-–.]\s*/u,'').trim();
     if(identity){
       add(identity,'PER');
       for(const token of identity.split(/\s+/u)){
         if(/^[\p{Lu}\p{M}]+(?:[-'’][\p{Lu}\p{M}]+)*$/u.test(token))add(token,'NOM_PERSONNE');
         else if(/^\p{Lu}[\p{Ll}\p{M}]+(?:[-'’]\p{Lu}[\p{Ll}\p{M}]+)*$/u.test(token))add(token,'PRENOM_PERSONNE');
       }
     }
     // Restrict continuation lines to the same left-aligned column.
     for(const line of page.filter(l=>l.y>row.y+2&&l.y<next-2&&Math.abs(l.x-row.x)<12)){
       if(/^[\p{Lu}\p{M}\d][\p{Lu}\p{M}\d\s'’.-]+$/u.test(line.text.trim()))add(line.text,'NOM_SOCIETE');
     }
   }
 }
 return result;
}
