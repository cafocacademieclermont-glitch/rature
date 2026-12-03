import { test, expect } from 'bun:test';
import { PDFDocument } from 'mupdf';
import { mergeDossier } from '../src/lib/pdf/mergeDossier.ts';

function fixture(count: number, name: string) {
  const pdf = new PDFDocument();
  try {
    for (let i = 0; i < count; i++) {
      const page = pdf.addPage([0, 0, 200 + i, 300], 0, {}, '');
      pdf.insertPage(-1, page);
    }
    const saved = pdf.saveToBuffer();
    try { return new File([new Uint8Array(saved.asUint8Array())], name, { type: 'application/pdf' }); }
    finally { saved.destroy(); }
  } finally { pdf.destroy(); }
}

test('fusion locale: nombre et ordre des pages, progression, nom neutre', async () => {
  const progress: number[] = [];
  const file = await mergeDossier([fixture(2, 'nom-prive.pdf'), fixture(1, 'autre.pdf')], done => progress.push(done));
  expect(file.name).toBe('Dossier.pdf');
  expect(progress).toEqual([1, 2]);
  const pdf = PDFDocument.openDocument(new Uint8Array(await file.arrayBuffer()), 'application/pdf') as PDFDocument;
  try {
    expect(pdf.countPages()).toBe(3);
    expect([0, 1, 2].map(i => { const p = pdf.loadPage(i); try { return p.getBounds()[2]; } finally { p.destroy(); } })).toEqual([200, 201, 200]);
  } finally { pdf.destroy(); }
});
test('refus des sélections vides et des fichiers non PDF', async () => {
  await expect(mergeDossier([], () => {})).rejects.toThrow();
  await expect(mergeDossier([new File(['test'], 'test.txt')], () => {})).rejects.toThrow();
});
test('refus d’un PDF corrompu', async () => {
  await expect(mergeDossier([new File(['invalid'], 'test.pdf')], () => {})).rejects.toThrow();
});
