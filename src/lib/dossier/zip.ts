// ZIP store writer and bounded ZIP reader for local OOXML processing.
export type ZipEntry = { name: string; data: Uint8Array };
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const LIMIT = 150 * 1024 * 1024;
function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
export function safePath(path: string) {
  const parts = path.replaceAll('\\', '/').split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || (p.includes(':') || Array.from(p).some(c => c.charCodeAt(0) < 32)))) throw new Error('Chemin non sûr');
  return parts.join('/');
}
export function writeZip(entries: ZipEntry[]): Uint8Array<ArrayBuffer> {
  const names = new Set<string>();
  const chunks: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0, centralSize = 0;
  if (entries.length > 65535) throw new Error('Trop de fichiers');
  for (const entry of entries) {
    const name = enc.encode(safePath(entry.name));
    const key = entry.name.toLowerCase();
    if (names.has(key) || name.length > 65535) throw new Error('Chemin en double ou trop long');
    names.add(key);
    const size = entry.data.length, crc = crc32(entry.data);
    if (offset + size > LIMIT) throw new Error('Archive trop volumineuse');
    const l = new Uint8Array(30 + name.length), a = new DataView(l.buffer);
    a.setUint32(0, 0x04034b50, true); a.setUint16(4, 20, true); a.setUint16(6, 0x800, true);
    a.setUint16(12, 0x21, true); a.setUint32(14, crc, true); a.setUint32(18, size, true); a.setUint32(22, size, true);
    a.setUint16(26, name.length, true); l.set(name, 30);
    const c = new Uint8Array(46 + name.length), v = new DataView(c.buffer);
    v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x800, true);
    v.setUint16(14, 0x21, true); v.setUint32(16, crc, true); v.setUint32(20, size, true); v.setUint32(24, size, true);
    v.setUint16(28, name.length, true); v.setUint32(42, offset, true); c.set(name, 46);
    chunks.push(l, entry.data); central.push(c); offset += l.length + size; centralSize += c.length;
  }
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true);
  v.setUint32(12, centralSize, true); v.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let p = 0;
  for (const chunk of [...chunks, ...central, end]) { out.set(chunk, p); p += chunk.length; }
  return out;
}
export async function readZip(bytes: Uint8Array): Promise<ZipEntry[]> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < Math.max(0, bytes.length - 65557)) throw new Error('ZIP invalide');
  if (v.getUint16(end+4,true) || v.getUint16(end+6,true)) throw new Error('ZIP fractionné non pris en charge');
  const count = v.getUint16(end+10,true);
  let pos = v.getUint32(end+16,true), total = 0;
  const entries: ZipEntry[] = [], names = new Set<string>();
  if (count > 10000) throw new Error('Trop de fichiers');
  for (let i=0;i<count;i++) {
    if (v.getUint32(pos,true)!==0x02014b50) throw new Error('ZIP invalide');
    const flags=v.getUint16(pos+8,true), method=v.getUint16(pos+10,true), crc=v.getUint32(pos+16,true);
    const compressed=v.getUint32(pos+20,true), size=v.getUint32(pos+24,true);
    const n=v.getUint16(pos+28,true), extra=v.getUint16(pos+30,true), comment=v.getUint16(pos+32,true), local=v.getUint32(pos+42,true);
    const name=dec.decode(bytes.subarray(pos+46,pos+46+n)); pos+=46+n+extra+comment;
    if (name.endsWith('/')) continue;
    safePath(name);
    if (names.has(name) || flags&1 || (method!==0 && method!==8) || (total+=size)>LIMIT) throw new Error('ZIP non pris en charge');
    names.add(name);
    if(v.getUint32(local,true)!==0x04034b50) throw new Error('ZIP invalide');
    const start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);
    if(start+compressed>bytes.length) throw new Error('ZIP tronqué');
    const raw=bytes.slice(start,start+compressed);
    let data: Uint8Array=raw;
    if(method===8) {
      const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const parts: Uint8Array[]=[]; let length=0;
      try { for (;;) { const x=await reader.read(); if(x.done) break; length+=x.value.length; if(length>size) throw new Error('ZIP trop volumineux'); parts.push(x.value); } }
      finally { await reader.cancel(); reader.releaseLock(); }
      data=new Uint8Array(length); let at=0; for(const part of parts){data.set(part,at); at+=part.length;}
    }
    if(data.length!==size || crc32(data)!==crc) throw new Error('ZIP corrompu');
    entries.push({name,data});
  }
  return entries;
}
