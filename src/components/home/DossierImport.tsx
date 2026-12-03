import { useState, type ChangeEvent } from 'react';
import { useDropZoneHandlers } from '@/hooks/useDropZoneHandlers.ts';
import { useAnonymization } from '@/hooks/useAnonymization.ts';

export function DossierImport() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const { handleFileSelected } = useDropZoneHandlers();
  const { setModel } = useAnonymization();

  function select(event: ChangeEvent<HTMLInputElement>) {
    const all = Array.from(event.target.files ?? []);
    const pdfs = all.filter(f => /\.pdf$/i.test(f.name));
    setFiles(pdfs);
    setError(all.length !== pdfs.length ? 'Certains fichiers non PDF ont été ignorés. Convertissez-les en PDF avant traitement.' : '');
    event.target.value = '';
  }

  function move(index: number, direction: number) {
    setFiles(previous => {
      const next = [...previous];
      const other = index + direction;
      if (other < 0 || other >= next.length) return previous;
      [next[index], next[other]] = [next[other], next[index]];
      return next;
    });
  }

  async function start() {
    if (!files.length || busy) return;
    setBusy(true);
    setError('');
    setProgress('Préparation locale…');
    try {
      const { mergeDossier } = await import('@/lib/pdf/mergeDossier.ts');
      const merged = await mergeDossier(files, (done, total) => setProgress(`Préparation : ${done}/${total} PDF`));
      setModel('camembertNerPii');
      handleFileSelected(merged);
    } catch {
      setError('Impossible de préparer le dossier. Vérifiez que les PDF sont lisibles et non protégés.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  return (
    <section className="rounded-xl border border-border-theme bg-card p-6 flex flex-col gap-4">
      <h2 className="text-2xl font-semibold">Anonymiser un dossier</h2>
      <p className="text-sm text-fg-muted">Sélectionnez plusieurs PDF ou un répertoire. Les pages sont réunies localement dans un document unique pour une analyse commune. Cette version ne restitue pas encore les pièces séparées.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-sm font-medium">Choisir plusieurs PDF
          <input type="file" accept=".pdf,application/pdf" multiple disabled={busy} onChange={select} className="max-w-full" />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium">Choisir un répertoire
          <input type="file" {...{ webkitdirectory: '' }} multiple disabled={busy} onChange={select} className="max-w-full" />
        </label>
      </div>
      {files.length > 0 && <p className="font-medium">{files.length} PDF sélectionné(s) — ordre des pièces :</p>}
      <ol className="max-h-64 overflow-auto flex flex-col gap-2">
        {files.map((file, i) => <li key={i} className="flex items-center gap-2 border-b border-border-theme pb-2">
          <span className="flex-1 break-all text-sm">{i + 1}. {file.webkitRelativePath || file.name}</span>
          <button type="button" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Monter" className="border rounded px-2">↑</button>
          <button type="button" disabled={busy || i === files.length - 1} onClick={() => move(i, 1)} aria-label="Descendre" className="border rounded px-2">↓</button>
          <button type="button" disabled={busy} onClick={() => setFiles(old => old.filter((_, n) => n !== i))} aria-label="Retirer" className="border rounded px-2">×</button>
        </li>)}
      </ol>
      <p className="text-sm text-fg-muted">Les PDF scannés, images, annotations et formulaires nécessitent une vigilance particulière. Vérifiez chaque page avant diffusion. Aucun OCR automatique à ce stade.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {progress && <p role="status">{progress}</p>}
      <button type="button" disabled={busy || !files.length} onClick={() => void start()} className="rounded bg-teal-700 text-white px-4 py-3 disabled:opacity-50 font-medium">Analyser le dossier</button>
    </section>
  );
}
