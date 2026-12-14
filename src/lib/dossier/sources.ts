import {reconstructOcr} from './ocrReconstruct.ts';
import {rasterPdf} from './ocrPdf.ts';
import {recognizePage,type OcrPage} from './ocr.ts';
import { pdfTextStatus } from './pdfTextStatus.ts';
import {selectedForFile} from './reviewContexts.ts';
import { occurrenceSpans } from './occurrences.ts';
import { csvRows, tableDetections } from './tableContext.ts';
import { decodeCsv } from './csv.ts';
import { safePath, writeZip, type ZipEntry } from './zip.ts';
import { directoryDetections, directoryHeading, directoryExportTooEmpty } from './directory.ts';
import { rosterDetections, professionalLines, type PositionedLine } from './roster.ts';
import type { LocalDetection } from './localDetection.ts';
import { termPattern } from './terms.ts';
import { readOffice } from './office.ts';
const encoder = new TextEncoder();
// Mandatory independent of NER, including scheme-less profile URLs and short links.
export function socialUrls(text:string):string[]{
  return [...new Set(text.match(/(?<![\w@.-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:linkedin\.com|lnkd\.in|facebook\.com|fb\.com|fb\.me|instagram\.com|instagr\.am|twitter\.com|x\.com|t\.co|tiktok\.com|youtube\.com|youtu\.be|snapchat\.com|threads\.net|threads\.com|pinterest\.com|pin\.it|viadeo\.com|github\.com|reddit\.com|discord\.gg|discord\.com|t\.me|bsky\.app)(?![\w.-])(?:[/?#][^\s<>"',;]*)?/giu)??[])];
}
function mandatoryMask(text:string){for(const url of socialUrls(text))text=text.replaceAll(url,'[MASQUÉ]');return text;}

export type Source = { path: string; text: string[]; local?: LocalDetection[]; nerText?:string[]; professional?: string[]; export: (terms: string[]) => Promise<Uint8Array> };
export function masker(terms: string[]) {
  const regex=termPattern(terms);
  return (s:string)=>{const safe=mandatoryMask(s);return regex?safe.replace(regex,'[MASQUÉ]'):safe;};
}
export async function readSource(file: File): Promise<Source> {
  const path=safePath(file.webkitRelativePath||file.name);
  if(/\.(docx|xlsx)$/i.test(file.name)){
    const office=await readOffice(file);
    if(!office.text.some(t=>t.trim()))throw new Error('Document sans texte exploitable');
    return {path,text:office.text,local:office.local,nerText:office.nerText,export:async terms=>office.export(masker(terms))};
  }
  if(/\.csv$/i.test(file.name)){
    const text=decodeCsv(new Uint8Array(await file.arrayBuffer()));
    return {path,text:text.split(/\r?\n/),local:tableDetections(csvRows(text)),export:async terms=>encoder.encode('\uFEFF'+masker(terms)(text))};
  }
  if(!/\.pdf$/i.test(file.name)) throw new Error('Format non accepté');
  const {PDFDocument,PDFPage,Device,Matrix}=await import('mupdf');
  const pdf=PDFDocument.openDocument(new Uint8Array(await file.arrayBuffer()),'application/pdf') as import('mupdf').PDFDocument;
  const pages:string[]=[];
  const positioned:PositionedLine[][]=[];
  let requiresOcr=false;
  const ocrPages=new Map<number,OcrPage>();
  const dimensions=new Map<number,{width:number;height:number;pixelWidth:number;pixelHeight:number}>();
  try {
    for(let i=0;i<pdf.countPages();i++){
      const p=pdf.loadPage(i);
      try {const st=p.toStructuredText('preserve-whitespace');try{const t=st.asText();let images=0,imageArea=0;const bounds=p.getBounds();const pageArea=(bounds[2]-bounds[0])*(bounds[3]-bounds[1]);const countImage=(_image:unknown,m:import('mupdf').Matrix)=>{images++;imageArea+=Math.abs(m[0]*m[3]-m[1]*m[2]);};const device=new Device({fillImage:countImage,fillImageMask:countImage,clipImageMask:countImage});try{p.run(device,Matrix.identity);device.close();}finally{device.destroy();}const status=pdfTextStatus(t,images,imageArea/pageArea);if(status!=='text'){requiresOcr=true;const pix=p.toPixmap(Matrix.scale(2.5,2.5), (await import('mupdf')).ColorSpace.DeviceRGB,false);try{const recognized=await recognizePage(pix.asPNG());ocrPages.set(i,recognized);const bounds=p.getBounds();dimensions.set(i,{width:bounds[2]-bounds[0],height:bounds[3]-bounds[1],pixelWidth:pix.getWidth(),pixelHeight:pix.getHeight()});pages.push(t+'\n'+recognized.text);}finally{pix.destroy();}}else pages.push(t);const lines:PositionedLine[]=[];let line='',x=Infinity,y=Infinity,right=-Infinity;st.walk({beginLine(){line='';x=Infinity;y=Infinity;right=-Infinity;},onChar(c,origin,_font,_size,quad){line+=c;x=Math.min(x,quad[0],quad[4]);y=Math.min(y,origin[1]);right=Math.max(right,quad[2],quad[6]);},endLine(){if(line.trim())lines.push({text:line,x,y,right});}});positioned.push(lines);}finally{st.destroy();}}finally{p.destroy();}
    }
  }finally{pdf.destroy();}
  return {path,text:pages,local:[...rosterDetections(positioned),...directoryDetections(positioned)],professional:professionalLines(positioned),export:async terms=>{
    const ocrRetained=new Map<number,string>();
    const reconstructed=await (async()=>{
    if(requiresOcr||ocrPages.size){
      
      const reconstructed=new Map<number,Uint8Array>();
      for(let i=0;i<pages.length;i++){
        const recognized=ocrPages.get(i),d=dimensions.get(i);
        if(!recognized)continue;
        if(!d)throw new Error('Page OCR manquante');
        const all=[...terms,...socialUrls(pages[i])];
        const png=await reconstructOcr(recognized,d.pixelWidth,d.pixelHeight,all);
        const after=await recognizePage(png);
        const mask=masker(all);
        if(mask(after.text)!==after.text||mask(after.lines.flat().map(w=>w.text).join(' '))!==after.lines.flat().map(w=>w.text).join(' '))throw new Error('Donnée OCR résiduelle');
        ocrRetained.set(i,after.text);
        reconstructed.set(i,await rasterPdf([{png,width:d.width,height:d.height}]));
      }
      return reconstructed;
    }
    return new Map<number,Uint8Array>();
    })();
    const output=PDFDocument.openDocument(new Uint8Array(await file.arrayBuffer()),'application/pdf') as import('mupdf').PDFDocument;
    try {
      for(let i=0;i<output.countPages();i++){
        if(reconstructed.has(i))continue;
        const page=output.loadPage(i);
        try{
          const st=page.toStructuredText('preserve-whitespace');
          try{
            const pattern=termPattern(terms);
            let line='';
            let quads:import('mupdf').Quad[]=[];
            st.walk({
              beginLine(){line='';quads=[];},
              onChar(c,_origin,_font,_size,quad){line+=c;for(let j=0;j<c.length;j++)quads.push(quad);},
              endLine(){
                const spans=occurrenceSpans(line,pattern);
                for(const url of socialUrls(line)){
                  let pos=line.indexOf(url);
                  while(pos>=0){spans.push({start:pos,length:url.length});pos=line.indexOf(url,pos+url.length);}
                }
                for(const {start,length} of spans){
                  const selected=quads.slice(start,start+length);
                  if(selected.length){
                    const annotation=page.createAnnotation('Redact');
                    annotation.setQuadPoints(selected);
                  }
                }
              }
            });
          }finally{st.destroy();}
          page.applyRedactions(true,PDFPage.REDACT_IMAGE_NONE);
        }finally{page.destroy();}
      }
      // Fail closed if any selected term is still extractable after caviardage.
      const mask=masker(terms);
      for(let i=0;i<output.countPages();i++){
        if(reconstructed.has(i))continue;
        const page=output.loadPage(i);
        try{
          // Remove clickable annotations even when the visible label is harmless.
          for(const link of page.getLinks())page.deleteLink(link);
          // Remove every raster image on the full page, without deleting the text or vector art.
          const annotation=page.createAnnotation('Redact');
          annotation.setRect(page.getBounds());
          page.applyRedactions(false,PDFPage.REDACT_IMAGE_REMOVE,PDFPage.REDACT_LINE_ART_NONE,PDFPage.REDACT_TEXT_NONE);
          let images=0;
          const device=new Device({fillImage(){images++;},fillImageMask(){images++;},clipImageMask(){images++;}});
          try{page.run(device,Matrix.identity);device.close();}finally{device.destroy();}
          if(images)throw new Error('Image résiduelle dans le PDF : export bloqué');
          const st=page.toStructuredText('preserve-whitespace');
          try{const text=st.asText();if(mask(text)!==text)throw new Error('Donnée résiduelle dans le PDF');}
          finally{st.destroy();}
        }finally{page.destroy();}
      }
      const expected:string[]=[];
      for(let i=0;i<output.countPages();i++){
        if(reconstructed.has(i)){expected.push('');continue;}
        const page=output.loadPage(i);
        try{const st=page.toStructuredText('preserve-whitespace');try{expected.push(st.asText());}finally{st.destroy();}}finally{page.destroy();}
      }
      // Rebuild using page grafts to avoid carrying document-level metadata or attachments.
      if((directoryHeading.test(path)||pages.some(p=>directoryHeading.test(p)))&&directoryExportTooEmpty(pages.join('\n'),expected.map((t,i)=>ocrRetained.get(i)??t).join('\n')))throw new Error('Organigramme devenu illisible : revoir les informations sélectionnées');
      const clean=new PDFDocument();
      try{
        const map=clean.newGraftMap();
        try{for(let i=0;i<output.countPages();i++){const bytes=reconstructed.get(i);if(bytes){const raster=PDFDocument.openDocument(bytes,'application/pdf') as import('mupdf').PDFDocument;try{clean.graftPage(-1,raster,0);}finally{raster.destroy();}}else map.graftPage(-1,output,i);}}finally{map.destroy();}
        const saved=clean.saveToBuffer({garbage:4,compress:true,clean:false,ascii:false});
        try{
          const bytes=new Uint8Array(saved.asUint8Array());
          const reopened=PDFDocument.openDocument(bytes,'application/pdf') as import('mupdf').PDFDocument;
          try{
            if(reopened.countPages()!==expected.length)throw new Error('Nombre de pages modifié');
            for(let i=0;i<expected.length;i++){
              const page=reopened.loadPage(i);
              try{const st=page.toStructuredText('preserve-whitespace');try{const text=st.asText();if(text!==expected[i]||mask(text)!==text)throw new Error('PDF exporté illisible ou données résiduelles');}finally{st.destroy();}}finally{page.destroy();}
            }
          }finally{reopened.destroy();}
          return bytes;
        }finally{saved.destroy();}
      }finally{clean.destroy();}
    }finally{output.destroy();}
  }};
}
export async function exportDossier(sources:Source[],terms:string[],keepFolderNames:boolean,fileExcluded:Record<number,string[]>={}){
  const folders=new Map<string,string>(), entries:ZipEntry[]=[];
  for(const [i,source] of sources.entries()){
    const segments=source.path.split('/'), name=segments.pop()!;
    const dirs=segments.map((seg,n)=>{
      const key=segments.slice(0,n+1).join('/');
      if(!folders.has(key))folders.set(key,`Répertoire_${String(folders.size+1).padStart(3,'0')}`);
      return keepFolderNames && masker(terms)(seg)===seg ? seg : folders.get(key)!;
    });
    const extension=name.match(/\.[^.]+$/)?.[0].toLowerCase()??'';
    const target=[...dirs,`Document_${String(i+1).padStart(3,'0')}${extension}`].join('/');
    entries.push({name:target,data:await source.export(selectedForFile(terms,fileExcluded[i]??[]))});
  }
  return writeZip(entries);
}
