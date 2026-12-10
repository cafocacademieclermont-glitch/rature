// Only identical complete blocks are reusable: preserve surrounding NER context.
export function blockKey(lines:string[]):string{return JSON.stringify(lines);}
export function reusableBlock<T>(cache:Map<string,T>,lines:string[]):T|undefined{return cache.get(blockKey(lines));}

 // Only self-contained arithmetic with a short numeric cache, in a clearly aggregate column.
export function skipFormulaNer(formula:string,value:string,header:string):boolean{
 return /^[0-9+*/(). -]+$/.test(formula)&&formula.length<=200&&/^-?\d{1,4}(?:[.,]\d{1,2})?$/.test(value)&&/^(?:total|somme|moyenne|montant total|sous-total)$/iu.test(header.trim());
}
export function progressEstimate(done:number,total:number,elapsedMs:number):string{
 if(done<2||done>=total)return '';
 const seconds=Math.ceil(elapsedMs/done*(total-done)/1000);
 return ' — reste estimé : '+Math.ceil(seconds/60)+' min';
}
