// Decode locally; legacy Latin-1 and Windows-1252 overlap and cannot always be distinguished.
export function decodeCsv(bytes:Uint8Array):string{
 let text:string;
 const decode=(encoding:string)=>new TextDecoder(encoding,{fatal:true}).decode(bytes);
 try{
  if(bytes[0]===255&&bytes[1]===254&&bytes[2]===0&&bytes[3]===0||bytes[0]===0&&bytes[1]===0&&bytes[2]===254&&bytes[3]===255)throw new Error('UTF-32');
  if(bytes[0]===255&&bytes[1]===254)text=decode('utf-16le');
  else if(bytes[0]===254&&bytes[1]===255)text=decode('utf-16be');
  else {
   let even=0,odd=0;const n=Math.min(bytes.length,4096);
   for(let i=0;i<n;i++)if(bytes[i]===0){if(i%2)odd++;else even++;}
   if(n>=4&&n%2===0&&odd>n/5&&even===0)text=decode('utf-16le');
   else if(n>=4&&n%2===0&&even>n/5&&odd===0)text=decode('utf-16be');
   else {try{text=decode('utf-8');}catch{if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)throw new Error('UTF-8 invalide');text=decode('windows-1252');}}
  }
 }catch{throw new Error('CSV : encodage non pris en charge');}
 if(!text.trim()||!/[\p{L}\p{N}]/u.test(text))throw new Error('CSV sans texte exploitable');
 if([...text].some(c=>{const n=c.charCodeAt(0);return (n<32&&n!==9&&n!==10&&n!==13)||(n>=127&&n<=159)||n===65533;}))throw new Error('CSV : encodage non pris en charge');
 return text;
}
