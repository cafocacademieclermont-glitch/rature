import { skipFormulaNer } from './analysisCache.ts';
import { headerType } from './tableContext.ts';
import type { LocalDetection } from './localDetection.ts';
import { readZip, writeZip, type ZipEntry } from './zip.ts';
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const S='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const escapeXml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function xml(data: Uint8Array) {
  const text=dec.decode(data);
  if(/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('XML non pris en charge');
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.getElementsByTagName('parsererror').length) throw new Error('XML invalide');
  return doc;
}
function find(entries:ZipEntry[],name:string) {
  const entry=entries.find(e=>e.name===name);
  if(!entry) throw new Error('Document Office incomplet');
  return xml(entry.data);
}
function nodes(doc:Document|Element,ns:string,name:string) { return Array.from(doc.getElementsByTagNameNS(ns,name)); }
function textOf(el:Element,ns:string) { return nodes(el,ns,'t').map(t=>t.textContent??'').join(''); }
const types='http://schemas.openxmlformats.org/package/2006/content-types';
const rel='http://schemas.openxmlformats.org/package/2006/relationships';
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const entry=(name:string,text:string):ZipEntry=>({name,data:enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+text)});
function base(part:string,type:string) {
  return [entry('[Content_Types].xml',`<Types xmlns="${types}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${part}" ContentType="${type}"/></Types>`),entry('_rels/.rels',`<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="${part}"/></Relationships>`)];
}
export type OfficeSource = { text: string[]; local?:LocalDetection[]; nerText?:string[]; export: (mask:(s:string)=>string)=>Uint8Array<ArrayBuffer> };
export async function readOffice(file:File):Promise<OfficeSource> {
  const entries=await readZip(new Uint8Array(await file.arrayBuffer()));
  if(/\.docx$/i.test(file.name)) {
    const paragraphs:{text:string;heading:boolean;bold:boolean}[]=[];
    const parts=entries.filter(e=>/^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(e.name));
    if(!parts.some(p=>p.name==='word/document.xml')) throw new Error('Word invalide');
    for(const part of parts) {
      const doc=xml(part.data);
      for(const p of nodes(doc,W,'p')) {
        const style=nodes(p,W,'pStyle')[0]?.getAttributeNS(W,'val')??'';
        paragraphs.push({text:textOf(p,W),heading:/^Heading[1-9]$/.test(style),bold:nodes(p,W,'b').length>0});
      }
    }
    return {text:paragraphs.map(p=>p.text),export:mask=>writeZip([...base('word/document.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'),entry('word/document.xml',`<w:document xmlns:w="${W}"><w:body>${paragraphs.map(p=>`<w:p>${p.heading?'<w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>':''}<w:r>${p.heading?'<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>':p.bold?'<w:rPr><w:b/></w:rPr>':''}<w:t xml:space="preserve">${escapeXml(mask(p.text))}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`)])};
  }
  if(!/\.xlsx$/i.test(file.name)) throw new Error('Format non pris en charge');
  const workbook=find(entries,'xl/workbook.xml');
  const sharedEntry=entries.find(e=>e.name==='xl/sharedStrings.xml');
  const shared=sharedEntry?nodes(xml(sharedEntry.data),S,'si').map(el=>textOf(el,S)):[];
  const relationships=find(entries,'xl/_rels/workbook.xml.rels');
  const targets=new Map(nodes(relationships,rel,'Relationship').map(e=>[e.getAttribute('Id'),e.getAttribute('Target')]));
  const sheets=nodes(workbook,S,'sheet').map(sheet=>{
    const target=targets.get(sheet.getAttributeNS(office,'id'));
    if(!target) throw new Error('Feuille non résolue');
    const path=target.startsWith('/')?target.slice(1):'xl/'+target;
    if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path)) throw new Error('Feuille non prise en charge');
    const doc=find(entries,path);
    return nodes(doc,S,'c').map(c=>{
      const address=c.getAttribute('r')??'';
      if(!/^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(address)) throw new Error('Cellule invalide');
      const value=nodes(c,S,'v')[0]?.textContent??'';
      const kind=c.getAttribute('t');
      let text=kind==='s'?shared[Number(value)]:kind==='inlineStr'?textOf(c,S):value;
      if(text===undefined) throw new Error('Chaîne Excel invalide');
      // Formula caches are values only; original formulas and links are never copied.
      if(nodes(c,S,'f').length && !text) text='[FORMULE NON CALCULÉE]';
      const formula=nodes(c,S,'f')[0]?.textContent??'';
      // Only self-contained arithmetic without names, strings, links or cell references.
      const safeFormula=/^[0-9+*/(). -]+$/.test(formula) && formula.length<=200 ? formula : '';
      return {address,text,kind,safeFormula};
    });
  });
  if(!sheets.length) throw new Error('Classeur vide');
  const local:LocalDetection[]=[];
  const nerText:string[]=[];
  for(const sheet of sheets){
    const headers=new Map<string,string>();
    const rawHeaders=new Map<string,string>();
    for(const c of sheet)if(/^[A-Z]+1$/.test(c.address))rawHeaders.set(c.address.replace(/\d+$/,''),c.text);
    for(const c of sheet)if(!skipFormulaNer(c.safeFormula,c.text,rawHeaders.get(c.address.replace(/\d+$/,''))??''))nerText.push(c.text);
    for(const c of sheet)if(/^[A-Z]+1$/.test(c.address)){const type=headerType(c.text);if(type)headers.set(c.address.replace(/\d+$/,''),type);}
    for(const c of sheet)if(!/^[A-Z]+1$/.test(c.address)){const type=headers.get(c.address.replace(/\d+$/,''));if(type&&c.text.trim().length>1)local.push({text:c.text.trim(),type});}
  }
  return {text:sheets.flatMap(s=>s.map(c=>c.text)),local,nerText,export:mask=>{
    const files=base('xl/workbook.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml');
    const ct=dec.decode(files[0].data).replace('</Types>',sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+'</Types>');
    files[0]={name:files[0].name,data:enc.encode(ct)};
    files.push(entry('xl/workbook.xml',`<workbook xmlns="${S}" xmlns:r="${office}"><sheets>${sheets.map((_,i)=>`<sheet name="Feuille ${i+1}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`),entry('xl/_rels/workbook.xml.rels',`<Relationships xmlns="${rel}">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${office}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`));
    sheets.forEach((cells,i)=>{
      const rows=new Map<string,string[]>();
      for(const c of cells){const row=c.address.match(/\d+$/)![0];const group=rows.get(row)??[];const masked=mask(c.text); const numeric=(c.kind===null||c.kind==='n') && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(masked); const safeFormula=c.safeFormula && mask(c.safeFormula)===c.safeFormula && masked===c.text; group.push(safeFormula?`<c r="${c.address}"><f>${escapeXml(c.safeFormula)}</f>${numeric?`<v>${masked}</v>`:''}</c>`:numeric?`<c r="${c.address}"><v>${masked}</v></c>`:c.kind==='b' && /^[01]$/.test(masked)?`<c r="${c.address}" t="b"><v>${masked}</v></c>`:`<c r="${c.address}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(masked)}</t></is></c>`);rows.set(row,group);}
      files.push(entry(`xl/worksheets/sheet${i+1}.xml`,`<worksheet xmlns="${S}"><sheetData>${Array.from(rows,([r,c])=>`<row r="${r}">${c.join('')}</row>`).join('')}</sheetData></worksheet>`));
    });
    return writeZip(files);
  }};
}
