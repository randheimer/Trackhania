import {mkdir,copyFile,rm} from "node:fs/promises";
import {join} from "node:path";
const files=["engine-low.wav","engine-mid.wav","engine-high.wav"];
export async function prepareAudio(outDir="dist"){
 const audioDir=join(outDir,"audio");
 await mkdir(audioDir,{recursive:true});
 for(const name of files){const path="assets/audio/"+name;const f=Bun.file(path);try{
  const bytes=new Uint8Array(await f.arrayBuffer());if(bytes.length<44||String.fromCharCode(...bytes.slice(0,4))!=="RIFF"||String.fromCharCode(...bytes.slice(8,12))!=="WAVE")throw Error("Invalid WAV");
  await copyFile(path,join(audioDir,name));console.log("Local engine sample: "+name);
 }catch(e){await rm(join(audioDir,name),{force:true});console.warn("Recording unavailable; synthesized fallback: "+name);}}
}
