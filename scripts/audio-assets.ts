import {mkdir,copyFile} from "node:fs/promises";
// Source: domasx2, CC0. Exact file links listed on the LPC mirror.
const hosts=["https://opengameart.org/sites/default/files/","https://lpc.opengameart.org/sites/default/files/"];
const files=[["engine-low.wav","loop_0.wav"],["engine-mid.wav","loop_2_0.wav"],["engine-high.wav","loop_5_0.wav"]];
function valid(bytes:Uint8Array){return bytes.length>=44&&bytes.length<=2_000_000&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WAVE";}
export async function prepareAudio(){
 await mkdir("assets/audio",{recursive:true});await mkdir("dist/audio",{recursive:true});
 await Promise.all(files.map(async([name,remote])=>{
  const local="assets/audio/"+name;
  try{
   const cached=Bun.file(local);let ok=await cached.exists()&&valid(new Uint8Array(await cached.arrayBuffer()));
   if(!ok)for(const host of hosts){try{
    const response=await fetch(host+remote,{signal:AbortSignal.timeout(6000)});if(!response.ok)continue;
    const bytes=new Uint8Array(await response.arrayBuffer());if(!valid(bytes))continue;
    await Bun.write(local,bytes);ok=true;break;
   }catch{}}
   if(ok){await copyFile(local,"dist/audio/"+name);console.log("Engine sample: "+name);}
   else console.warn("Recording unavailable: "+name+". Offline synthesized motor fallback is enabled.");
  }catch(e){console.warn("Engine sample error: "+name+" "+String(e));}
 }));
}
