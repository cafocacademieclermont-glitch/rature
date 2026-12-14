// Rebuild from newly encoded pixels only. No original PDF objects are copied.
export async function rasterPdf(pages:{png:Uint8Array;width:number;height:number}[]):Promise<Uint8Array>{
 const {PDFDocument,Image}=await import('mupdf');
 const doc=new PDFDocument();
 try{
  for(const p of pages){
   if(!Number.isFinite(p.width)||!Number.isFinite(p.height)||p.width<=0||p.height<=0)throw new Error('Dimensions PDF invalides');
   const image=new Image(p.png);
   try{
    const ref=doc.addImage(image);
    const resources=doc.newDictionary();
    const images=doc.newDictionary();
    images.put('Im0',ref);resources.put('XObject',images);
    const page=doc.addPage([0,0,p.width,p.height],0,resources,`q ${p.width} 0 0 ${p.height} 0 0 cm /Im0 Do Q`);
    doc.insertPage(-1,page);
   }finally{image.destroy();}
  }
  const buffer=doc.saveToBuffer({garbage:4,compress:true});
  try{return new Uint8Array(buffer.asUint8Array());}finally{buffer.destroy();}
 }finally{doc.destroy();}
}
