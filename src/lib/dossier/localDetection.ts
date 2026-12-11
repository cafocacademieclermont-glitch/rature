export type LocalDetection={text:string;type:string};
const nameWord=String.raw`[\p{L}\p{M}]+(?:[-‐‑'’][\p{L}\p{M}]+)*`;
const numberedName=new RegExp('^\\s*\\d{1,4}\\s*[-–.]\\s*('+nameWord+'(?: +'+nameWord+'){1,5})\\s*$','u');
const surname=/^[\p{Lu}\p{M}]+(?:[-‐‑'’][\p{Lu}\p{M}]+)*$/u;
const given=/^\p{Lu}[\p{Ll}\p{M}]+(?:[-‐‑'’]\p{Lu}[\p{Ll}\p{M}]+)*$/u;
export function localDetections(pages:string[]):LocalDetection[]{
  const result:LocalDetection[]=[];
  const add=(text:string,type:string)=>{if(text.trim().length>1)result.push({text:text.trim(),type});};
  const all=pages.join('\n');
  const roster=/\b(?:liste\s+(?:des|de)\s+(?:participants|stagiaires|inscrits)|liste\s+nominative)\b/iu.test(all);
  for(const page of pages){
    for(const m of page.matchAll(/(?<![\p{L}\p{N}])(?:\+\d{1,3}[ .-]?(?:\(\d{1,4}\)|\d{1,4})(?:[ .-]?\d{1,4}){2,5}|0[1-9](?:[ .-]?\d{2}){4})(?![\p{L}\p{N}])/gu)){
      const digits=m[0].replace(/\D/g,'');
      if(digits.length>=9&&digits.length<=15)add(m[0],'TELEPHONE');
    }
    for(const raw of page.split(/\r?\n|\t| {2,}/u)){
      const line=raw.trim();
      if(roster){
        const m=line.match(numberedName);
        if(m){
          const words=m[1].split(/ +/);
          const firstGiven=words.findIndex(w=>given.test(w));
          if(firstGiven>0&&words.slice(0,firstGiven).every(w=>surname.test(w))&&words.slice(firstGiven).every(w=>given.test(w))){
            add(words.slice(0,firstGiven).join(' '),'NOM_PERSONNE');
            add(words.slice(firstGiven).join(' '),'PRENOM_PERSONNE');
            add(m[1],'PER');
          }else if(words.every(w=>surname.test(w)))add(m[1],'PER');
        }
        if(/^(?:COMMUNE|COMMUNAUTÉ|COMMUNAUTE|DÉPARTEMENT|DEPARTEMENT|MAIRIE|SYNDICAT|MÉTROPOLE|METROPOLE)\s+(?:DE|DU|DES|D['’]|D['’]AGGLOMÉRATION)\b/iu.test(line))add(line,'NOM_SOCIETE');
      }
      for(const m of line.matchAll(/(?:^|[\s/])(?:M\.|Mme|Mlle|Monsieur|Madame)\s+((?:(?:de|du|des)\s+)?\p{Lu}[\p{L}\p{M}'’‑-]*(?:[ \t]+(?:(?:de|du|des)\s+)?\p{Lu}[\p{L}\p{M}'’‑-]*){0,3})(?=\s*(?:[-–—/,:;()]|$))/gu)){
        add(m[1],'PER');
      }
      for(const m of line.matchAll(/\b(?:chevalier|docteur|professeur|monsieur|madame)\s+((?:de\s+|du\s+|des\s+)?\p{Lu}[\p{Ll}\p{M}]+(?:[-‐‑'’]\p{Lu}[\p{Ll}\p{M}]+)*)/giu)){
        // The title is context; only the following proper name is selected.
        if(/^(?:(?:de|du|des)\s+)?\p{Lu}/u.test(m[1]))add(m[1],'NOM_PERSONNE');
      }
    }
  }
  return result;
}
export function ambiguousTerm(text:string,types:readonly string[]):boolean{
  return /^[\p{L}\p{M}]{1,2}$/u.test(text)&&types.some(t=>['NOM_PERSONNE','PRENOM_PERSONNE','PER'].includes(t));
}
