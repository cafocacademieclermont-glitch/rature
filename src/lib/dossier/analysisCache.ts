// Only identical complete blocks are reusable: preserve surrounding NER context.
export function blockKey(lines:string[]):string{return JSON.stringify(lines);}
export function reusableBlock<T>(cache:Map<string,T>,lines:string[]):T|undefined{return cache.get(blockKey(lines));}
