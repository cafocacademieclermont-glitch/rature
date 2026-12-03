import { safePath, writeZip, type ZipEntry } from './zip.ts';
import { readOffice } from './office.ts';
import type { GroupedEntity } from '@/types/index.ts';
const encoder = new TextEncoder();
export type Source = { path: string; text: string[]; export: (terms: string[]) => Promise<Uint8Array> };
export function masker(terms: string[]) {
  const pattern = [...new Set(terms.map(s=>s.trim()).filter(s=>s.length>1))].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')).join('|');
  const regex=pattern?new RegExp(pattern,'giu'):null;
  return (s:string)=>regex?s.replace(regex,'[MASQUÉ]'):s;
}
export async function readSource(file: File): Promise<Source> {
  const path=safePath(file.webkitRelativePath||file.name);
  if(/\.(docx|xlsx)$/i.test(file.name)){
    const office=await readOffice(file);
    return {path,text:office.text,export:async terms=>office.export(masker(terms))};
  }
  if(/\.csv$/i.test(file.name)){
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    return {path,text:text.split(/\r?\n/),export:async terms=>encoder.encode(masker(terms)(text))};
  }
  if(!/\.pdf$/i.test(file.name)) throw new Error('Format non accepté');
  const {PDFDocument,PDFPage,Device,Matrix}=await import('mupdf');
  const pdf=PDFDocument.openDocument(new Uint8Array(await file.arrayBuffer()),'application/pdf') as import('mupdf').PDFDocument;
  const pages:string[]=[];
  try {
    for(let i=0;i<pdf.countPages();i++){
      const p=pdf.loadPage(i);
      try {const st=p.toStructuredText('preserve-whitespace');try{const t=st.asText();if(t.trim().length<15)throw new Error('Page sans texte exploitable : OCR nécessaire');pages.push(t);}finally{st.destroy();}}finally{p.destroy();}
    }
  }finally{pdf.destroy();}
  return {path,text:pages,export:async terms=>{
    const {redactPDFDocument}=await import('@/lib/pdf/redactPDF.ts');
    const entities:GroupedEntity[]=terms.map((text,i)=>({id:String(i),text,type:'MANUAL',score:1,page:1,start:0,end:text.length,included:true}));
    const output=await redactPDFDocument(file,entities);
    try {
      // Fail closed if any selected term is still extractable after caviardage.
      const mask=masker(terms);
      for(let i=0;i<output.countPages();i++){
        const page=output.loadPage(i);
        try{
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
      // Rebuild using page grafts to avoid carrying document-level metadata or attachments.
      const clean=new PDFDocument();
      try{
        const map=clean.newGraftMap();
        try{for(let i=0;i<output.countPages();i++)map.graftPage(-1,output,i);}finally{map.destroy();}
        const saved=clean.saveToBuffer({garbage:4,compress:true,clean:true,ascii:false});
        try{return new Uint8Array(saved.asUint8Array());}finally{saved.destroy();}
      }finally{clean.destroy();}
    }finally{output.destroy();}
  }};
}
export async function exportDossier(sources:Source[],terms:string[],keepFolderNames:boolean){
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
    entries.push({name:target,data:await source.export(terms)});
  }
  return writeZip(entries);
}
