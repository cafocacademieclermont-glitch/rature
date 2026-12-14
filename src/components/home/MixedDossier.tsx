import {reviewContexts,selectedForFile} from '@/lib/dossier/reviewContexts.ts';
import { reconcileCategories } from '@/lib/dossier/categoryEvidence.ts';
import { blockKey, reusableBlock, progressEstimate, analysisBlocks } from '@/lib/dossier/analysisCache.ts';
import { directoryStructuralCandidate } from '@/lib/dossier/directory.ts';
import { useState, useRef, useEffect, type ChangeEvent } from 'react';
import { readSource, exportDossier, type Source } from '@/lib/dossier/sources.ts';
import WorkerUrl from '@/workers/nerWorker.ts?worker&url';
import { categoryLabel, defaultMask, type Profile } from '@/lib/dossier/profiles.ts';
import { localDetections, ambiguousTerm } from '@/lib/dossier/localDetection.ts';
import { completeDetectedWords, isGrammaticalFragment } from '@/lib/dossier/terms.ts';
import { documentKind, kindLabel, contextualDetections, locationVariants } from '@/lib/dossier/documentKind.ts';
import { confirmedProfessionalCandidate } from '@/lib/dossier/roster.ts';
import { joinPagesForNer } from '@/models/utils.ts';
import type { GroupedEntity } from '@/types/index.ts';

export function MixedDossier() {
  const [files,setFiles]=useState<File[]>([]);
  const [unreadable,setUnreadable]=useState<Map<File,string>>(new Map());
  const [readable,setReadable]=useState<Set<File>>(new Set());
  const [sources,setSources]=useState<Source[]>([]);
  const [terms,setTerms]=useState<string[]>([]);
  const [profile,setProfile]=useState<Profile>('reinforced');
  const [categories,setCategories]=useState<Record<string,string[]>>({});
  const [excluded,setExcluded]=useState<string[]>([]);
  const [fileExcluded,setFileExcluded]=useState<Record<number,string[]>>({});
  const [manual,setManual]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [keep,setKeep]=useState(false);
  const [review,setReview]=useState(false);
  const worker=useRef<Worker|null>(null);
  useEffect(()=>()=>{worker.current?.terminate();},[]);
  function resetAnalysis(){
    setFileExcluded({});setSources([]);setTerms([]);setCategories({});setExcluded([]);setManual('');setReview(false);setStatus('');setError('');
  }
  function select(e:ChangeEvent<HTMLInputElement>,folder:boolean){
    if(busy)return;
    const all=Array.from(e.target.files??[]);
    const accepted=all.filter(f=>/\.(pdf|docx|xlsx|csv)$/i.test(f.name));
    if(!all.length)return;
    resetAnalysis();
    if(folder){setUnreadable(new Map());setReadable(new Set());}
    setFiles(old=>folder?accepted:[...old,...accepted]);
    setError(all.length!==accepted.length?'Des formats non pris en charge ont été exclus. Ils ne seront pas exportés.':'');
    e.target.value='';
  }
  async function analyse(){
    setBusy(true);setError('');setFileExcluded({});setSources([]);setTerms([]);setCategories({});setExcluded([]);setReview(false);
    let w:Worker|null=null;
    let currentFile:File|undefined;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const deadline=(reject:(reason:Error)=>void,ms:number)=>{clearTimeout(timer);timer=setTimeout(()=>reject(new Error('Délai maximal dépassé')),ms);};
    try{
      const prepared:Source[]=[];
      const failures=new Map<File,string>();const successes=new Set<File>();
      for(const [i,f] of files.entries()){
        setStatus(`Lecture ${i+1}/${files.length}`);
        try{prepared.push(await readSource(f));successes.add(f);}catch(e){failures.set(f,e instanceof Error&&/sans texte exploitable/i.test(e.message)?'Sans texte exploitable':e instanceof Error&&/CSV.*encodage/i.test(e.message)?'Encodage non pris en charge':'Lecture impossible : fichier endommagé, protégé ou format non pris en charge.');}
      }
      setUnreadable(failures);setReadable(successes);
      if(failures.size){setError(`${failures.size} fichier(s) illisible(s) : retirez les fichiers signalés en rouge avant de relancer l’analyse. Aucun export autorisé.`);setStatus('');return;}
      setStatus('Chargement du modèle français');
      const active=new Worker(WorkerUrl,{type:'module'});w=active;worker.current=active;
      await new Promise<void>((resolve,reject)=>{
        deadline(reject,300000);
        active.onerror=()=>reject(new Error('Erreur du moteur IA'));
        active.onmessage=e=>{
          if(e.data.type==='ready')active.postMessage({type:'init',model:'camembertNerPii',preferredBackend:'wasm'});
          if(e.data.type==='initialized'){clearTimeout(timer);resolve();}
          if(e.data.type==='error')reject(new Error('Modèle indisponible'));
          if(e.data.type==='download_progress')setStatus(`Chargement du modèle : ${e.data.percent}%`);
        };
      });
      const found=new Map<string,Set<string>>();
      const allPages=prepared.flatMap(s=>s.text);
      const grammaticalCandidates=new Set<string>();
      for(const [i,s] of prepared.entries()){
        currentFile=files[i];
        const started=Date.now();
        const fileDeadline=started+600000;
        const blockCache=new Map<string,GroupedEntity[]>();
        setStatus(`Analyse ${i+1}/${prepared.length} — ${s.path}`);
        for(const e of [...localDetections(s.text),...(s.local??[]),...contextualDetections(s.text,documentKind(s.text))]){const types=found.get(e.text)??new Set<string>();types.add(e.type);found.set(e.text,types);}
        // Group text into bounded chunks to avoid huge per-cell page lists.
        const splitLines=s.text.flatMap(t=>t.split(/\r?\n|\t| {2,}/u));
        const structuralCache=new Map<string,boolean>();
        const isDirectory=documentKind(s.text)==='directory';
        const professionalCache=new Map<string,boolean>();
        const chunks=analysisBlocks(/\.pdf$/iu.test(s.path)?s.text.map(t=>t.replace(/\n+/gu,' ')):s.nerText?s.nerText.flatMap(t=>t.split(/\r?\n|\t| {2,}/u)):splitLines);
        for(const [chunkIndex,lines] of chunks.entries()){
          setStatus(`Analyse ${i+1}/${prepared.length} — ${s.path} — bloc ${chunkIndex+1}/${chunks.length}${progressEstimate(chunkIndex,chunks.length,Date.now()-started)}`);
          await new Promise<void>(resolve=>setTimeout(resolve,0));
          if(Date.now()>=fileDeadline)throw new Error('Délai maximal dépassé');
          const cached=reusableBlock(blockCache,lines);
          const entities=cached??await new Promise<GroupedEntity[]>((resolve,reject)=>{
            const jobId=crypto.randomUUID();
            deadline(reject,Math.min(120000,Math.max(1,fileDeadline-Date.now())));
            active.onerror=()=>reject(new Error('Erreur du moteur IA'));
            active.onmessage=e=>{if(e.data.jobId!==jobId)return;if(e.data.type==='result'){clearTimeout(timer);resolve(e.data.entities);}if(e.data.type==='error')reject(new Error('Analyse interrompue'));};
            active.postMessage({type:'process',jobId,text:joinPagesForNer(lines)});
          });
          if(!cached)blockCache.set(blockKey(lines),entities);
          for(const e of entities)if(e.type!=='O'&&e.text.trim().length>1){const line=lines[e.page-1]??'';const term=completeDetectedWords(line,e.start,e.end);if(!term)continue;if(['ORG','NOM_SOCIETE','JOBTITLE','JOBAREA','JOBTYPE','PER','NOM_PERSONNE','PRENOM_PERSONNE'].includes(e.type)&&isDirectory&&(structuralCache.has(term)?structuralCache.get(term):(structuralCache.set(term,directoryStructuralCandidate(term,s.text)),structuralCache.get(term))))continue;if(['ORG','NOM_SOCIETE','JOBTITLE','JOBAREA','JOBTYPE'].includes(e.type)&&(professionalCache.has(term)?professionalCache.get(term):(professionalCache.set(term,confirmedProfessionalCandidate(term,splitLines,s.professional??[])),professionalCache.get(term))))continue;if(isGrammaticalFragment(term,line,e.type)){grammaticalCandidates.add(term);continue;}const types=found.get(term)??new Set<string>();types.add(e.type);found.set(term,types);}
        }
      }
      // Retain a candidate if it also occurs outside the confirmed grammatical context.
      for(const term of grammaticalCandidates){if(prepared.some(s=>s.text.flatMap(p=>p.split(/\r?\n|\t| {2,}/u)).some(line=>new RegExp('(?<![\\p{L}\\p{M}])'+term+'(?![\\p{L}\\p{M}])','iu').test(line)&&!isGrammaticalFragment(term,line,'PER')))){const types=found.get(term)??new Set<string>();types.add('PRENOM_PERSONNE');found.set(term,types);}}
      for(const [term,types] of [...found])if([...types].some(t=>['VILLE','LOC','STATE','COUNTRY'].includes(t))){for(const variant of locationVariants(allPages,term)){const existing=found.get(variant)??new Set<string>();for(const type of types)existing.add(type);found.set(variant,existing);}}
      const groups=Object.fromEntries([...found].map(([term,types])=>[term,reconcileCategories(term,[...types])]));
      setCategories(groups);setSources(prepared);setTerms([...found.keys()].sort());setExcluded([...found].filter(([term,types])=>!defaultMask(profile,reconcileCategories(term,[...types]))).map(([term])=>term));setStatus('Analyse terminée : vérifiez les données avant export.');
    }catch(e){if(currentFile){const failed=currentFile;setUnreadable(old=>new Map(old).set(failed,e instanceof Error&&e.message==='Délai maximal dépassé'?'Analyse bloquée — délai maximal dépassé':'Échec de l’analyse IA'));setError(`Analyse interrompue : ${failed.webkitRelativePath||failed.name}. Retirez le fichier signalé ou videz la sélection pour réessayer. Aucun export partiel.`);}else setError('Moteur IA indisponible ou délai de chargement dépassé. Aucun export partiel. Réessayez.');setStatus('');}
    finally{clearTimeout(timer);w?.terminate();worker.current=null;setBusy(false);}
  }
  async function download(index?:number){
    const direct=index!==undefined;
    if(busy||!review||!sources.length||(direct&&!sources[index]))return;
    setBusy(true);setError('');setStatus(direct?'Création du fichier local':'Création du ZIP local');
    try{
      const selected=terms.filter(t=>!excluded.includes(t));
      const extension=sources[index??0].path.split('.').pop()?.toLowerCase()??'';
      const mime:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv;charset=utf-8'};
      if(direct&&!Object.hasOwn(mime,extension))throw new Error('Format non accepté');
      const bytes=direct?await sources[index??0].export(selectedForFile(selected,fileExcluded[index??0]??[])):await exportDossier(sources,selected,keep,fileExcluded);
      const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:direct?mime[extension]:'application/zip'}));
      const a=document.createElement('a');a.href=url;a.download=direct?sources.length===1?`Document_anonymise.${extension}`:`Document_anonymise_${String((index??0)+1).padStart(3,'0')}.${extension}`:'Dossier_anonymise.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setStatus(direct?'Fichier créé. Contrôlez-le avant transmission.':'ZIP créé. Contrôlez chaque fichier avant transmission.');
    }catch{setError('Export interrompu. Aucun fichier partiel n’a été fourni.');}
    finally{setBusy(false);}
  }
  return <section className="rounded-xl border border-border-theme bg-card p-6 flex flex-col gap-4">
    <h2 className="text-2xl font-semibold">Dossier multi-format — expérimental</h2>
    <p>PDF, Word DOCX, Excel XLSX et CSV UTF-8, Windows-1252, Latin-1 et UTF-16. Téléchargement individuel des fichiers indépendants, ou export ZIP avec sous-répertoires. Les fichiers Office sont reconstruits : titres et gras simples, nombres et booléens Excel et certaines formules arithmétiques sont conservés. Les mises en forme complexes, images, objets incorporés et autres formules ne sont pas conservés.</p>
    <p className="text-sm text-fg-muted">Les PDF scannés ne sont pas acceptés. Toutes les images matricielles (photos, signatures numérisées, logos, captures d’écran) sont supprimées à l’export. Les URL de réseaux sociaux reconnues et les liens cliquables PDF sont supprimés automatiquement. Les dessins vectoriels, le texte et les données indirectement identifiantes doivent être vérifiés séparément. Ne pas utiliser sur des données réelles avant validation.</p>
    <fieldset className="border rounded p-3 space-y-2" disabled={busy}>
      <legend className="font-semibold">Profil de traitement</legend>
      <label className="block"><input type="radio" name="dossier-profile" checked={profile==='reinforced'} onChange={()=>{setProfile('reinforced');setExcluded([]);setReview(false);}}/> Anonymisation renforcée — toutes les détections présélectionnées</label>
      <label className="block"><input type="radio" name="dossier-profile" checked={profile==='cv'} onChange={()=>{setProfile('cv');setExcluded(terms.filter(t=>!defaultMask('cv',categories[t]??['MANUAL'])));setReview(false);}}/> CV — conservation du parcours professionnel</label>
      <p className="text-sm text-fg-muted">Le mode CV conserve par défaut les dates générales, employeurs, lieux et intitulés détectés. Vérifiez les dates de naissance et adresses mal classées. Un parcours détaillé peut permettre une réidentification.</p>
    </fieldset>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="border rounded p-3 flex flex-col gap-2"><strong>Sélectionner un ou plusieurs fichiers</strong><span className="text-sm">Ajoutez des fichiers en une ou plusieurs sélections.</span><input aria-label="Ajouter des fichiers" type="file" multiple accept=".pdf,.docx,.xlsx,.csv" disabled={busy} onChange={e=>select(e,false)}/></label>
      <label className="border rounded p-3 flex flex-col gap-2"><strong>Sélectionner un dossier</strong><span className="text-sm">Remplace la sélection par le dossier et ses sous-dossiers.</span><input aria-label="Importer un dossier" type="file" {...{webkitdirectory:''}} multiple disabled={busy} onChange={e=>select(e,true)}/></label>
    </div>
    <div className="flex items-center justify-between gap-2">
      <span>{files.length} fichier(s) sélectionné(s)</span>
      <button type="button" className="underline" disabled={busy||!files.length} onClick={()=>{setFiles([]);setUnreadable(new Map());setReadable(new Set());resetAnalysis();}}>Vider la sélection</button>
    </div>
    <ul aria-label="Fichiers sélectionnés" className="max-h-48 overflow-auto text-sm">{files.map((f,i)=><li key={i} className="flex items-center justify-between gap-2 py-1"><span className="break-all">{f.webkitRelativePath||f.name}{unreadable.has(f)?<strong role="alert" className="block text-red-600">{unreadable.get(f)} — À RETIRER</strong>:readable.has(f)?<span className="block text-green-700">Lisible</span>:null}</span><button type="button" className="shrink-0 rounded border border-red-600 px-3 py-2 font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50" aria-label={`Retirer ${f.webkitRelativePath||f.name}`} disabled={busy} onClick={()=>{setFiles(old=>old.filter((_,index)=>index!==i));setUnreadable(old=>{const next=new Map(old);next.delete(f);return next;});setReadable(old=>{const next=new Set(old);next.delete(f);return next;});resetAnalysis();}}>Retirer</button></li>)}</ul>
    {unreadable.size>0&&<button type="button" className="rounded border border-red-700 bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50" disabled={busy} onClick={()=>{setFiles(old=>old.filter(f=>!unreadable.has(f)));setUnreadable(new Map());resetAnalysis();}}>Retirer tous les fichiers illisibles ({unreadable.size})</button>}
    <button type="button" className="rounded bg-teal-700 text-white p-3 disabled:opacity-50" disabled={busy||!files.length||unreadable.size>0} onClick={()=>void analyse()}>Analyser les {files.length} fichiers</button>
    {status&&<p role="status">{status}</p>}{error&&<p role="alert" className="text-red-600">{error}</p>}
    {sources.length>0&&<div className="flex flex-col gap-3">
      <h3 className="font-semibold">Informations à masquer dans tout le dossier</h3>
      <ul className="text-sm">{sources.map((s,i)=><li key={i}>{s.path} — {kindLabel[documentKind(s.text)]}</li>)}</ul>
      <div className="border rounded p-3 space-y-2">
        <h4 className="font-semibold">Catégories à masquer</h4>
        {[...new Set(terms.flatMap(t=>(categories[t]??['MANUAL']).map(categoryLabel)))].sort().map(label=>{
          const members=terms.filter(t=>(categories[t]??['MANUAL']).map(categoryLabel).includes(label));
          const count=members.filter(t=>!excluded.includes(t)).length;
          return <div key={label} className="flex flex-wrap items-center justify-between gap-2 border-b border-border-theme py-2 last:border-b-0"><span className="flex-1">{label} ({count}/{members.length})</span><div role="group" aria-label={label} className="inline-flex gap-1"><button type="button" aria-pressed={count===members.length} aria-label={`Masquer ${label}`} className={`rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50 ${count===members.length?'bg-teal-700 text-white border-teal-700':'border-border-theme bg-card'}`} disabled={busy} onClick={()=>{setExcluded(old=>old.filter(t=>!members.includes(t)));setReview(false);}}>Masquer</button><button type="button" aria-pressed={count===0} aria-label={`Conserver ${label}`} className={`rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50 ${count===0?'bg-slate-700 text-white border-slate-700':'border-border-theme bg-card'}`} disabled={busy} onClick={()=>{setExcluded(old=>[...new Set([...old,...members])]);setReview(false);}}>Conserver</button></div>{count>0&&count<members.length&&<span className="text-xs text-fg-muted w-full">Sélection partielle</span>}</div>;
        })}
      </div>
      <div className="max-h-64 overflow-auto">{terms.map(t=><label key={t} className="block break-all"><input type="checkbox" disabled={busy} checked={!excluded.includes(t)} onChange={e=>{setReview(false);setExcluded(old=>e.target.checked?old.filter(x=>x!==t):[...old,t]);}}/> {t} <span className="text-xs text-fg-muted">({(categories[t]??['MANUAL']).map(categoryLabel).join(', ')}){ambiguousTerm(t,categories[t]??[])?' — détection courte à vérifier':''}</span></label>)}</div>
      <details><summary>Corriger les faux positifs par fichier (contexte des mots courts)</summary><p className="text-sm">Par défaut toutes les occurrences sélectionnées restent masquées. Ne conservez un terme dans un fichier que si toutes ses occurrences y sont non identifiantes.</p>{terms.filter(t=>/^(?:le|la|les|de|du|des|un|une|et|ou|ne|pas)$/iu.test(t)&&!excluded.includes(t)).map(t=><details key={t}><summary>{t}</summary>{sources.map((s,i)=>{const contexts=reviewContexts(s.text,t);return contexts.length>0?<div key={i} className="border rounded p-2"><strong>{s.path}</strong><pre className="whitespace-pre-wrap max-h-48 overflow-auto">{contexts.join('\n')}</pre><label><input type="checkbox" disabled={busy} checked={(fileExcluded[i]??[]).includes(t)} onChange={e=>{setFileExcluded(old=>({...old,[i]:e.target.checked?[...new Set([...(old[i]??[]),t])]:(old[i]??[]).filter(x=>x!==t)}));setReview(false);}}/> Conserver ce terme dans ce fichier uniquement</label></div>:null;})}</details>)}</details>
      <label>Ajouter une information oubliée <input className="border rounded p-2" value={manual} disabled={busy} onChange={e=>setManual(e.target.value)}/></label>
      <button type="button" disabled={busy||manual.trim().length<2} onClick={()=>{setTerms(old=>[...new Set([...old,manual.trim()])].sort());setCategories(old=>({...old,[manual.trim()]:[...new Set([...(old[manual.trim()]??[]),'MANUAL'])]}));setExcluded(old=>old.filter(x=>x!==manual.trim()));setManual('');setReview(false);}}>Ajouter</button>
      <details><summary>Consulter les textes extraits avant export</summary>{sources.map((s,i)=><details key={`${s.path}-${i}`}><summary>{s.path}</summary><pre className="whitespace-pre-wrap max-h-64 overflow-auto">{s.text.join('\n')}</pre></details>)}</details>
      <label><input type="checkbox" disabled={busy} checked={keep} onChange={e=>{setKeep(e.target.checked);setReview(false);}}/> Conserver les noms de répertoires d’origine sauf termes sélectionnés (vérifier les autres noms identifiants)</label>
      <label><input type="checkbox" disabled={busy} checked={review} onChange={e=>setReview(e.target.checked)}/> J’ai vérifié les textes et les informations à masquer.</label>
      {<div className="flex flex-col gap-2"><h4 className="font-semibold">Téléchargements individuels</h4><p className="text-sm">Vérifiez quelques fichiers anonymisés avant d’exporter le ZIP complet.</p>{sources.map((s,i)=><div key={i} className="flex flex-wrap items-center justify-between gap-2"><span className="break-all text-sm">{s.path}</span><button type="button" className="rounded bg-teal-700 text-white p-3 disabled:opacity-50" disabled={busy||!review} onClick={()=>void download(i)}>Télécharger le fichier{sources.length>1?` ${i+1}`:''} anonymisé (.{s.path.split('.').pop()?.toLowerCase()})</button></div>)}</div>}
      <button type="button" className="rounded bg-teal-700 text-white p-3 disabled:opacity-50" disabled={busy||!review} onClick={()=>void download()}>Exporter le ZIP</button>
    </div>}
  </section>;
}
