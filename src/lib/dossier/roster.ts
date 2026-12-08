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

// Conservative evidence: a complete generic occupational label in a known professional column.
export function professionalLines(pages:PositionedLine[][]):string[]{
 const all=pages.flat();
 if(!all.some(l=>/liste\s+(?:des|de)\s+(?:participants|stagiaires|inscrits)|liste\s+nominative/iu.test(l.text)))return [];
 const job=all.find(l=>/^famille professionnelle$/iu.test(l.text.trim()));
 const grade=all.find(l=>/^grade$/iu.test(l.text.trim()));
 const date=all.find(l=>/^date entrée fpt$/iu.test(l.text.trim()));
 if(!job||!grade||!date||!(job.x<grade.x&&grade.x<date.x))return [];
 const generic=/^(?:agent|rédacteur|redacteur|adjoint administratif|technicien|secrétaire|secretaire|attaché|assistant administratif|assistante administrative|éducation et animation|education et animation)(?:\s+(?:principal(?:e)?(?:\s+de)?\s+[12](?:ère|ere|ème|eme)\s+classe|de\s+gestion administrative|rh et communication))?$/iu;
 return all.filter(l=>l.x>=job.x-45&&l.right<date.x-10&&generic.test(l.text.trim())).map(l=>l.text.trim());
}
export function confirmedProfessionalCandidate(term:string,lines:string[],safeLines:string[]):boolean{
 if(!safeLines.length)return false;
 const norm=(s:string)=>s.trim().normalize('NFC').toLocaleLowerCase('fr');
 const candidate=norm(term);
 if(!candidate)return false;
 // Every occurrence must be a complete known professional line. No global name allowlist.
 const occurrences=lines.filter(l=>norm(l).includes(candidate));
 return occurrences.length>0&&occurrences.every(l=>safeLines.some(s=>norm(s)===norm(l)));
}
