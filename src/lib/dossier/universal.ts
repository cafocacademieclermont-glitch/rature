import type {LocalDetection} from './localDetection.ts';
// Additive rules run on every document, regardless of its inferred kind.
export function universalDetections(pages:string[]):LocalDetection[]{
 const found:LocalDetection[]=[];
 const add=(text:string,type:string)=>{const t=text.trim();if(t.length>1)found.push({text:t,type});};
 const person=/^[\p{L}\p{M}][\p{L}\p{M} '’‑-]{1,100}$/u;
 const label=/^(?:nom(?: et prénom)?|prénom|titulaire(?: du billet)?|participant|bénéficiaire|acheteur|signataire|contact|destinataire|expéditeur|attendee|ticket holder|first name|last name|full name)$/iu;
 for(const page of pages){
  for(const m of page.matchAll(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu))add(m[0],'EMAIL');
  for(const m of page.matchAll(/(?<![A-Z0-9])[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}(?![A-Z0-9])/gu)){
   const v=m[0].replace(/ /g,'');if(v.length>=15&&v.length<=34&&/\d{4}/.test(v))add(m[0],'BANK_ACCOUNT');
  }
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
