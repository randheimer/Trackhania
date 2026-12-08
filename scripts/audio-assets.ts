import {mkdir,copyFile} from "node:fs/promises";
// CC0, domasx2: https://opengameart.org/content/racing-car-engine-sound-loops
const source="https://opengameart.org/sites/default/files/";
const files=[["engine-low.wav","loop_0.wav"],["engine-mid.wav","loop_2_0.wav"],["engine-high.wav","loop_5_0.wav"]];
export async function prepareAudio(){
 await mkdir("assets/audio",{recursive:true});await mkdir("dist/audio",{recursive:true});
 await Promise.all(files.map(async ([name,remote])=>{
  const local="assets/audio/"+name;
  try{
   if(!await Bun.file(local).exists()){
    const response=await fetch(source+remote,{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error("HTTP "+response.status);
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length<44||bytes.length>2_000_000||String.fromCharCode(...bytes.slice(0,4))!=="RIFF"||String.fromCharCode(...bytes.slice(8,12))!=="WAVE")throw Error("Invalid WAV");
    await Bun.write(local,bytes);
   }
   await copyFile(local,"dist/audio/"+name);
  }catch(e){console.warn("Audio sample unavailable: "+name+" ("+String(e)+"). Place the licensed WAV in assets/audio and rebuild.");}
 }));
}
