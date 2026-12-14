import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:5173/');
 const result=await page.evaluate(async()=>{
  const {rasterPdf}=await import('/src/lib/dossier/ocrPdf.ts');
  const {readSource}=await import('/src/lib/dossier/sources.ts');
  const {recognizePage}=await import('/src/lib/dossier/ocr.ts');
  const {PDFDocument,Matrix,ColorSpace}=await import('/node_modules/.vite/deps/mupdf.js').catch(()=>import('/src/lib/dossier/ocrPdf.ts').then(()=>{throw Error('MuPDF import unavailable')}));
  const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=600;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1600,600);ctx.fillStyle='black';ctx.font='64px sans-serif';
  ctx.fillText('Madame Alice Exemple',80,120);ctx.fillText('Responsable de la formation',80,240);ctx.fillText('Document de test synthetique',80,360);
  const png=new Uint8Array(await (await new Promise(r=>canvas.toBlob(r,'image/png'))).arrayBuffer());
  const bytes=await rasterPdf([{png,width:800,height:300}]);
  const source=await readSource(new File([bytes],'test.pdf',{type:'application/pdf'}));
  if(!/Alice Exemple/i.test(source.text.join(' ')))throw Error('OCR identity missing');
  const output=await source.export(['Alice Exemple']);
  const doc=PDFDocument.openDocument(output,'application/pdf');
  try{const p=doc.loadPage(0);try{const pix=p.toPixmap(Matrix.scale(2.5,2.5),ColorSpace.DeviceRGB,false);try{const after=await recognizePage(pix.asPNG());if(/Alice|Exemple/i.test(after.text)||!/formation/i.test(after.text))throw Error('OCR export residual or content loss');return after.text;}finally{pix.destroy();}}finally{p.destroy();}}finally{doc.destroy();}
 });
 console.log(result);
}finally{await browser.close();}
