// LAN browsers expose secure randomness even when randomUUID is HTTPS-only.
export function lanUUID():`${string}-${string}-${string}-${string}-${string}` {
 const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');return (h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)) as ReturnType<typeof lanUUID>;
}
if(typeof globalThis.crypto?.randomUUID!=='function'&&typeof globalThis.crypto?.getRandomValues==='function')Object.defineProperty(globalThis.crypto,'randomUUID',{value:lanUUID,configurable:true});
