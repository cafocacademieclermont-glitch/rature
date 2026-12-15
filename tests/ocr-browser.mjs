import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:5173/');
 const result=await page.evaluate(async()=>{
  const {rasterPdf}=await import('/src/lib/dossier/ocrPdf.ts');
  const {readSource}=await import('/src/lib/dossier/sources.ts');
  const {recognizePage}=await import('/src/lib/dossier/ocr.ts');
  const {PDFDocument,Matrix,ColorSpace}=await import('/tests/ocr-mupdf-browser.ts');
  const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=600;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1600,600);ctx.fillStyle='black';ctx.font='64px sans-serif';
  ctx.fillText('Madame Alice Exemple',80,120);ctx.fillText('Responsable de la formation',80,240);ctx.fillText('Document de test synthetique',80,360);
  const png=new Uint8Array(await (await new Promise(r=>canvas.toBlob(r,'image/png'))).arrayBuffer());
  const bytes=await rasterPdf([{png,width:800,height:300}]);
  const source=await readSource(new File([bytes],'test.pdf',{type:'application/pdf'}));
  if(!/Alice Exemple/i.test(source.text.join(' ')))throw Error('OCR identity missing');
  const output=await source.export(['Alice Exemple']);
  const mixed=new PDFDocument();
  const imageDoc=PDFDocument.openDocument(bytes,'application/pdf');
  let mixedBytes;
  try{
    const resources=mixed.newDictionary();
    const fonts=mixed.newDictionary();
    const font=mixed.newDictionary();
    font.put('Type',mixed.newName('Font'));font.put('Subtype',mixed.newName('Type1'));font.put('BaseFont',mixed.newName('Helvetica'));
    fonts.put('F1',font);resources.put('Font',fonts);
    mixed.insertPage(-1,mixed.addPage([0,0,800,300],0,resources,'BT /F1 20 Tf 40 240 Td (Monsieur Bruno Fictif) Tj 0 -35 Td (Activite pedagogique) Tj ET'));
    mixed.graftPage(-1,imageDoc,0);
    const buf=mixed.saveToBuffer({garbage:4,compress:true});try{mixedBytes=new Uint8Array(buf.asUint8Array());}finally{buf.destroy();}
  }finally{imageDoc.destroy();mixed.destroy();}
  const mixedSource=await readSource(new File([mixedBytes],'mixte.pdf',{type:'application/pdf'}));
  if(!/Bruno Fictif/.test(mixedSource.text[0])||!/Alice Exemple/i.test(mixedSource.text[1]))throw Error('Mixed extraction or order incorrect');
  const mixedOutput=await mixedSource.export(['Alice Exemple','Bruno Fictif']);
  const mixedResult=PDFDocument.openDocument(mixedOutput,'application/pdf');
  try{
    if(mixedResult.countPages()!==2)throw Error('Mixed page count incorrect');
    const native=mixedResult.loadPage(0);
    try{const st=native.toStructuredText();try{const t=st.asText();if(/Bruno|Fictif/.test(t)||!/pedagogique/.test(t))throw Error('Mixed native redaction or content loss');}finally{st.destroy();}}finally{native.destroy();}
    const scanned=mixedResult.loadPage(1);
    try{const pix=scanned.toPixmap(Matrix.scale(2.5,2.5),ColorSpace.DeviceRGB,false);try{const after=await recognizePage(pix.asPNG());if(/Alice|Exemple/i.test(after.text)||!/formation/i.test(after.text))throw Error('Mixed OCR residual or content loss');}finally{pix.destroy();}}finally{scanned.destroy();}
  }finally{mixedResult.destroy();}
  const doc=PDFDocument.openDocument(output,'application/pdf');
  try{const p=doc.loadPage(0);try{const pix=p.toPixmap(Matrix.scale(2.5,2.5),ColorSpace.DeviceRGB,false);try{const after=await recognizePage(pix.asPNG());if(/Alice|Exemple/i.test(after.text)||!/formation/i.test(after.text))throw Error('OCR export residual or content loss');return after.text;}finally{pix.destroy();}}finally{p.destroy();}}finally{doc.destroy();}
 });
 console.log(result);
}finally{await browser.close();}
