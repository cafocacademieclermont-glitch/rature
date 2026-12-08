import type {LocalDetection} from './localDetection.ts';
import type {PositionedLine} from './roster.ts';
export const directoryHeading=/\b(?:organigramme|annuaire|trombinoscope|liste (?:du personnel|des agents|des enseignants|des collaborateurs)|équipe pédagogique)\b/iu;
const role=/^(?:direct(?:eur|rice|ion)|responsable|chef(?:fe)?|adjoint(?:e)?|enseignant(?:e)?|professeur|secrétaire|assistant(?:e)?|agent|gestionnaire|coordinateur|coordinatrice|référent(?:e)?|technicien(?:ne)?|comptable|infirmier(?:ère)?|principal(?:e)?)(?:\s|$)/iu;
const name=/^(?:(?:M\.|Mme|Monsieur|Madame)\s+)?\p{Lu}[\p{L}\p{M}'’‑-]*(?:[ \t]+\p{Lu}[\p{L}\p{M}'’‑-]*){1,4}$/u;
function candidate(s:string){return name.test(s)&&!role.test(s)&&!directoryHeading.test(s)&&!/^(?:Service|Pôle|Pole|Département|Division|Équipe|Equipe|Bureau|Ressources|Administration|Direction|École|Ecole)\b/iu.test(s);}
export function directoryDetections(pages:PositionedLine[][]):LocalDetection[]{
 if(!pages.some(p=>p.some(l=>directoryHeading.test(l.text))))return [];
 const result:LocalDetection[]=[];
 for(const page of pages)for(const line of page){
  const t=line.text.trim();
  if(!candidate(t))continue;
  const nearby=page.some(other=>other!==line&&role.test(other.text.trim())&&Math.abs(other.y-line.y)<=55&&Math.min(other.right,line.right)-Math.max(other.x,line.x)>=0);
  if(nearby)result.push({text:t,type:'PER'});
 }
 return result;
}
export function directoryTextDetections(pages:string[]):LocalDetection[]{
 if(!pages.some(p=>directoryHeading.test(p)))return [];
 const result:LocalDetection[]=[];
 for(const page of pages){
  const lines=page.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean);
  for(const [i,t] of lines.entries())if(candidate(t)&&[lines[i-1],lines[i+1]].some(s=>s&&role.test(s)))result.push({text:t,type:'PER'});
 }
 return result;
}
