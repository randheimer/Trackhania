// Generated asset inventory and cache version supplied by build.
const CACHE="trackhania-__BUILD__";
const ASSETS=__ASSETS__;
const URLS=new Set(ASSETS);
self.addEventListener("install",event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS.map(p=>new Request(p,{cache:"reload"})));})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith("trackhania-")&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener("fetch",event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=="GET"||u.origin!==self.location.origin||req.headers.has("range"))return;
 const path=req.mode==="navigate"&&(u.pathname==="/"||u.pathname==="/index.html")?"/index.html":u.pathname;
 if(!URLS.has(path))return;
 event.respondWith((async()=>{const c=await caches.open(CACHE);const cached=await c.match(path);return cached??fetch(req);})());
});
