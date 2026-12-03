import { createRoot } from 'react-dom/client';
import { MixedDossier } from '@/components/home/MixedDossier.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <main className="mx-auto max-w-4xl p-6 space-y-6">
    <h1 className="text-3xl font-semibold">Rature — démonstration CAFoC</h1>
    <p className="rounded border border-amber-500 p-4">Version expérimentale publique. Utiliser uniquement des documents fictifs. Ne pas traiter de dossiers réels.</p>
    <MixedDossier />
    <footer className="text-sm text-fg-muted"><a className="underline" href="https://github.com/cafocacademieclermont-glitch/rature/tree/rature-dossiers">Code source et licence AGPL-3.0</a></footer>
  </main>,
);
