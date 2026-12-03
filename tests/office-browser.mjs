import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const browser = await chromium.launch({headless:true});
try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173/');
  const fixtures=await Promise.all(['input.docx','input.xlsx','input.pdf'].map(async name=>({name,bytes:Array.from(await readFile('tests/generated/'+name))})));
  const result=await page.evaluate(async fixtures=>{
    const {readSource,exportDossier}=await import('/src/lib/dossier/sources.ts');
    const {readZip}=await import('/src/lib/dossier/zip.ts');
    const files=fixtures.map(({name,bytes})=>{
      const f=new File([new Uint8Array(bytes)],name);
      Object.defineProperty(f,'webkitRelativePath',{value:'Dossier/Administratif/'+name});
      return f;
    });
    const sources=await Promise.all(files.map(readSource));
    if(!sources.every(s=>s.text.join(' ').includes('Jean Dupont')))throw new Error('Données personnelles non extraites');
    const zip=await exportDossier(sources,['Jean Dupont','jean@example.test'],true);
    const entries=await readZip(zip);
    if(entries.length!==3)throw new Error('Nombre de pièces incorrect');
    return entries.map(e=>({name:e.name,bytes:Array.from(e.data)}));
  },fixtures);
  assert.deepEqual(result.map(e=>e.name),['Dossier/Administratif/Document_001.docx','Dossier/Administratif/Document_002.xlsx','Dossier/Administratif/Document_003.pdf']);
  await mkdir('tests/generated/output',{recursive:true});
  for(const entry of result)await writeFile('tests/generated/output/'+entry.name.split('/').pop(),new Uint8Array(entry.bytes));
  console.log('Office: extraction, anonymisation et arborescence ZIP validées dans Chromium');
}finally{await browser.close();}
