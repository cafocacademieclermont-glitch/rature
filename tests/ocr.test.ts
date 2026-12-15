import {test,expect} from 'bun:test';
import {ocrBoxes} from '../src/lib/dossier/ocrGeometry.ts';
test('OCR: identité composée, mot ordinaire conservé',()=>{
 const words=['Mme','La','Fontaine','responsable','de','la','formation'].map((text,i)=>({text,confidence:99,bbox:{x0:i*20,y0:0,x1:i*20+19,y1:15}}));
 expect(ocrBoxes({text:words.map(w=>w.text).join(' '),lines:[words]},['La Fontaine'])).toEqual([words[1].bbox,words[2].bbox]);
});

import {pdfTextStatus} from '../src/lib/dossier/pdfTextStatus.ts';
test('PDF text with small illustrations stays native; scans remain OCR',()=>{expect(pdfTextStatus('Jean Dupont - Texte public a conserver\nhttps://linkedin.com/in/profil-fictif',2,0.01)).toBe('text');expect(pdfTextStatus('Date de mise a jour',1,0.9)).toBe('partial');expect(pdfTextStatus('',1,0.01)).toBe('empty');});
