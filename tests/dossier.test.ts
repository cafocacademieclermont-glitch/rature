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

import {rosterDetections} from '../src/lib/dossier/roster.ts';
test('colonnes PDF synthétiques sur quatre pages, vingt participants',()=>{
 const line=(text:string,x:number,y:number,right=x+80)=>({text,x,y,right});
 const pages=Array.from({length:4},(_,p)=>[
 ...(p===0?[line('LISTE DES PARTICIPANTS',200,10),line('Stagiaires',20,30,95)]:[]),
 ...Array.from({length:5},(_,i)=>{const n=p*5+i;return [line((n+1)+' - FICTON'+String.fromCharCode(65+n)+' Élodie',15,60+i*50,130),line('COMMUNE DE VALDORINE',15,75+i*50,140),line('DIRECTEUR',200,60+i*50),line('Comprendre et apprendre',400,75+i*50)];}).flat()
 ]);
 const found=rosterDetections(pages);
 for(let i=0;i<20;i++)expect(found).toContainEqual({text:'FICTON'+String.fromCharCode(65+i),type:'NOM_PERSONNE'});
 expect(found.some(e=>e.text==='DIRECTEUR')).toBe(false);
 expect(found).toContainEqual({text:'COMMUNE DE VALDORINE',type:'NOM_SOCIETE'});
});

import {isGrammaticalFragment} from '../src/lib/dossier/terms.ts';
test('fragment grammatical contextualisé, sans exclusion des noms courts',()=>{
 expect(isGrammaticalFragment('re','Savoir utiliser correctement re','PRENOM_PERSONNE')).toBe(true);
 expect(isGrammaticalFragment('re','Prénom : re','PRENOM_PERSONNE')).toBe(false);
 for(const name of ['Li','An','Léa','Re'])expect(isGrammaticalFragment(name,'Prénom : '+name,'PRENOM_PERSONNE')).toBe(false);
 expect(masker(['Li','An','Léa'])('Li An Léa')).toBe('[MASQUÉ] [MASQUÉ] [MASQUÉ]');
});

import {documentKind,contextualDetections,locationVariants} from '../src/lib/dossier/documentKind.ts';
test('classification indépendante dans un dossier mixte',()=>{
 const cv=['Compétences\nFormation\nExpériences professionnelles\nPrénom : Li\nli@example.invalid'];
 const roster=['LISTE DES PARTICIPANTS\nSession FICT12345'];
 expect(documentKind(cv)).toBe('cv');
 expect(documentKind(roster)).toBe('roster');
 expect(documentKind(['Objet : demande'])).toBe('administrative');
 expect(documentKind(['texte sans structure'])).toBe('unknown');
 expect(contextualDetections(cv,'cv')).toContainEqual({text:'Li',type:'PER'});
 expect(contextualDetections(roster,'roster')).toContainEqual({text:'FICT12345',type:'REFERENCE'});
 expect(masker(['Li'])('Li')).toBe('[MASQUÉ]');
});
test('variantes de lieu observées sur deux lignes',()=>{
 const variants=locationVariants(['Valdorine sur Lune\nValdorine\nsur Lune'],'Valdorine-sur-Lune');
 expect(variants).toContain('Valdorine sur Lune');
 expect(variants).toContain('Valdorine');
 expect(variants).toContain('sur Lune');
 expect(masker(variants)('Valdorine\nsur Lune')).toBe('[MASQUÉ]');
});

import {professionalLines,confirmedProfessionalCandidate} from '../src/lib/dossier/roster.ts';
test('contexte professionnel explicite et conservation des homonymes sensibles',()=>{
 const line=(text:string,x:number,right=x+40)=>({text,x,right,y:30});
 const pages=[[line('LISTE DES PARTICIPANTS',100),line('Famille professionnelle',220),line('Grade',400),line('Date entrée FPT',600),line('AGENT',200),line('RÉDACTEUR',410),line('FICTON Li',15)]];
 const safe=professionalLines(pages);
 expect(safe).toContain('AGENT');
 expect(confirmedProfessionalCandidate('AGENT',['AGENT','FICTON Li'],safe)).toBe(true);
 expect(confirmedProfessionalCandidate('AGENT',['AGENT','AGENT Li'],safe)).toBe(false);
 expect(confirmedProfessionalCandidate('Li',['FICTON Li'],safe)).toBe(false);
 expect(professionalLines([[line('AGENT',200)]])).toEqual([]);
});

test('dates rédigées en français dans les documents mixtes',()=>{
 const samples=['Objet : réunion du 7 au 9 octobre 2031','LISTE DES PARTICIPANTS\nReport du 12 au 14 février','CV\nFormation le 1er août 2028','Note libre : 23 décembre'];
 for(const [i,s] of samples.entries()){
  const expected=['7 au 9 octobre 2031','12 au 14 février','1er août 2028','23 décembre'][i];
  const found=contextualDetections([s],documentKind([s]));
  expect(found).toContainEqual({text:expected,type:'DATE'});
  expect(masker(found.map(e=>e.text))(s)).not.toContain(expected);
 }
 expect(contextualDetections(['mai prochain, 3 jours, 12 agents'],'unknown')).toEqual([]);
 expect(contextualDetections(['Report du 7 au 9\n octobre 2031'],'administrative')).toContainEqual({text:'octobre 2031',type:'DATE'});
});

import {universalDetections} from '../src/lib/dossier/universal.ts';
test('socle universel : billets, courriels, lettres et budgets fictifs',()=>{
 const samples=[
 ['Billet\nTitulaire du billet : Alix Fictor\nNuméro de billet : TEST-12345','Alix Fictor','PER'],
 ['De : Alix Fictor <alix@example.invalid>\nÀ : test@example.invalid','Alix Fictor','PER'],
 ['Lettre\nSignataire\nAlix Fictor','Alix Fictor','PER'],
 ['Budget\nSIRET : 00000000000000\nTotal : 1200 EUR','00000000000000','REFERENCE'],
 ['Texte inconnu\nalix@example.invalid','alix@example.invalid','EMAIL']
 ];
 for(const [s,value,type] of samples){
  const found=contextualDetections([s],documentKind([s]));
  expect(found).toContainEqual({text:value,type});
  expect(masker(found.map(e=>e.text))(s)).not.toContain(value);
 }
 expect(universalDetections(['Budget\nTotal : 1200 EUR'])).toEqual([]);
 expect(documentKind(['Billet\nTitulaire : Alix Fictor'])).toBe('ticket');
 expect(documentKind(['Budget prévisionnel'])).toBe('finance');
});

test('adresses, dates abrégées et identité en tête de CV fictif',()=>{
 const cv=['CV\nZéphyr\nContact : zephyr@example.invalid\n12 rue des Nuages\n12345 Valdorine\n5 janv. 2031\n02/03/2031'];
 const found=contextualDetections(cv,documentKind(cv));
 for(const [text,type] of [['Zéphyr','PER'],['12 rue des Nuages','ADDRESS'],['12345 Valdorine','ADDRESS'],['5 janv. 2031','DATE'],['02/03/2031','DATE']]){
  expect(found).toContainEqual({text,type});
  expect(masker(found.map(e=>e.text))(cv[0])).not.toContain(text);
 }
 expect(contextualDetections(['CV\nIngénieur logiciel\nContact : test@example.invalid'],'cv').some(e=>e.text==='Ingénieur logiciel')).toBe(false);
 expect(universalDetections(['Budget\nTotal : 1200 EUR\nDurée : 3 jours'])).toEqual([]);
});

import {directoryDetections} from '../src/lib/dossier/directory.ts';
test('organigramme fictif : blocs spatiaux et fonctions conservées',()=>{
 const line=(text:string,x:number,y:number,right=x+100)=>({text,x,y,right});
 const pages=[[line('ORGANIGRAMME',200,10),line('Alix Fictor',20,100),line('Responsable technique',20,125),line('Lina Vallorin',300,100),line('Directrice',300,125),line('Service Financier',300,200)]];
 const found=directoryDetections(pages);
 expect(found).toContainEqual({text:'Alix Fictor',type:'PER'});
 expect(found).toContainEqual({text:'Lina Vallorin',type:'PER'});
 expect(found.some(e=>e.text==='Directrice'||e.text==='Service Financier')).toBe(false);
 expect(directoryDetections([pages[0].slice(1)])).toEqual([]);
 const sample=['Annuaire\nAlix Fictor\nResponsable technique'];
 expect(documentKind(sample)).toBe('directory');
 expect(contextualDetections(sample,'directory')).toContainEqual({text:'Alix Fictor',type:'PER'});
});

import {directoryStructuralCandidate,directoryExportTooEmpty} from '../src/lib/dossier/directory.ts';
test('organigramme : préserver les libellés génériques sans exclure les homonymes',()=>{
 const pages=['Organigramme\nDirection générale\nService financier\nAlix Fictor\nDirectrice'];
 expect(directoryStructuralCandidate('Directrice',pages)).toBe(true);
 expect(directoryStructuralCandidate('Service financier',pages)).toBe(true);
 expect(directoryStructuralCandidate('Alix Fictor',pages)).toBe(false);
 expect(directoryStructuralCandidate('Directrice',[...pages,'Madame Directrice'])).toBe(false);
 expect(directoryStructuralCandidate('Directrice',['Directrice'])).toBe(false);
 expect(directoryExportTooEmpty(pages.join('\n'),'Mis à jour le')).toBe(true);
 expect(directoryExportTooEmpty(pages.join('\n'),'Organigramme\nDirection générale\nService financier\nDirectrice')).toBe(false);
});

import {decodeCsv} from '../src/lib/dossier/csv.ts';
test('CSV : UTF-8, Latin-1/Windows-1252, UTF-16 LE et BE',()=>{
 const value='Nom;Ville\r\nÉloi;Lyon';
 expect(decodeCsv(enc.encode(value))).toBe(value);
 expect(decodeCsv(enc.encode('\uFEFF'+value))).toBe(value);
 expect(decodeCsv(Uint8Array.from([...value].map(c=>c.charCodeAt(0))))).toBe(value);
 for(const le of [true,false]){
  const bytes=new Uint8Array(2+value.length*2);const view=new DataView(bytes.buffer);
  view.setUint16(0,0xfeff,le);
  for(let i=0;i<value.length;i++)view.setUint16(2+i*2,value.charCodeAt(i),le);
  expect(decodeCsv(bytes)).toBe(value);
  expect(decodeCsv(bytes.slice(2))).toBe(value);
 }
 expect(()=>decodeCsv(enc.encode(' ; \r\n'))).toThrow('sans texte exploitable');
 expect(()=>decodeCsv(Uint8Array.of(1,2,3,65))).toThrow();
});

import {blockKey,reusableBlock} from '../src/lib/dossier/analysisCache.ts';
test('cache IA : seuls les blocs identiques et ordonnés sont réutilisés',()=>{
 const cache=new Map([[blockKey(['Nom','Exemple']),[1]]]);
 expect(reusableBlock(cache,['Nom','Exemple'])).toEqual([1]);
 expect(reusableBlock(cache,['Ville','Exemple'])).toBeUndefined();
 expect(reusableBlock(cache,['Exemple','Nom'])).toBeUndefined();
});

import {csvRows,tableDetections} from '../src/lib/dossier/tableContext.ts';
test('en-têtes nominatifs CSV et cellules citées',()=>{expect(tableDetections(csvRows('Nom;Prénom;Montant\r\nFictif;Alix;42'))).toEqual([{text:'Fictif',type:'NOM_PERSONNE'},{text:'Alix',type:'PRENOM_PERSONNE'}]);expect(csvRows('Nom;Note\nFictif;"a;b"')).toEqual([['Nom','Note'],['Fictif','a;b']]);});

import {skipFormulaNer,progressEstimate} from '../src/lib/dossier/analysisCache.ts';
test('formules : exclusion IA limitée aux calculs autonomes agrégés',()=>{expect(skipFormulaNer('2+3','5','Total')).toBe(true);expect(skipFormulaNer('A2+B2','5','Total')).toBe(false);expect(skipFormulaNer('2+3','5','Identifiant')).toBe(false);expect(skipFormulaNer('2+3','Fictif','Total')).toBe(false);expect(skipFormulaNer('2+3','123456','Total')).toBe(false);expect(progressEstimate(2,10,20000)).toContain('2 min');});

import {directoryTextDetections as directoryNames} from '../src/lib/dossier/directory.ts';
test('annuaire : nom composé et patronyme en capitales',()=>{expect(directoryNames(['Organigramme\nDirectrice\nAlix FICTOR'])).toEqual(expect.arrayContaining([{text:'Alix FICTOR',type:'PER'},{text:'FICTOR',type:'NOM_PERSONNE'}]));});

import {analysisBlocks} from '../src/lib/dossier/analysisCache.ts';
test('blocs bornés : aucune ligne non vide perdue, même très longue',()=>{const lines=[...Array.from({length:150},(_,i)=>'Valeur '+i),'x'.repeat(7000),'Fin'];const blocks=analysisBlocks(lines);expect(blocks.flat()).toEqual(lines);expect(blocks.every(b=>b.length<=64)).toBe(true);expect(blocks.every(b=>b.length===1||b.reduce((n,s)=>n+s.length,0)<=6000)).toBe(true);});

import {occurrenceSpans,applySpans} from '../src/lib/dossier/occurrences.ts';
test('occurrences : offsets distincts et limites de mots',()=>{const line='Fictor et Fictor, Fictorin';const spans=occurrenceSpans(line,['Fictor']);expect(spans).toEqual([{start:0,length:6},{start:10,length:6}]);expect(applySpans(line,spans)).toBe('[MASQUÉ] et [MASQUÉ], Fictorin');});

import {reconcileCategories} from '../src/lib/dossier/categoryEvidence.ts';
test('catégories : priorité aux preuves syntaxiques sans supprimer les termes',()=>{
 expect(reconcileCategories('alix@example.invalid',['EMAIL','TELEPHONE'])).toEqual(['EMAIL']);
 expect(reconcileCategories('01 00 00 00 00',['TELEPHONE','ID','IP'])).toEqual(['TELEPHONE']);
 expect(reconcileCategories('An',['PER'])).toEqual(['PER']);
 expect(reconcileCategories('12',['ID'])).toEqual(['ID']);
});

 test('articles grammaticaux : préserver les identités ambiguës',()=>{expect(isGrammaticalFragment('de','un projet de formation','PER')).toBe(true);expect(isGrammaticalFragment('la','pour la formation','PER')).toBe(true);expect(isGrammaticalFragment('de','Mme de Valmont','PER')).toBe(false);expect(isGrammaticalFragment('le','M. Le','PER')).toBe(false);});

test('export : un terme sélectionné reste masqué même devant un mot courant',()=>{expect(masker(['la'])('Nom : la formation')).toBe('Nom : [MASQUÉ] formation');expect(masker(['la'])('la;formation')).toBe('[MASQUÉ];formation');});

import {reviewContexts,selectedForFile} from '../src/lib/dossier/reviewContexts.ts';
test('correction manuelle locale : aucun effet sur les autres fichiers',()=>{expect(reviewContexts(['la formation','Mme La Fontaine'],'la')).toEqual(['Page/bloc 1 : la formation','Page/bloc 2 : Mme La Fontaine']);expect(selectedForFile(['la','Fictor'],['la'])).toEqual(['Fictor']);expect(selectedForFile(['la','Fictor'],[])).toEqual(['la','Fictor']);});

test('civilités : identités complètes et particules',()=>{expect(localDetections(['Mme FICTOR Alix – Mathématiques','M. de Valmont','Mme La Fontaine / M. Le'])).toEqual(expect.arrayContaining([{text:'FICTOR Alix',type:'PER'},{text:'de Valmont',type:'PER'},{text:'La Fontaine',type:'PER'},{text:'Le',type:'PER'}]));});

import {tableDetections as contactDetections} from '../src/lib/dossier/tableContext.ts';
test('contact export display names and email headers',()=>{expect(contactDetections([['Nom à afficher','Adresse e-mail secondaire'],['Camille Exemple','camille@example.invalid']])).toEqual([{text:'Camille Exemple',type:'PER'},{text:'camille@example.invalid',type:'EMAIL'}]);});

import {universalDetections as extraIdentityRules} from '../src/lib/dossier/universal.ts';
test('explicit ticket holder label',()=>{expect(extraIdentityRules(['Nom du titulaire : Camille Exemple'])).toContainEqual({text:'Camille Exemple',type:'PER'});});

import {pdfTextStatus} from '../src/lib/dossier/pdfTextStatus.ts';
test('PDF : détecter les pages mixtes pauvres en texte',()=>{expect(pdfTextStatus('Date de mise à jour',450)).toBe('partial');expect(pdfTextStatus('',1)).toBe('empty');expect(pdfTextStatus('Un document textuel suffisamment long pour être analysé sans difficulté.',0)).toBe('text');});
