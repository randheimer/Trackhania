import {makeRenderer} from "./renderer";
import type {Vec} from "./math";
import {tracks,medalFor} from "./tracks";
import {Recorder,loadRecord,saveRecord,poseAt} from "./replay";
type Sim={reset():void;respawn():void;step(g:number,b:number,s:number):void;state(i:number):number;track_x(i:number):number;track_z(i:number):number;select_track(i:number):void;track_surface(i:number):number};
const el=(s:string)=>document.querySelector<HTMLElement>(s)!;
const message=el("#message"),speedEl=el("#speed"),timeEl=el("#time"),cpEl=el("#cp"),bestEl=el("#best");
const fmt=(ticks:number)=>{const ms=Math.floor(ticks*1000/120),m=Math.floor(ms/60000),s=Math.floor(ms/1000)%60;return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")+"."+String(ms%1000).padStart(3,"0");};
async function main(){
 const response=await fetch("/sim.wasm");if(!response.ok)throw new Error("WASM konnte nicht geladen werden.");
 const {instance}=await WebAssembly.instantiate(await response.arrayBuffer());
 const sim=instance.exports as unknown as Sim;
 let map=0;const select=document.querySelector<HTMLSelectElement>("#track")!;
 tracks.forEach((t,i)=>{const option=new Option(String(i+1).padStart(2,"0")+" / "+t.name,i.toString());select.add(option);});
 const points=():Vec[]=>Array.from({length:128},(_,i)=>[sim.track_x(i),0,sim.track_z(i)]);
 const surfaces=()=>Array.from({length:128},(_,i)=>sim.track_surface(i));
 const renderer=await makeRenderer(document.querySelector<HTMLCanvasElement>("#game")!,points(),surfaces());
 const ghostToggle=document.querySelector<HTMLInputElement>("#ghost")!;
 const medalEl=el("#medal"),surfaceEl=el("#surface");
 const held=new Set<string>();let paused=false,close=false,last=performance.now(),acc=0,recorded=false;
 let record=loadRecord(map),recorder=new Recorder(),raceGhost=record;
 const updateBest=()=>{bestEl.textContent=record?fmt(record.ticks):"–";medalEl.textContent=medalFor(map,record?.ticks??0);};
 updateBest();
 const snap=()=>[sim.state(0),sim.state(1),sim.state(2),sim.state(3)];
 let prev=snap(),curr=prev.slice();
 const sync=()=>{acc=0;prev=snap();curr=prev.slice();renderer.resetCamera();};
 const begin=()=>{paused=false;recorded=false;held.clear();sync();recorder=new Recorder();recorder.add(0,curr[0],curr[1],curr[2],true);raceGhost=record;};
 const reset=()=>{sim.reset();begin();};
 begin();
 select.addEventListener("change",()=>{map=Number(select.value);sim.select_track(map);renderer.setTrack(points(),surfaces());record=loadRecord(map);updateBest();begin();select.blur();});
 el("#restart").addEventListener("click",reset);
 const control=new Set(["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowLeft","ArrowRight","ArrowDown","Space","KeyR","Backspace","KeyC","Escape"]);
 addEventListener("keydown",e=>{
  if(e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement||!control.has(e.code))return;e.preventDefault();held.add(e.code);if(e.repeat)return;
  if(e.code==="KeyR")reset();
  if(e.code==="Backspace"){sim.respawn();sync();}
  if(e.code==="KeyC"){close=!close;renderer.resetCamera();}
  if(e.code==="Escape"){paused=!paused;held.clear();acc=0;}
 });
 addEventListener("keyup",e=>held.delete(e.code));
 const pause=()=>{held.clear();paused=true;acc=0;};
 addEventListener("blur",pause);document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();});
 const down=(...keys:string[])=>keys.some(k=>held.has(k));
 function frame(now:number){
  const dt=Math.max(0,(now-last)/1000);last=now;
  if(dt>.1){paused=true;acc=0;held.clear();}
  const gamepad=navigator.getGamepads?.()[0];const axis=gamepad?.axes[0]??0;
  const gas=Math.max(Number(down("KeyW","ArrowUp")),gamepad?.buttons[7]?.value??0);
  const brake=Math.max(Number(down("KeyS","ArrowDown","Space")),gamepad?.buttons[6]?.value??0);
  const steer=Math.max(-1,Math.min(1,Number(down("KeyA","ArrowLeft"))-Number(down("KeyD","ArrowRight"))-(Math.abs(axis)>.12?axis:0)));
  if(!paused){acc+=Math.min(dt,.1);let steps=0;while(acc>=1/120&&steps<12){
   prev=curr;sim.step(gas,brake,steer);curr=snap();
   if(sim.state(4)>0&&!recorded)recorder.add(sim.state(4),curr[0],curr[1],curr[2],sim.state(6)>0);
   if(Math.hypot(curr[0]-prev[0],curr[1]-prev[1])>5){prev=curr.slice();renderer.resetCamera();}
   acc-=1/120;steps++;
  }}
  const alpha=paused?1:Math.min(1,acc*120);
  const yawDelta=Math.atan2(Math.sin(curr[2]-prev[2]),Math.cos(curr[2]-prev[2]));
  renderer.draw(prev[0]+(curr[0]-prev[0])*alpha,prev[1]+(curr[1]-prev[1])*alpha,prev[2]+yawDelta*alpha,curr[3],Math.min(dt,.1),close,ghostToggle.checked?poseAt(raceGhost,Math.max(0,sim.state(4)-1+alpha)):undefined);
  const ticks=sim.state(4),cp=sim.state(5),finished=sim.state(6)>0;
  speedEl.textContent=String(Math.round(curr[3]));timeEl.textContent=fmt(ticks);cpEl.textContent=Math.min(3,cp)+" / 3";
  if(finished&&!recorded){recorded=true;if(!record||ticks<record.ticks){record=recorder.finish(ticks);saveRecord(map,record);updateBest();}}
  const boost=sim.state(9)>0;surfaceEl.textContent=boost?"TURBO":(["Asphalt","Erde","Eis","Turbo","Gras"][sim.state(8)]??"Asphalt");surfaceEl.classList.toggle("boost",boost);
  message.textContent=paused?"Pause · ESC zum Fortsetzen":finished?"Ziel! "+fmt(ticks)+" · "+medalFor(map,ticks)+" · R für neuen Versuch":!ticks?"W / ↑ zum Starten":sim.state(7)>0?"Abseits der Strecke":"";
  requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
}
void main().catch(e=>{message.textContent=e instanceof Error?e.message:String(e);console.error(e);});
