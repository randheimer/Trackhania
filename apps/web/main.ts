import {quantize} from "../../packages/protocol/input";
import {storage,initStorage} from "./storage";
import {makeRenderer} from "./renderer";
import {mixQuat,roadFrames,type Vec,type Quat,type RoadFrame} from "./math";
import {tracks,medalFor,CUSTOM} from "./tracks";
import {Recorder,loadRecord,saveRecord,poseAt,poseQuat,type Pose} from "./replay";
import {setupEditor,customId} from "./editor";
import {EngineAudio,drivetrain} from "./audio";
import {Minimap} from "./minimap";
import {setupMenu} from "./menu";
import {Network} from "./network";
import {Controls} from "./controls";
import {setupLiveries} from "./liveries";
import {Playback} from "./playback";
import {Physics} from "./physics";
type Sim={reset():void;respawn():void;step(g:number,b:number,s:number):void;state(i:number):number;track_x(i:number):number;track_z(i:number):number;track_y(i:number):number;track_axis(i:number,c:number):number;track_gate(k:number):number;select_track_metadata(i:number):void;track_gap(i:number):number;track_rail(i:number):number;select_track(i:number):void;track_surface(i:number):number;custom_point(i:number,x:number,z:number):number;custom_point3(i:number,x:number,y:number,z:number,bank:number,surface:number):number;custom_commit():number};
const el=(s:string)=>document.querySelector<HTMLElement>(s)!;
const text=(node:HTMLElement,value:string)=>{if(node.textContent!==value)node.textContent=value;};
const message=el("#message"),speedEl=el("#speed"),timeEl=el("#time"),cpEl=el("#cp"),bestEl=el("#best");
const fmt=(ticks:number)=>{const ms=Math.floor(ticks*1000/120),m=Math.floor(ms/60000),s=Math.floor(ms/1000)%60;return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")+"."+String(ms%1000).padStart(3,"0");};
async function main(){
 window.addEventListener("trackhania-storage",e=>{el("#storage-status").textContent="Speicher: "+(e as CustomEvent<string>).detail;});
 const storageMode=await initStorage();el("#storage-status").textContent="Speicher: "+storageMode;
 if("serviceWorker" in navigator&&isSecureContext){void navigator.serviceWorker.register("/sw.js").then(async r=>{await navigator.serviceWorker.ready;el("#offline-status").textContent="Offline-Cache bereit";if(r.waiting)el("#offline-status").textContent="Update bereit · alle Spieltabs schließen";}).catch(()=>{el("#offline-status").textContent="Offline-Cache nicht verfügbar";});}
 const response=await fetch("/sim.wasm");if(!response.ok)throw new Error("WASM konnte nicht geladen werden.");
 const wasmBytes=await response.arrayBuffer();const version=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",wasmBytes)),v=>v.toString(16).padStart(2,"0")).join("");
 const {instance}=await WebAssembly.instantiate(wasmBytes);
 const sim=instance.exports as unknown as Sim;
 const physics=new Physics();await physics.init();
 const initial=()=>Array.from({length:25},(_,i)=>sim.state(i));
 let map=0;let recordKey:number|string=0;const select=document.querySelector<HTMLSelectElement>("#track")!;
 let group:HTMLOptGroupElement|undefined;
 tracks.forEach((t,i)=>{if(!group||group.label!==t.group){group=document.createElement("optgroup");group.label=t.group;select.append(group);}group.append(new Option(String(i+1).padStart(2,"0")+" / "+t.name,i.toString()));});
 const points=():Vec[]=>Array.from({length:128},(_,i)=>[sim.track_x(i),sim.track_y(i),sim.track_z(i)]);
 const frames=():RoadFrame[]=>Array.from({length:128},(_,i)=>({right:[sim.track_axis(i,0),sim.track_axis(i,1),sim.track_axis(i,2)],up:[sim.track_axis(i,3),sim.track_axis(i,4),sim.track_axis(i,5)]}));
 const surfaces=()=>Array.from({length:128},(_,i)=>sim.track_surface(i));
 const gaps=()=>Array.from({length:128},(_,i)=>sim.track_gap(i)>0);
 const rails=()=>Array.from({length:128},(_,i)=>sim.track_rail(i)>0);
 const gates=()=>Array.from({length:5},(_,i)=>sim.track_gate(i));
 const previews=tracks.map((_,i)=>{sim.select_track_metadata(i);return {points:points(),gaps:gaps(),surfaces:surfaces(),rails:rails(),frames:frames(),gates:gates()};});sim.select_track(0);
 const renderer=await makeRenderer(document.querySelector<HTMLCanvasElement>("#game")!,points(),surfaces(),gaps(),false,rails(),frames());
 const minimap=new Minimap(document.querySelector<HTMLCanvasElement>("#minimap")!);minimap.setTrack(points(),gaps(),false,gates());
 const trackInfo=el("#track-info"),nextButton=el("#next-track");
 const refreshTrack=()=>{el("#race-title").textContent=map===CUSTOM?"EIGENE STRECKE":tracks[map].name.toUpperCase();trackInfo.textContent=map===CUSTOM?"Eigene Strecke · Rundkurs":tracks[map].difficulty;renderer.setTrack(points(),surfaces(),gaps(),map===CUSTOM,rails(),map===CUSTOM?0:map,frames());minimap.setTrack(points(),gaps(),map===CUSTOM,gates());};
 trackInfo.textContent=tracks[0].difficulty;
 const ghostToggle=document.querySelector<HTMLInputElement>("#ghost")!;
 const medalEl=el("#medal"),surfaceEl=el("#surface");
 const held=new Set<string>();let paused=true,close=false,last=performance.now(),acc=0,recorded=false;
 let record=loadRecord(recordKey),recorder=new Recorder(),raceGhost=record;
 const updateBest=()=>{bestEl.textContent=record?fmt(record.ticks):"–";medalEl.textContent=map===CUSTOM?"–":medalFor(map,record?.ticks??0);};
 updateBest();
 const snap=()=>[physics.state(0),physics.state(1),physics.state(2),physics.state(3),physics.state(10),physics.state(11),physics.state(21),physics.state(22),physics.state(23),physics.state(24)];
 const pose=(a:number[]):Pose=>[a[0],a[1],a[2],a[4],a[5],a[6],a[7],a[8],a[9]];
 let prev=snap(),curr=prev.slice(),visual=curr.slice();let hudAt=0,mapAt=0,backgroundAt=0;let splits:number[]=[];let lastCP=0;let splitUntil=0;
 const sync=()=>{acc=0;prev=snap();curr=prev.slice();visual=curr.slice();renderer.resetCamera();};
 const begin=()=>{paused=false;recorded=false;held.clear();sync();recorder=new Recorder();recorder.add(0,pose(curr),true);raceGhost=record;splits=[];lastCP=0;splitUntil=0;el("#split").textContent="";};
 const reset=()=>{sim.reset();physics.reset(initial());begin();};
 begin();
 const choose=(next:number)=>{if(next<0||next>=tracks.length)return;map=next;select.value=String(map);recordKey=map;sim.select_track(map);physics.select(map,initial());refreshTrack();record=loadRecord(recordKey);updateBest();begin();select.blur();};
 select.addEventListener("change",()=>{const next=Number(select.value);if(next===CUSTOM){editor.showModal();select.value=String(map);return;}choose(next);});
 nextButton.addEventListener("click",()=>{if(!network.connected()){choose(map+1);menu.setSelected(map);}});
 const editor=setupEditor(p=>{network.close();
  p.points.forEach((v,i)=>{if(!sim.custom_point3(i,v[0],v[1],v[2],p.banks[i],p.surfaces[i]))throw Error("Ungültige Streckenkoordinate.");});
  if(!sim.custom_commit())throw Error("Streckenabschnitte ungültig.");
  map=CUSTOM;physics.select(CUSTOM,initial(),p);recordKey=customId(p);refreshTrack();
  if(!Array.from(select.options).some(o=>o.value===String(CUSTOM)))select.add(new Option("Eigene Strecke",String(CUSTOM)));
  select.value=String(CUSTOM);record=loadRecord(recordKey);updateBest();begin();select.blur();menu.markStarted();menu.hide();enableAudio();
 },p=>renderer.renderPreview(-1,p.points,p.surfaces,p.points.map(()=>false),p.points.map(()=>true),roadFrames(p.points,p.banks,true),true));
 const settings=document.querySelector<HTMLDialogElement>("#settings")!;
 const controls=new Controls(el("#bindings"));setupLiveries(el("#liveries"),i=>renderer.setLivery(i));settings.addEventListener("close",()=>controls.cancel());
 window.addEventListener("keydown",e=>{if(settings.open)controls.capture(e);},{capture:true});
 const audio=new EngineAudio();
 const quality=document.querySelector<HTMLSelectElement>("#quality")!,volume=document.querySelector<HTMLInputElement>("#volume")!;
 const updateSettings=()=>{renderer.setQuality(Number(quality.value));audio.setVolume(Number(volume.value)/100);try{storage.setItem("trackhania:settings",JSON.stringify({quality:quality.value,volume:volume.value,ghost:ghostToggle.checked}));}catch{}};
 try{const v=JSON.parse(storage.getItem("trackhania:settings")??"null");if(v){if(["0.65","1","1.25"].includes(v.quality))quality.value=v.quality;if(typeof v.ghost==="boolean")ghostToggle.checked=v.ghost;if(Number.isFinite(Number(v.volume)))volume.value=String(Math.max(0,Math.min(100,Number(v.volume))));}}catch{}
 updateSettings();quality.addEventListener("change",updateSettings);volume.addEventListener("input",updateSettings);ghostToggle.addEventListener("change",updateSettings);
 el("#settings-close").addEventListener("click",()=>settings.close());
 const enableAudio=()=>{void audio.enable().catch(()=>{el("#audio-status").textContent="Audio konnte nicht aktiviert werden.";});};
 el("#audio-enable").addEventListener("click",enableAudio);
 const network=new Network(version);let onlineRoom="";let inLobby=false;let raceStart=0,raceEnd=0,onlineFinished=false,spectating=false;
 const playback=new Playback(()=>{paused=true;held.clear();acc=0;menu.showRecords();},()=>renderer.resetCamera());
 const menu=setupMenu(previews,{
  preview(i){const p=previews[i];return renderer.renderPreview(i,p.points,p.surfaces,p.gaps,p.rails,p.frames);},
  watch(i){choose(i);menu.setSelected(i);paused=true;if(record)playback.start(record);},
  choose(i){choose(i);menu.setSelected(i);enableAudio();},
  resume(){if(inLobby)return;paused=false;held.clear();acc=0;enableAudio();},
  editor(){if(network.connected()||network.reconnecting()){network.close();menu.setReconnecting(false);raceStart=0;raceEnd=0;onlineFinished=false;inLobby=false;menu.setOnline("Nicht verbunden",[],false);el("#online-hud").hidden=true;}el("#editor-open").click();},
  settings(){settings.showModal();enableAudio();},
  leave(){menu.setReconnecting(false);spectating=false;inLobby=false;raceStart=0;raceEnd=0;onlineFinished=false;network.close();menu.setOnline("Nicht verbunden",[],false);el("#online-hud").hidden=true;},
  ready(){network.command({type:"ready",ready:!network.lobby().ready});},
  start(){network.command({type:"start"});},
  returnLobby(){network.command({type:"lobby"});},
  setMap(i){network.command({type:"map",map:i});},
  join(room,name,mapIndex,spectator,existingOnly){
   onlineRoom=room;enableAudio();return network.connect(room,name,mapIndex,m=>{
    if(m.type==="reconnecting"){inLobby=true;paused=true;held.clear();acc=0;menu.showOnline();menu.setOnline(m.message??"Wiederverbindung…",[],false);menu.setReconnecting(true);return;}
    menu.setReconnecting(false);
    if(m.type==="joined"&&m.running&&m.resumed&&!m.spectator&&raceStart&&map===m.map){inLobby=false;paused=false;menu.hide();raceStart=m.startAt??raceStart;raceEnd=m.endAt??raceEnd;}
    else if(m.type==="joined"||m.type==="lobby"||m.type==="results"){spectating=false;inLobby=true;raceStart=0;raceEnd=0;onlineFinished=false;paused=true;held.clear();acc=0;menu.showOnline();}
    if((m.type==="start"||m.type==="joined"&&m.running&&m.spectator)&&typeof m.map==="number"){spectating=!!m.spectator;inLobby=false;raceStart=m.startAt??network.serverTime();raceEnd=m.endAt??raceStart+180000;onlineFinished=false;choose(m.map);menu.setSelected(m.map);menu.markStarted();menu.hide();el("#online-hud").hidden=false;}
    if(m.type==="closed"){spectating=false;inLobby=true;raceStart=0;raceEnd=0;onlineFinished=false;paused=true;held.clear();acc=0;menu.showOnline();}
    menu.setOnline(m.message??(m.type==="results"?"Runde beendet · serverseitig validierte Zeiten":network.connected()?"Raum "+room:"Verbindung wird aufgebaut…"),network.names(),network.connected());menu.setLobby(network.lobby());
    el("#online-hud").textContent=network.names().length+" Fahrer · "+room;el("#online-hud").hidden=!network.connected();
   },spectator,existingOnly);
  }
 });
 const invitationAdapter={
  game:"trackhania",
  currentRoom:()=>network.currentRoom(),
  async joinRoom(code:string){
   if(typeof code!=="string")return false;
   if(network.currentRoom()===code.trim().toUpperCase())return true;
   return menu.joinInvitation(code);
  }
 };
 Object.assign(window,{gridGame:invitationAdapter});
 window.dispatchEvent(new Event("grid-game-ready"));
 const portalTarget=new URL(location.href);
 const invitedRoom=portalTarget.searchParams.get("portalRoom");
 if(invitedRoom!==null){
  portalTarget.searchParams.delete("portalRoom");history.replaceState(history.state,"",portalTarget);
  void invitationAdapter.joinRoom(invitedRoom);
 }
 paused=true;
 el("#menu-open").addEventListener("click",()=>{held.clear();acc=0;paused=true;menu.show();});
 // Audio unlock is retried on actual user gestures (not just one global click).
 addEventListener("pointerdown",enableAudio);
 el("#restart").addEventListener("click",()=>{if(!inLobby&&!raceStart)reset();});
 window.addEventListener("keydown",e=>{
  if(playback.active()){if(e.code==="Escape"){e.preventDefault();playback.stop();}return;}
  if(editor.open||settings.open||e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement||(!controls.accepts(e.code)&&e.code!=="Escape"))return;
  if(menu.isOpen()){if(e.code==="Escape"&&!inLobby&&!e.repeat&&!el("#resume-tile").hidden){menu.hide();paused=false;held.clear();acc=0;enableAudio();e.preventDefault();}return;}e.preventDefault();held.add(e.code);if(e.repeat)return;
  if(controls.matches("restart",e.code)&&!raceStart)reset();
  if(!raceStart&&!spectating&&controls.matches("checkpoint",e.code)){physics.respawn();sync();}
  if(controls.matches("camera",e.code)){close=!close;renderer.resetCamera();}
  if(e.code==="Escape"){paused=true;held.clear();acc=0;menu.show();}
 });
 window.addEventListener("keyup",e=>held.delete(e.code));
 const pause=()=>{if(playback.active())return;held.clear();paused=true;acc=0;if(!menu.isOpen()&&!editor.open&&!settings.open)menu.show();};
 for(const dialog of [editor,settings]){dialog.addEventListener("close",()=>{held.clear();acc=0;last=performance.now();});}
 el("#editor-open").addEventListener("click",()=>{held.clear();acc=0;});
 addEventListener("blur",pause);document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();});
 function frame(now:number){
  const dt=Math.max(0,(now-last)/1000);last=now;
  if(dt>.25){acc=0;held.clear();}
  const menuOpen=menu.isOpen(),dialogOpen=editor.open||settings.open;
  if(playback.active()){const r=playback.frame(dt);if(r){const [x,z,yaw,y,pitch]=r.pose;renderer.draw(x,z,yaw,r.kmh,Math.min(dt,.1),r.mode===1,undefined,y,pitch,[],0,0,r.mode===2,[0,0,0,0],poseQuat(r.pose));audio.update(0,0,0,false,false,false);}requestAnimationFrame(frame);return;}
  const {gas,brake,steer}=controls.input(held,navigator.getGamepads?.()[0]);
  const until=raceStart?raceStart-network.serverTime():0;
  const raceExpired=!!raceEnd&&network.serverTime()>=raceEnd;
  const active=!spectating&&!inLobby&&!menu.isOpen()&&!paused&&!editor.open&&!settings.open&&until<=0&&!raceExpired&&(!raceStart||network.canInput());
  physics.drain(()=>{
   prev=curr;curr=snap();
   if(!raceStart&&physics.state(4)>0&&!recorded)recorder.add(physics.state(4),pose(curr),physics.state(6)>0);
   if(Math.hypot(curr[0]-prev[0],curr[1]-prev[1],curr[4]-prev[4])>5){prev=curr.slice();visual=curr.slice();renderer.resetCamera();}
  });
  // Command replies (reset/respawn) can change position without a step packet.
  const latest=snap();if(latest.some((v,i)=>v!==curr[i])){prev=latest.slice();curr=latest;visual=latest.slice();renderer.resetCamera();}
  if(active){acc=Math.min(.1,acc+Math.min(dt,.1));const n=Math.min(12,Math.floor(acc*120));const q=raceStart?quantize(gas,brake,steer):{gas,brake,steer};if(physics.advance(n,q.gas,q.brake,q.steer)){if(raceStart)network.input(n,q.gas,q.brake,q.steer);acc-=n/120;}}else acc=0;
  // Render toward the latest predicted state using monotonic real frame time, not
  // the simulation accumulator (which drops when a worker request is dispatched).
  const alpha=1-Math.exp(-Math.min(dt,.1)*75);
  for(const i of [0,1,3,4,5])visual[i]+=(curr[i]-visual[i])*alpha;
  visual[2]+=Math.atan2(Math.sin(curr[2]-visual[2]),Math.cos(curr[2]-visual[2]))*alpha;
  const qView=mixQuat(visual.slice(6,10) as Quat,curr.slice(6,10) as Quat,alpha);visual.splice(6,4,...qView);
  const peers=network.connected()?network.otherPoses(now):[];
  if(spectating&&!menu.isOpen()){const p=peers;if(p.length){const [x,z,yaw,y,pitch]=p[0];renderer.draw(x,z,yaw,0,Math.min(dt,.1),close,undefined,y,pitch,p.slice(1),0,0,true,[0,0,0,0],poseQuat(p[0]));minimap.draw(x,z);}else renderer.draw(curr[0],curr[1],curr[2],0,Math.min(dt,.1),false,undefined,curr[4],curr[5],[],0,0,true,[0,0,0,0],poseQuat(pose(curr)));message.textContent="Zuschauer · ESC Menü";audio.update(0,0,0,false,false,false);requestAnimationFrame(frame);return;}
  if(!menuOpen&&!dialogOpen||now>=backgroundAt){
   backgroundAt=now+100;
   renderer.draw(visual[0],visual[1],visual[2],visual[3],Math.min(dt,.1),close,!raceStart&&ghostToggle.checked?poseAt(raceGhost,Math.max(0,physics.state(4)-1)):undefined,visual[4],visual[5],peers,physics.state(14),!paused&&!menuOpen&&!dialogOpen&&!physics.state(6)?physics.state(16)*Math.min(dt,.1):0,false,[physics.state(17),physics.state(18),physics.state(19),physics.state(20)],qView);
  }

  if(!menuOpen&&!dialogOpen&&now>=mapAt){mapAt=now+40;minimap.draw(visual[0],visual[1]);}
  const ticks=physics.state(4),cp=physics.state(5),finished=physics.state(6)>0;

  if(now>=hudAt){hudAt=now+33;
  if(network.connected())text(el("#online-hud"),network.names().length+" Teilnehmer · "+onlineRoom+" · "+network.latency()+" ms"+(raceStart&&!spectating&&network.congested()?" · Netzpuffer":""));
  el("#restart").toggleAttribute("disabled",!!raceStart);
  nextButton.hidden=!(finished&&!inLobby&&!raceStart&&!network.connected()&&map!==CUSTOM&&map<tracks.length-1);
  if(cp<lastCP){lastCP=cp;splits.length=cp;}
  if(cp>lastCP){for(let i=lastCP;i<Math.min(cp,4);i++)splits[i]=ticks;lastCP=cp;const ref=raceGhost?.splits?.[cp-1];const split=el("#split");if(typeof ref==="number"){const d=(ticks-ref)/120;split.textContent=(d>0?"+":d<0?"−":"±")+Math.abs(d).toFixed(3);split.dataset.delta=d>0?"slow":"fast";}else{split.textContent=cp===4?"ZIEL":fmt(ticks);split.dataset.delta="";}splitUntil=now+2800;}
  if(!finished&&now>splitUntil)el("#split").textContent="";
  const drive=drivetrain(curr[3],gas);el("#gear").textContent=physics.state(16)<-.25?"R":String(drive.gear);const rpm=document.querySelector<HTMLProgressElement>("#rpm")!;rpm.value=drive.rpm;el("#tach-fill").setAttribute("stroke-dasharray",Math.min(100,drive.rpm/11800*100)+" 100");
  text(speedEl,String(Math.round(curr[3])));text(timeEl,fmt(ticks));text(cpEl,Math.min(3,cp)+" / 3");document.querySelectorAll(".gate-dots i").forEach((v,i)=>v.classList.toggle("passed",i<cp));
  if(finished&&!recorded){recorded=true;if(!inLobby&&!raceStart&&!spectating&&(!record||ticks<record.ticks)){record={...recorder.finish(ticks),splits:splits.slice()};saveRecord(recordKey,record);updateBest();}}
  const boost=physics.state(9)>0;surfaceEl.textContent=boost?"TURBO":(["Asphalt","Erde","Eis","Turbo","Gras"][physics.state(8)]??"Asphalt");surfaceEl.classList.toggle("boost",boost);
  audio.update(curr[3],physics.state(16)<-.25?brake:gas,steer,physics.state(8)!==0,boost,!menu.isOpen()&&!paused&&!editor.open&&!settings.open&&!finished&&!renderer.isLost());
  message.textContent=raceStart&&network.invalidRun()?"Lauf ungültig · ESC zurück zur Lobby":physics.error?physics.error:renderer.isLost()?"Grafikgerät verloren. Bitte Seite neu laden.":until>0?String(Math.ceil(until/1000)):raceExpired?"Runde beendet":paused?"Pause · Menü zum Fortsetzen":finished?"Ziel! "+fmt(ticks)+(map===CUSTOM?"":" · "+medalFor(map,ticks))+" · R für neuen Versuch":!ticks?(raceStart?"LOS!":"W / ↑ zum Starten"):physics.state(15)>3?"Kontakt mit Leitplanke":physics.state(12)>0?"":physics.state(7)>0?"Abseits der Strecke":"";
  el("#audio-status").textContent=audio.status()==="recording"?"Motor: Aufnahme":audio.status()==="fallback"?"Motor: Offline-Ersatzsound":audio.status()==="loading"?"Motor: lädt…":"Audio beim Start aktivieren";
  }
  requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
}
void main().catch(e=>{message.textContent=e instanceof Error?e.message:String(e);document.body.classList.remove("menu-open");el("#main-menu").hidden=true;console.error(e);});
