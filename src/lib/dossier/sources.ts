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
  const {PDFDocument}=await import('mupdf');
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
      return keepFolderNames?seg:folders.get(key)!;
    });
    const extension=name.match(/\.[^.]+$/)?.[0].toLowerCase()??'';
    const target=[...dirs,`Document_${String(i+1).padStart(3,'0')}${extension}`].join('/');
    entries.push({name:target,data:await source.export(terms)});
  }
  return writeZip(entries);
}
