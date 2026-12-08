import {mkdir,copyFile,rm} from "node:fs/promises";
const files=["engine-low.wav","engine-mid.wav","engine-high.wav"];
export async function prepareAudio(){
 await mkdir("dist/audio",{recursive:true});
 for(const name of files){const path="assets/audio/"+name;const f=Bun.file(path);try{
  const bytes=new Uint8Array(await f.arrayBuffer());if(bytes.length<44||String.fromCharCode(...bytes.slice(0,4))!=="RIFF"||String.fromCharCode(...bytes.slice(8,12))!=="WAVE")throw Error("Invalid WAV");
  await copyFile(path,"dist/audio/"+name);console.log("Local engine sample: "+name);
 }catch(e){await rm("dist/audio/"+name,{force:true});console.warn("Recording unavailable; synthesized fallback: "+name);}}
}
