export type Profile = 'cv' | 'reinforced';
const professional = new Set(['DATE','R-DATE','NOM_SOCIETE','ORG','VILLE','LOC','COUNTRY','STATE','JOBAREA','JOBTITLE','JOBTYPE','AMOUNT','CURRENCY']);
export function defaultMask(profile:Profile, types:readonly string[]):boolean {
  return profile==='reinforced'||types.some(t=>!professional.has(t));
}
export function categoryLabel(type:string):string {
  const labels:Record<string,string>={DATE:'Dates générales', 'R-DATE':'Dates générales', DOB:'Date de naissance', AGE:'Âge', NOM_SOCIETE:'Employeurs et organismes', ORG:'Employeurs et organismes', VILLE:'Villes et lieux', LOC:'Villes et lieux', COUNTRY:'Pays', STATE:'Régions', NOM_PERSONNE:'Noms', PRENOM_PERSONNE:'Prénoms', PER:'Personnes', EMAIL:'Courriels', 'R-EMAIL':'Courriels', TELEPHONE:'Téléphones', URL:'Adresses web', 'R-URL':'Adresses web', NOM_VOIE:'Rues', NUMERO_VOIE:'Numéros de rue', CODE_POSTAL:'Codes postaux', JOBTITLE:'Intitulés de poste', JOBAREA:'Secteurs professionnels', JOBTYPE:'Types de poste', ADDRESS:'Adresses complètes', BANK_ACCOUNT:'Coordonnées bancaires', REFERENCE:'Références administratives', MANUAL:'Ajouts manuels'};
  return labels[type]??type;
}
