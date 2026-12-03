import { Buffer } from 'node:buffer';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({locale:'fr-FR'});
  page.setDefaultTimeout(480000);
  page.on('pageerror',error=>console.error('Erreur navigateur:',error.message));
  page.on('console',message=>{if(message.type()==='error'||message.type()==='warning')console.error('Console:',message.text());});
  page.on('requestfailed',request=>console.error('Requête échouée:',new URL(request.url()).origin,request.failure()?.errorText));
  page.on('response',response=>{if(response.status()>=400)console.error('HTTP',response.status(),new URL(response.url()).origin);});
  await page.goto('http://127.0.0.1:4173/');
  assert.equal(await page.evaluate(()=>crossOriginIsolated),true,'Isolation requise pour le moteur WASM');
  const section=page.locator('section').filter({has:page.getByRole('heading',{name:'Dossier multi-format — expérimental',exact:true})});
  await section.locator('input[type=file]').first().setInputFiles([
    {name:'input.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await readFile('tests/generated/input.docx')},
    {name:'input.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:await readFile('tests/generated/input.xlsx')},
    {name:'contact.csv',mimeType:'text/csv',buffer:Buffer.from('Nom,Contact\nJean Dupont,jean@example.test\nMarie Martin,marie@example.test')},
  ]);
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
  await section.getByLabel('J’ai vérifié les textes et les informations à masquer.').check();
  const download=page.waitForEvent('download');
  await section.getByRole('button',{name:'Exporter le ZIP'}).click();
  const archive=await download;
  assert.equal(archive.suggestedFilename(),'Dossier_anonymise.zip');
  assert.equal(await archive.failure(),null);
} finally {await browser.close();}
