import {mkdir,copyFile} from "node:fs/promises";
import {join} from "node:path";
import {prepareAudio} from "./audio-assets";
import {carAssetNames,carAtlasPath,fallbackCarAssetNames} from "../apps/web/car-asset";
const models=[...carAssetNames,...fallbackCarAssetNames];
const outDir=process.env.TRACKHANIA_DIST_DIR??"dist";
const result=Bun.spawnSync(["cargo","build","--release","--target","wasm32-unknown-unknown","-p","trackhania-sim"],{stdout:"inherit",stderr:"inherit"});
if(result.exitCode!==0)process.exit(result.exitCode);
await mkdir(outDir,{recursive:true});
await prepareAudio(outDir);
await mkdir(join(outDir,"models"),{recursive:true});for(const name of models)await copyFile("assets/models/"+name+".mesh",join(outDir,"models",name+".mesh"));
await copyFile("assets"+carAtlasPath,join(outDir,carAtlasPath.slice(1)));
await copyFile("target/wasm32-unknown-unknown/release/trackhania_sim.wasm",join(outDir,"sim.wasm"));
await copyFile("apps/web/index.html",join(outDir,"index.html"));
await copyFile("apps/web/style.css",join(outDir,"style.css"));
const bundle=await Bun.build({entrypoints:["apps/web/main.ts","apps/web/sim-worker.ts"],naming:"[name].[ext]",outdir:outDir,target:"browser",minify:true});
if(!bundle.success){for(const log of bundle.logs)console.error(log);process.exit(1);}

// Hash actual built assets; update caches atomically after successful precache.
const assets=["/index.html","/main.js","/sim-worker.js","/style.css","/sim.wasm",carAtlasPath,...models.map(name=>"/models/"+name+".mesh")];for(const p of ["/audio/engine-low.wav","/audio/engine-mid.wav","/audio/engine-high.wav"])if(await Bun.file(join(outDir,p.slice(1))).exists())assets.push(p);
const worker=await Bun.file("apps/web/sw.template.js").text();const hash=new Bun.CryptoHasher("sha256");hash.update(worker);for(const p of assets){hash.update(p);hash.update(new Uint8Array(await Bun.file(join(outDir,p.slice(1))).arrayBuffer()));}const version=hash.digest("hex").slice(0,24);
await Bun.write(join(outDir,"sw.js"),worker.replace("__BUILD__",version).replace("__ASSETS__",JSON.stringify(assets)));
