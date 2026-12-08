import {mkdir,copyFile} from "node:fs/promises";
import {prepareAudio} from "./audio-assets";
const result=Bun.spawnSync(["cargo","build","--release","--target","wasm32-unknown-unknown","-p","trackhania-sim"],{stdout:"inherit",stderr:"inherit"});
if(result.exitCode!==0)process.exit(result.exitCode);
await mkdir("dist",{recursive:true});
await prepareAudio();
await copyFile("target/wasm32-unknown-unknown/release/trackhania_sim.wasm","dist/sim.wasm");
await copyFile("apps/web/index.html","dist/index.html");
await copyFile("apps/web/style.css","dist/style.css");
const bundle=await Bun.build({entrypoints:["apps/web/main.ts"],outdir:"dist",target:"browser",minify:true});
if(!bundle.success){for(const log of bundle.logs)console.error(log);process.exit(1);}
