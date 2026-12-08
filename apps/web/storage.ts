// Versioned IndexedDB storage with in-memory synchronous reads after hydration.
// Legacy localStorage is read only for migration; fallback remains available.
const NAME="trackhania",STORE="data",PREFIX="trackhania:";
let db:IDBDatabase|undefined;
const cache=new Map<string,string>();
let mode="memory";
function legacy(){try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(PREFIX)){const v=localStorage.getItem(k);if(v!==null)cache.set(k,v);}}mode="localStorage";}catch{}}
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open(NAME,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE);};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Database blocked"));});}
function hydrate(d:IDBDatabase):Promise<void>{return new Promise((resolve,reject)=>{const tx=d.transaction(STORE,"readwrite"),s=tx.objectStore(STORE),r=s.openCursor(),present=new Set<string>();r.onsuccess=()=>{const c=r.result;if(c){if(typeof c.key==="string"&&typeof c.value==="string"&&c.key.startsWith(PREFIX)){cache.set(c.key,c.value);present.add(c.key);}c.continue();}else for(const [k,v] of cache)if(!present.has(k))s.put(v,k);};tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
export async function initStorage(){legacy();try{const d=await open();await hydrate(d);db=d;mode="IndexedDB";d.onversionchange=()=>{d.close();db=undefined;mode="localStorage";};}catch{db?.close();db=undefined;}return mode;}
function fallback(k:string,v:string){try{localStorage.setItem(k,v);}catch{mode="memory";}}
export const storage={getItem(k:string){return cache.get(k)??null;},setItem(k:string,v:string){cache.set(k,v);if(!db){fallback(k,v);return;}try{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(v,k);tx.onabort=()=>{fallback(k,v);mode="localStorage";};}catch{fallback(k,v);mode="localStorage";}}};
