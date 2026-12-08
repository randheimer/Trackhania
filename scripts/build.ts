import {mkdir,copyFile} from "node:fs/promises";
import {prepareAudio} from "./audio-assets";
const result=Bun.spawnSync(["cargo","build","--release","--target","wasm32-unknown-unknown","-p","trackhania-sim"],{stdout:"inherit",stderr:"inherit"});
if(result.exitCode!==0)process.exit(result.exitCode);
await mkdir("dist",{recursive:true});
await prepareAudio();
await mkdir("dist/models",{recursive:true});for(const name of ["formula-high","formula-low"])await copyFile("assets/models/"+name+".mesh","dist/models/"+name+".mesh");
await copyFile("target/wasm32-unknown-unknown/release/trackhania_sim.wasm","dist/sim.wasm");
await copyFile("apps/web/index.html","dist/index.html");
await copyFile("apps/web/style.css","dist/style.css");
const bundle=await Bun.build({entrypoints:["apps/web/main.ts","apps/web/sim-worker.ts"],naming:"[name].[ext]",outdir:"dist",target:"browser",minify:true});
if(!bundle.success){for(const log of bundle.logs)console.error(log);process.exit(1);}

// Hash actual built assets; update caches atomically after successful precache.
const assets=["/index.html","/main.js","/sim-worker.js","/style.css","/sim.wasm","/models/formula-high.mesh","/models/formula-low.mesh"];for(const p of ["/audio/engine-low.wav","/audio/engine-mid.wav","/audio/engine-high.wav"])if(await Bun.file("dist"+p).exists())assets.push(p);
const worker=await Bun.file("apps/web/sw.template.js").text();const hash=new Bun.CryptoHasher("sha256");hash.update(worker);for(const p of assets){hash.update(p);hash.update(new Uint8Array(await Bun.file("dist"+p).arrayBuffer()));}const version=hash.digest("hex").slice(0,24);
await Bun.write("dist/sw.js",worker.replace("__BUILD__",version).replace("__ASSETS__",JSON.stringify(assets)));
