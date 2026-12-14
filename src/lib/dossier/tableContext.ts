import type {LocalDetection} from './localDetection.ts';
export function headerType(s:string):string|undefined{
 const t=s.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 if(/^(?:nom(?: de famille| d'usage| de naissance)?|surname|last name)$/.test(t))return 'NOM_PERSONNE';
 if(/^(?:prenom(?:s)?|first name)$/.test(t))return 'PRENOM_PERSONNE';
 if(/^(?:nom et prenom|prenom et nom|identite|nom a afficher|nom complet|display name|full name)$/.test(t))return 'PER';
 if(/^(?:email|e-mail|courriel|adresse mail|adresse e-mail(?: principale| secondaire)?)$/.test(t))return 'EMAIL';
 if(/^(?:telephone|tel\.?(?: professionnel| personnel)?|mobile|portable)$/.test(t))return 'PHONE';
 if(/^(?:matricule|identifiant(?: utilisateur)?|numero de dossier)$/.test(t))return 'REFERENCE';
 if(/^(?:adresse(?: postale)?|domicile)$/.test(t))return 'ADDRESS';
 return undefined;
}
export function tableDetections(rows:string[][]):LocalDetection[]{
 const headers=rows[0]??[];const out:LocalDetection[]=[];
 for(const row of rows.slice(1))for(const [i,value] of row.entries()){
  const type=headerType(headers[i]??'');const text=value.trim();
  if(type&&text.length>1)out.push({text,type});
 }
 return out;
}
export function csvRows(text:string):string[][]{
 const first=text.split(/\r?\n/u)[0]??'';
 const sep=[';',',','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];
 if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
 else if(!quoted&&c===sep){row.push(field);field='';}
 else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field='';}
 else field+=c;}
 if(quoted)return [];
 if(field||row.length){row.push(field);rows.push(row);}
 return rows;
}
