import {directoryHeading,directoryTextDetections} from './directory.ts';
import {universalDetections,cvHeaderDetections} from './universal.ts';
import type {LocalDetection} from './localDetection.ts';
export type DocumentKind='cv'|'roster'|'administrative'|'ticket'|'email'|'finance'|'directory'|'unknown';
export function documentKind(pages:string[]):DocumentKind{
 const t=pages.join('\n').normalize('NFC');
 if(/\bliste\s+(?:des|de)\s+(?:participants|stagiaires|inscrits)\b|\bliste\s+nominative\b/iu.test(t))return 'roster';
 if(directoryHeading.test(t))return 'directory';
 const headings=[/^\s*compétences\s*$/imu,/^\s*(?:formation|formations|diplômes)\s*$/imu,/^\s*(?:expériences? professionnelles?|parcours professionnel)\s*$/imu,/^\s*langues\s*$/imu];
 if(/^\s*(?:curriculum vitae|cv)\s*$/imu.test(t)||headings.filter(r=>r.test(t)).length>=3)return 'cv';
 if(/^\s*(?:billet|confirmation de réservation|ticket|confirmation d'inscription)\b/imu.test(t))return 'ticket';
 if(/^\s*(?:de|from)\s*:/imu.test(t)&&/^\s*(?:à|to|objet|subject)\s*:/imu.test(t))return 'email';
 if(/^\s*(?:budget|facture|devis|bilan comptable)\b/imu.test(t))return 'finance';
 if(/^\s*(?:objet\s*:|rapport\b|compte rendu\b|attestation\b|convocation\b)/imu.test(t))return 'administrative';
 return 'unknown';
}
export const kindLabel:Record<DocumentKind,string>={cv:'CV',roster:'Liste nominative',administrative:'Document administratif',ticket:'Billet ou réservation',email:'Courriel',finance:'Document financier',directory:'Annuaire ou organigramme',unknown:'Type indéterminé'};
export function contextualDetections(pages:string[],kind:DocumentKind):LocalDetection[]{
 const result:LocalDetection[]=[...universalDetections(pages),...directoryTextDetections(pages),...(kind==='cv'?cvHeaderDetections(pages):[])];
 const month=String.raw`(?:janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)`;
 const day=String.raw`(?:0?[1-9]|[12]\d|3[01])(?:er)?`;
 const date=new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${day}\s+(?:au|à|et|[-–])\s+)?${day}\s+${month}(?:\s+(?:19|20)\d{2})?(?![\p{L}\p{N}])`,'giu');
 for(const page of pages){
  // Dates explicites, sans masquer les mois isolés ni les durées.
  for(const m of page.matchAll(date)){
   result.push({text:m[0],type:'DATE'});
   if(/\r|\n/u.test(m[0]))for(const part of m[0].split(/\r?\n/u))if(part.trim().length>1)result.push({text:part.trim(),type:'DATE'});
  }
  if(kind==='roster'||kind==='administrative'){
   for(const m of page.matchAll(/\b(?:[Ss]ession|[Rr]éférence|[Dd]ossier)\s*(?:n[°º]\s*|:\s*)?([A-Z0-9-]{5,})\b/gu)){
    if(/\d/.test(m[1])&&/[A-Z]/.test(m[1]))result.push({text:m[1],type:'REFERENCE'});
   }
  }
  if(kind==='cv'){
   for(const m of page.matchAll(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu))result.push({text:m[0],type:'EMAIL'});
   for(const m of page.matchAll(/^\s*(?:nom|prénom|nom et prénom)\s*:\s*([\p{L}\p{M}][\p{L}\p{M} '’‑-]*)\s*$/gimu)){
    const name=m[1].trim();if(name.length>1)result.push({text:name,type:'PER'});
   }
  }
 }
 return result;
}
export function locationVariants(pages:string[],term:string):string[]{
 const parts=term.split(/[-‐‑\s]+/u).filter(Boolean);
 if(parts.length<2)return [];
 if(parts.some(p=>! /^[\p{L}\p{N}\p{M}]+$/u.test(p)))return [];
 const escaped=parts;
 const pattern=new RegExp('(?<![\\p{L}\\p{M}\\p{N}])'+escaped.join('[-‐‑\\s]+')+'(?![\\p{L}\\p{M}\\p{N}])','giu');
 const variants=new Set<string>();
 for(const page of pages)for(const m of page.matchAll(pattern)){
  if(m[0]!==term){variants.add(m[0]);if(/\r|\n/u.test(m[0]))for(const part of m[0].split(/\r?\n/u))if(part.trim().length>1)variants.add(part.trim());}
 }
 return [...variants];
}
