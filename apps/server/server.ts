import {leaderboard} from "./leaderboard";
import {tracks} from "../web/tracks";
import {carAssetNames,carAtlasPath,fallbackCarAssetNames} from "../web/car-asset";
import {raceSocket,type Client} from "./rooms";
import {portalEnabled,portalSession,verifyPortal} from "./portal";
const files:Record<string,string>={"/":"index.html","/index.html":"index.html","/main.js":"main.js","/sim-worker.js":"sim-worker.js","/style.css":"style.css","/sim.wasm":"sim.wasm","/sw.js":"sw.js","/audio/engine-low.wav":"audio/engine-low.wav","/audio/engine-mid.wav":"audio/engine-mid.wav","/audio/engine-high.wav":"audio/engine-high.wav"};
for(const name of [...carAssetNames,...fallbackCarAssetNames])files["/models/"+name+".mesh"]="models/"+name+".mesh";
files[carAtlasPath]=carAtlasPath.slice(1);
const server=Bun.serve<Client,{}>({hostname:process.env.HOST??"127.0.0.1",port:Number(process.env.PORT??3000),websocket:{...raceSocket,maxPayloadLength:2048,idleTimeout:120},async fetch(req,server){
 const url=new URL(req.url),path=url.pathname;
 if(path==="/api/leaderboard"&&req.method==="GET"){const q=url.searchParams.get("map"),map=q===null?NaN:Number(q);if(!Number.isInteger(map)||map<0||map>=tracks.length)return new Response("Invalid map",{status:400});return Response.json(leaderboard(map),{headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}}); }
 if(path==="/api/portal/identity"&&req.method==="GET")return portalSession(req);
 if(path==="/race"){const origin=req.headers.get("origin");if(origin&&origin!==new URL(req.url).origin)return new Response("Forbidden",{status:403});let portal; if(portalEnabled){try{portal=await verifyPortal(req.headers.get("cookie")??"");if(!portal)return new Response("Portal session required",{status:401});}catch{return new Response("Portal unavailable",{status:503});}}if(server.upgrade(req,{data:{id:crypto.randomUUID(),name:"",room:"",last:0,portal:portal??undefined}}))return;return new Response("Upgrade required",{status:426});}
 if(req.method!=="GET"&&req.method!=="HEAD")return new Response("Method not allowed",{status:405});
 const file=Object.hasOwn(files,path)?files[path]:undefined; if(!file)return new Response("Not found",{status:404});
 const body=Bun.file("dist/"+file);if(!await body.exists())return new Response("Run bun run build first",{status:503});
 const mime:Record<string,string>={"index.html":"text/html; charset=utf-8","main.js":"text/javascript; charset=utf-8","sim-worker.js":"text/javascript; charset=utf-8","style.css":"text/css; charset=utf-8","sim.wasm":"application/wasm","sw.js":"text/javascript; charset=utf-8"};
 return new Response(req.method==="HEAD"?null:body,{headers:{"Content-Type":file.endsWith(".wav")?"audio/wav":file.endsWith(".mesh")?"application/octet-stream":file.endsWith(".png")?"image/png":mime[file],"Cache-Control":"no-cache","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; connect-src 'self' ws: wss:; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}});
console.log("Trackhania: "+server.url);
