import { PDFDocument } from 'mupdf';

export async function mergeDossier(files: File[], onProgress: (done: number, total: number) => void): Promise<File> {
  if (!files.length) throw new Error('Aucun PDF sélectionné.');
  const target = new PDFDocument();
  try {
    for (const [index, file] of files.entries()) {
      if (!/\.pdf$/i.test(file.name)) throw new Error('Seuls les PDF sont acceptés.');
      const source = PDFDocument.openDocument(new Uint8Array(await file.arrayBuffer()), 'application/pdf') as PDFDocument;
      try {
        const count = source.countPages();
        if (!count) throw new Error('Un PDF est vide.');
        const map = target.newGraftMap();
        try {
          for (let p = 0; p < count; p++) {
            map.graftPage(-1, source, p);
            await new Promise(resolve => setTimeout(resolve, 0));
          }
        } finally { map.destroy(); }
      } finally { source.destroy(); }
      onProgress(index + 1, files.length);
    }
    const saved = target.saveToBuffer({ garbage: 4, compress: true, clean: true, ascii: false });
    try {
      return new File([new Uint8Array(saved.asUint8Array())], 'Dossier.pdf', { type: 'application/pdf' });
    } finally { saved.destroy(); }
  } finally { target.destroy(); }
}
