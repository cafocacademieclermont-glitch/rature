import type {LocalDetection} from './localDetection.ts';
// Additive rules run on every document, regardless of its inferred kind.
export function universalDetections(pages:string[]):LocalDetection[]{
 const found:LocalDetection[]=[];
 const add=(text:string,type:string)=>{const t=text.trim();if(t.length>1)found.push({text:t,type});};
 const person=/^[\p{L}\p{M}][\p{L}\p{M} '’‑-]{1,100}$/u;
 const label=/^(?:nom(?: et prénom)?|prénom|titulaire(?: du billet)?|nom du titulaire|nom du participant|nom du bénéficiaire|participant|bénéficiaire|acheteur|signataire|contact|destinataire|expéditeur|attendee|ticket holder|first name|last name|full name)$/iu;
 for(const page of pages){
  for(const m of page.matchAll(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu))add(m[0],'EMAIL');
  for(const m of page.matchAll(/(?<![A-Z0-9])[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}(?![A-Z0-9])/gu)){
   const v=m[0].replace(/ /g,'');if(v.length>=15&&v.length<=34&&/\d{4}/.test(v))add(m[0],'BANK_ACCOUNT');
  }
  for(const m of page.matchAll(/(?<![\p{L}\p{N}])\d{1,4}(?:\s*(?:bis|ter))?[ \t]+(?:rue|avenue|boulevard|allée|impasse|chemin|place|route|quai|passage)[ \t]+[^\r\n,;]{2,100}/giu))add(m[0],'ADDRESS');
  for(const m of page.matchAll(/^\s*\d{5}[ \t]+[\p{L}\p{M}][\p{L}\p{M} '’‑-]{1,70}[ \t]*$/gmu))add(m[0],'ADDRESS');
  for(const m of page.matchAll(/(?<![\p{L}\p{N}])(?:0?[1-9]|[12]\d|3[01])([/.-])(?:0?[1-9]|1[0-2])\1(?:19|20)\d{2}(?![\p{L}\p{N}])/gu))add(m[0],'DATE');
  for(const m of page.matchAll(/(?<![\p{L}\p{N}])(?:0?[1-9]|[12]\d|3[01])\s+(?:janv|févr|fevr|avr|juil|sept|oct|nov|déc|dec)\.?\s+(?:19|20)\d{2}(?![\p{L}\p{N}])/giu))add(m[0],'DATE');
  for(const m of page.matchAll(/(?<![\d:])(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?![\d:])/gu))add(m[0],'DATE');
  for(const m of page.matchAll(/^([\p{Lu}][\p{L}\p{M}'’‑-]*(?:[ \t]+[\p{Lu}][\p{L}\p{M}'’‑-]*){0,5})[ \t]+\d{5}[ \t]*$/gmu))add(m[0],'ADDRESS');
  const lines=page.split(/\r?\n/u);
  for(let i=0;i<lines.length;i++){
   const line=lines[i].trim();
   const field=line.match(/^([^:：]{1,60})\s*[:：]\s*(.*)$/u);
   if(field&&label.test(field[1].trim())){
    const value=field[2].trim()||lines[i+1]?.trim()||'';
    const name=value.replace(/\s*<[^>]+>\s*$/u,'').trim();
    if(person.test(name))add(name,'PER');
   }else if(label.test(line)){
    const value=lines[i+1]?.trim()||'';
    if(person.test(value)&&!label.test(value))add(value,'PER');
   }
   const mail=line.match(/^(?:de|from|à|to|cc|cci|bcc)\s*:\s*([^<>]+?)\s*<[^>]+>/iu);
   if(mail&&person.test(mail[1].trim()))add(mail[1],'PER');
   const ref=line.match(/^(?:référence(?: de réservation)?|numéro (?:de billet|de commande|de dossier|client|de réservation)|booking reference|ticket number|siret|siren|iban|bic|matricule)\s*[:：]\s*([A-Z0-9][A-Z0-9 .-]{3,50})$/iu);
   if(ref&&/\d/.test(ref[1]))add(ref[1],/^(?:iban|bic)$/iu.test(line.split(/[:：]/u)[0].trim())?'BANK_ACCOUNT':'REFERENCE');
  }
 }
 return found;
}
// Only use header evidence in CVs; do not treat arbitrary first lines as names.
export function cvHeaderDetections(pages:string[]):LocalDetection[]{
 const lines=(pages[0]??'').split(/\r?\n/u).map(s=>s.trim()).filter(Boolean).slice(0,8);
 const title=/^(?:cv|curriculum vitae|profil|compétences|formation|expérience(?:s)?(?: professionnelle(?:s)?)?|contact|langues|objectif|résumé|parcours professionnel)$/iu;
 const job=/\b(?:formateur|formatrice|ingénieur|ingénieure|technicien|technicienne|assistant|assistante|directeur|directrice|développeur|développeuse|consultant|consultante|responsable|chef|agent|étudiant|étudiante|commercial|comptable|enseignant|enseignante)\b/iu;
 const candidate=lines.find(s=>!title.test(s));
 if(!candidate||job.test(candidate)||!/^\p{Lu}[\p{L}\p{M}'’‑-]*(?:[ \t]+[\p{L}\p{M}'’‑-]+){0,4}$/u.test(candidate)||candidate.length<2)return [];
 const contact=lines.some(s=>/@|\b(?:tél(?:éphone)?|adresse|contact)\b|\+?\d[\d .-]{7,}/iu.test(s));
 return contact?[{text:candidate,type:'PER'}]:[];
}

