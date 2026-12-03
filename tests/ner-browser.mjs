import { env } from 'node:process';
import { Buffer } from 'node:buffer';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';

const demo=env.RATURE_DEMO==='1';
const origin=demo?'http://127.0.0.1:4174':'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({locale:'fr-FR',serviceWorkers:'block'});
  const external=[];
  const violations=[];
  const secrets=['Jean Dupont','Marie Martin','jean@example.test','marie@example.test','RATURE-CANARY-2026-7F2A'];
  let analysing=false;
  await page.context().route('**/*',async route=>{
    const req=route.request();
    const url=new URL(req.url());
    if(url.origin===origin||!['http:','https:'].includes(url.protocol))return route.continue();
    if(analysing){
      external.push(url.origin);
      const payload=decodeURIComponent(req.url())+' '+(req.postData()??'')+' '+JSON.stringify(req.headers());
      if(secrets.some(s=>payload.toLowerCase().includes(s.toLowerCase()))||!['GET','HEAD'].includes(req.method())||req.postData()){
        violations.push(url.origin);
        return route.abort();
      }
    }
    return route.continue();
  });
  page.on('websocket',socket=>{if(analysing&&new URL(socket.url()).hostname!=='127.0.0.1')violations.push('WebSocket externe');});
  page.setDefaultTimeout(480000);
  page.on('pageerror',error=>console.error('Erreur navigateur:',error.message));
  page.on('console',message=>{if(message.type()==='error'||message.type()==='warning')console.error('Console:',message.text());});
  page.on('requestfailed',request=>console.error('Requête échouée:',new URL(request.url()).origin,request.failure()?.errorText));
  page.on('response',response=>{if(response.status()>=400)console.error('HTTP',response.status(),new URL(response.url()).origin);});
  await page.goto(origin+(demo?'/rature/':'/'));
  assert.equal(await page.evaluate(()=>crossOriginIsolated),!demo,'Isolation requise pour le moteur WASM');
  const section=page.locator('section').filter({has:page.getByRole('heading',{name:'Dossier multi-format — expérimental',exact:true})});
  await section.locator('input[type=file]').first().setInputFiles([
    {name:'input.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await readFile('tests/generated/input.docx')},
    {name:'input.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:await readFile('tests/generated/input.xlsx')},
  ]);
  await section.getByLabel('Ajouter des fichiers').setInputFiles([
    {name:'a-retirer.csv',mimeType:'text/csv',buffer:Buffer.from('Fichier fictif à retirer')},
    {name:'contact.csv',mimeType:'text/csv',buffer:Buffer.from('Nom,Contact\nJean Dupont,jean@example.test\nMarie Martin,marie@example.test\nRATURE-CANARY-2026-7F2A,')},
  ]);
  assert.equal(await section.getByRole('list',{name:'Fichiers sélectionnés'}).getByRole('listitem').count(),4,'Ajout cumulatif des fichiers');
  await section.getByRole('button',{name:'Retirer a-retirer.csv',exact:true}).click();
  assert.equal(await section.getByRole('list',{name:'Fichiers sélectionnés'}).getByRole('listitem').count(),3,'Retrait individuel');
  analysing=true;
  const analyse=section.getByRole('button',{name:'Analyser les 3 fichiers'});
  await analyse.click();
  await section.getByRole('status').waitFor({timeout:15000});
  try { await Promise.race([
    section.getByRole('heading',{name:'Informations à masquer dans tout le dossier'}).waitFor(),
    section.getByRole('alert').waitFor().then(async()=>{throw new Error(await section.getByRole('alert').innerText());}),
  ]); } catch(error) {
    console.error('État du parcours:',await section.getByRole('status').allTextContents(),await section.getByRole('alert').allTextContents());
    throw error;
  }
  const labels=await section.locator('div.max-h-64 label').filter({has:page.locator('input[type=checkbox]')}).allTextContents();
  const detected=labels.join(' ').toLowerCase();
  const expected=['jean','dupont','marie','martin'];
  const hits=expected.filter(x=>detected.includes(x));
  console.log('CamemBERT : '+hits.length+'/'+expected.length+' composants de noms fictifs détectés');
  assert.ok(hits.includes('jean')&&hits.includes('dupont'),'Le nom Jean Dupont doit être détecté automatiquement');
  assert.ok(hits.length>=3,'Rappel minimal de 75 % sur ce corpus synthétique');
  const emailHits=['jean@example.test','marie@example.test'].filter(x=>detected.includes(x));
  console.log('Courriels détectés intégralement : '+emailHits.length+'/2');
  await section.getByLabel('J’ai vérifié les textes et les informations à masquer.').check();
  const download=page.waitForEvent('download');
  await section.getByRole('button',{name:'Exporter le ZIP'}).click();
  const archive=await download;
  assert.equal(archive.suggestedFilename(),'Dossier_anonymise.zip');
  assert.equal(await archive.failure(),null);
  await mkdir('tests/generated/ner-output',{recursive:true});
  await archive.saveAs('tests/generated/ner-output/dossier.zip');
  await section.getByRole('button',{name:'Vider la sélection'}).click();
  await section.getByLabel('Ajouter des fichiers').setInputFiles({name:'Jean Dupont.csv',mimeType:'text/csv',buffer:Buffer.from('Nom,Contact\nJean Dupont,jean@example.test')});
  await section.getByRole('button',{name:'Analyser les 1 fichiers',exact:true}).click();
  await section.getByRole('heading',{name:'Informations à masquer dans tout le dossier'}).waitFor();
  const direct=section.getByRole('button',{name:'Télécharger le fichier anonymisé (.csv)',exact:true});
  assert.equal(await direct.isEnabled(),false,'Validation obligatoire avant téléchargement direct');
  const manual=section.getByLabel('Ajouter une information oubliée');
  for(const term of ['Jean Dupont','jean@example.test']){
    await manual.fill(term);
    await section.getByRole('button',{name:'Ajouter',exact:true}).click();
  }
  await section.getByLabel('J’ai vérifié les textes et les informations à masquer.').check();
  const directEvent=page.waitForEvent('download');
  await direct.click();
  const directFile=await directEvent;
  assert.equal(directFile.suggestedFilename(),'Document_anonymise.csv');
  await directFile.saveAs('tests/generated/ner-output/Document_anonymise.csv');
  const directText=await readFile('tests/generated/ner-output/Document_anonymise.csv','utf8');
  assert.ok(directText.includes('[MASQUÉ]'));
  assert.ok(!directText.includes('Jean Dupont')&&!directText.includes('jean@example.test'));
  console.log('Origines externes pendant analyse/export :', [...new Set(external)]);
  assert.deepEqual(violations,[],'Aucune transmission externe de données de test ni requête externe avec corps autorisée');
} finally {await browser.close();}
