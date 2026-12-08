import {test,expect} from 'bun:test';
import {writeZip,readZip,safePath} from '../src/lib/dossier/zip.ts';
import {exportDossier,masker} from '../src/lib/dossier/sources.ts';
import {completeDetectedWords} from '../src/lib/dossier/terms.ts';
import {localDetections,ambiguousTerm} from '../src/lib/dossier/localDetection.ts';
const enc=new TextEncoder(),dec=new TextDecoder();
test('ZIP UTF-8 : arborescence et contenu',async()=>{
 const entries=[{name:'Dossier/Étage/Document_001.docx',data:enc.encode('abc')},{name:'Dossier/Document_002.xlsx',data:enc.encode('xyz')}];
 const result=await readZip(writeZip(entries));
 expect(result.map(e=>e.name)).toEqual(entries.map(e=>e.name));
 expect(result.map(e=>dec.decode(e.data))).toEqual(['abc','xyz']);
});
test('refus des chemins dangereux et doublons',()=>{
 expect(()=>safePath('../secret')).toThrow();
 expect(()=>writeZip([{name:'a.pdf',data:enc.encode('a')},{name:'A.pdf',data:enc.encode('b')}])).toThrow();
});
test('masquage commun et caractères spéciaux',()=>{
 expect(masker(['Jean Dupont','a+b@exemple.fr'])('JEAN  DUPONT / a+b@exemple.fr')).toBe('[MASQUÉ] / [MASQUÉ]');
});
test('export mixte : structure conservée et noms neutres',async()=>{
 const sources=['Nom/Administratif/CV.docx','Nom/Administratif/Suivi.xlsx','Nom/Annexes/Piece.pdf'].map(path=>({path,text:[],export:async(terms:string[])=>enc.encode(masker(terms)('Jean Dupont'))}));
 const result=await readZip(await exportDossier(sources,['Jean Dupont'],false));
 expect(result.map(e=>e.name)).toEqual(['Répertoire_001/Répertoire_002/Document_001.docx','Répertoire_001/Répertoire_002/Document_002.xlsx','Répertoire_001/Répertoire_003/Document_003.pdf']);
 expect(result.every(e=>dec.decode(e.data)==='[MASQUÉ]')).toBe(true);
 const kept=await readZip(await exportDossier(sources,[],true));
 expect(kept[0].name).toBe('Nom/Administratif/Document_001.docx');
});

test('un nom de répertoire sensible est neutralisé même si conservation activée',async()=>{
 const sources=[{path:'Jean Dupont/Administratif/CV.docx',text:[],export:async()=>enc.encode('ok')}];
 const result=await readZip(await exportDossier(sources,['Jean Dupont'],true));
 expect(result[0].name).toBe('Répertoire_001/Administratif/Document_001.docx');
});
test('archive corrompue et tronquée rejetée',async()=>{
 const bytes=writeZip([{name:'test.txt',data:enc.encode('secret')}]);
 const bad=bytes.slice(); bad[30+'test.txt'.length]^=1;
 await expect(readZip(bad)).rejects.toThrow();
 await expect(readZip(bytes.slice(0,bytes.length-5))).rejects.toThrow();
});
test('dossier de 60 pièces dans 6 sous-répertoires',async()=>{
 const sources=Array.from({length:60},(_,i)=>({path:`Dossier/Groupe_${i%6}/Fichier_${i}.csv`,text:[],export:async(terms:string[])=>enc.encode(masker(terms)('Jean Dupont,42'))}));
 const result=await readZip(await exportDossier(sources,['Jean Dupont'],false));
 expect(result.length).toBe(60);
 expect(new Set(result.map(e=>e.name)).size).toBe(60);
 expect(result.every(e=>dec.decode(e.data)==='[MASQUÉ],42')).toBe(true);
});

test('fragments fictifs : limites Unicode et reconstruction locale',()=>{
 expect(completeDetectedWords('Lieu : Valdorine',12,16)).toBe('Valdorine');
 expect(masker(['re','Élo','Valdorine'])('cadre directeur préÉlo Valdorine re')).toBe('cadre directeur préÉlo [MASQUÉ] [MASQUÉ]');
});

test('liste nominative synthétique et téléphone complet',()=>{
 const found=localDetections(['LISTE DES PARTICIPANTS\n1 - VALLORIN-DESMETS Élodie\nCOMMUNE DE VALDORINE\n2 - FICTON Marc\n+32 2 123 45 67']);
 expect(found).toContainEqual({text:'VALLORIN-DESMETS',type:'NOM_PERSONNE'});
 expect(found).toContainEqual({text:'Élodie',type:'PRENOM_PERSONNE'});
 expect(found).toContainEqual({text:'COMMUNE DE VALDORINE',type:'NOM_SOCIETE'});
 expect(found).toContainEqual({text:'+32 2 123 45 67',type:'TELEPHONE'});
 expect(completeDetectedWords('Valdorine-sur-Lune',3,7)).toBe('Valdorine-sur-Lune');
 expect(ambiguousTerm('re',['PRENOM_PERSONNE'])).toBe(true);
 expect(localDetections(['1 - DIRECTEUR Technique'])).toEqual([]);
});
