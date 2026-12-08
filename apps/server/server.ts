const files:Record<string,string>={"/":"index.html","/index.html":"index.html","/main.js":"main.js","/style.css":"style.css","/sim.wasm":"sim.wasm","/audio/engine-low.wav":"audio/engine-low.wav","/audio/engine-mid.wav":"audio/engine-mid.wav","/audio/engine-high.wav":"audio/engine-high.wav"};
const server=Bun.serve({hostname:"127.0.0.1",port:Number(process.env.PORT??3000),async fetch(req){
 const path=new URL(req.url).pathname;
 if(req.method!=="GET"&&req.method!=="HEAD")return new Response("Method not allowed",{status:405});
 const file=Object.hasOwn(files,path)?files[path]:undefined; if(!file)return new Response("Not found",{status:404});
 const body=Bun.file("dist/"+file);if(!await body.exists())return new Response("Run bun run build first",{status:503});
 const mime:Record<string,string>={"index.html":"text/html; charset=utf-8","main.js":"text/javascript; charset=utf-8","style.css":"text/css; charset=utf-8","sim.wasm":"application/wasm"};
 return new Response(req.method==="HEAD"?null:body,{headers:{"Content-Type":file.endsWith(".wav")?"audio/wav":mime[file],"Cache-Control":"no-cache","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}});
console.log("Trackhania: "+server.url);
