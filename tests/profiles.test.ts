import { describe, expect, test } from 'bun:test';
import { defaultMask, categoryLabel } from '../src/lib/dossier/profiles.ts';

describe('Profils de traitement',()=>{
  test('CV : conserve les catégories professionnelles',()=>{
    for(const type of ['DATE','R-DATE','NOM_SOCIETE','ORG','VILLE','LOC','COUNTRY','STATE','JOBTITLE','JOBAREA','JOBTYPE']){
      expect(defaultMask('cv',[type])).toBe(false);
    }
  });
  test('CV : masque les identifiants directs et les catégories inconnues',()=>{
    for(const type of ['NOM_PERSONNE','PRENOM_PERSONNE','PER','DOB','AGE','EMAIL','R-EMAIL','TELEPHONE','URL','R-URL','NOM_VOIE','NUMERO_VOIE','CODE_POSTAL','MANUAL','UNKNOWN']){
      expect(defaultMask('cv',[type])).toBe(true);
    }
  });
  test('Une classification sensible prime sur une classification professionnelle',()=>{
    expect(defaultMask('cv',['ORG','NOM_PERSONNE'])).toBe(true);
    expect(defaultMask('cv',['DATE','DOB'])).toBe(true);
  });
  test('Renforcé : toutes les catégories sont présélectionnées',()=>{
    expect(defaultMask('reinforced',['DATE'])).toBe(true);
    expect(defaultMask('reinforced',['ORG'])).toBe(true);
    expect(defaultMask('reinforced',['EMAIL'])).toBe(true);
  });
  test('Les catégories équivalentes ont un libellé commun',()=>{
    expect(categoryLabel('ORG')).toBe(categoryLabel('NOM_SOCIETE'));
    expect(categoryLabel('EMAIL')).toBe(categoryLabel('R-EMAIL'));
  });
});
