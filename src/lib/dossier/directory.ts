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
  if(nearby){result.push({text:t,type:'PER'});for(const token of t.split(/\s+/u))if(/^\p{Lu}[\p{Lu}\p{M}'’‑-]+$/u.test(token))result.push({text:token,type:'NOM_PERSONNE'});}
 }
 return result;
}
export function directoryTextDetections(pages:string[]):LocalDetection[]{
 if(!pages.some(p=>directoryHeading.test(p)))return [];
 const result:LocalDetection[]=[];
 for(const page of pages){
  const lines=page.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean);
  for(const [i,t] of lines.entries())if(candidate(t)&&[lines[i-1],lines[i+1]].some(s=>s&&role.test(s))){result.push({text:t,type:'PER'});for(const token of t.split(/\s+/u))if(/^\p{Lu}[\p{Lu}\p{M}'’‑-]+$/u.test(token))result.push({text:token,type:'NOM_PERSONNE'});}
 }
 return result;
}

// Exact generic structural labels only; never exempt a line containing a name or place.
export function directoryStructuralLines(pages:string[]):string[]{
 if(!pages.some(p=>directoryHeading.test(p)))return [];
 const generic=/^(?:organigramme|annuaire|direction(?: générale| administrative| technique)?|directeur(?: général| administratif| technique)?|directrice(?: générale| administrative| technique)?|responsable(?: technique| administratif| pédagogique| financière?)?|secrétariat|secrétaire|administration|service(?: administratif| financier| technique| informatique| pédagogique| juridique| communication| ressources humaines)|ressources humaines|comptabilité|gestionnaire|enseignant(?:e)?|professeur|assistant(?:e)?(?: administratif| administrative)?|agent(?: administratif| technique)?|chef(?:fe)? de service|équipe pédagogique|pôle(?: administratif| technique| financier)|accueil|communication|logistique|maintenance|finances|service des ressources humaines|service de communication|direction des ressources humaines|direction financière|direction informatique|service comptabilité|secrétariat général|gestion administrative|mathématiques|physique[- /]chimie|chimie|anglais|espagnol|allemand|svt|sciences de la vie et de la terre|histoire[- ]géographie|éducation physique et sportive|agent polyvalent|cuisinier|chef cuisinier|cheffe cuisinière|cpe|conseiller principal d’éducation|éducation musicale|arts plastiques|vie scolaire)$/iu;
 return pages.flatMap(p=>p.split(/\r?\n|\t| {2,}/u)).map(s=>s.trim()).filter(s=>generic.test(s));
}
export function directoryStructuralCandidate(term:string,pages:string[]):boolean{
 const safe=directoryStructuralLines(pages);
 const norm=(s:string)=>s.trim().normalize('NFC').toLocaleLowerCase('fr');
 const t=norm(term);
 if(!t||!safe.some(s=>norm(s)===t))return false;
 const lines=pages.flatMap(p=>p.split(/\r?\n|\t| {2,}/u));
 return lines.filter(s=>norm(s).includes(t)).every(s=>safe.some(v=>norm(v)===norm(s)));
}
export function directoryExportTooEmpty(original:string,remaining:string):boolean{
 const count=(s:string)=>(s.match(/[\p{L}\p{N}]/gu)??[]).length;
 return count(original)>=40&&count(remaining)<Math.max(20,count(original)*0.2);
}
