import {decodeInputs} from "../../packages/protocol/input";
import {Run,physicsVersion} from "./validation";
import {saveBest} from "./leaderboard";
import {tracks} from "../web/tracks";
import type {ServerWebSocket} from "bun";
import {encodeSnapshot,type Pose,type TimedPose} from "../../packages/protocol/pose";
import type {PortalIdentity} from "./portal";
export type Client={portal?:PortalIdentity;id:string;name:string;room:string;last:number;ready?:boolean;pose?:Pose;slot?:number;finish?:number;lastCommand?:number;token?:string;spectator?:boolean;raceRound?:number;leaving?:boolean;guest?:string;run?:Run;verified?:boolean;rejected?:boolean};
type Saved={data:Client;expires:number};
type Room={map:number;host:string;running:boolean;clients:Set<ServerWebSocket<Client>>;saved:Map<string,Saved>;startAt:number;endAt:number;round:number;timer?:ReturnType<typeof setTimeout>;snapshotTimer?:ReturnType<typeof setInterval>;cleanup?:ReturnType<typeof setTimeout>};
const rooms=new Map<string,Room>();
// Coalesce all driver poses on a fixed 25 Hz clock. Slow receivers skip stale
// snapshots rather than building up a queue; the next packet is independent.
function snapshotRoom(r:Room,only?:ServerWebSocket<Client>){
 if(!r.running||!r.clients.size)return;
 const now=Date.now();const poses:TimedPose[]=[];
 for(const p of r.clients)if(!p.data.spectator&&p.data.pose&&p.data.slot!==undefined)poses.push({slot:p.data.slot,pose:p.data.pose});
 for(const p of only?[only]:r.clients){
  if(p.getBufferedAmount()>2048)continue;
  const peers=poses.filter(x=>x.slot!==p.data.slot);
  if(peers.length)p.send(encodeSnapshot(now,peers));
 }
}
const drivers=(r:Room)=>Array.from(r.clients).filter(p=>!p.data.spectator);
const snapshot=(r:Room)=>Array.from(r.clients,p=>({id:p.data.id,name:p.data.name,ready:!!p.data.ready,slot:p.data.slot,finish:p.data.finish,verified:!!p.data.verified,rejected:!!p.data.rejected,spectator:!!p.data.spectator}));
function send(ws:ServerWebSocket<Client>,msg:object){if(ws.getBufferedAmount()<32768)ws.send(JSON.stringify(msg));else ws.close(1013,"Slow client");}
function prune(r:Room){for(const [token,s] of r.saved)if(s.expires<=Date.now())r.saved.delete(token);}
function elect(r:Room){if(!drivers(r).some(p=>p.data.id===r.host))r.host=drivers(r)[0]?.data.id??"";}
function publish(r:Room){const data={type:"peers",peers:snapshot(r),host:r.host,map:r.map,running:r.running,round:r.round,startAt:r.startAt,endAt:r.endAt};for(const p of r.clients)send(p,data);}
function results(r:Room){return snapshot(r).filter(p=>!p.spectator).sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity));}
function end(r:Room){if(!r.running)return;r.running=false;clearTimeout(r.timer);clearInterval(r.snapshotTimer);r.snapshotTimer=undefined;r.timer=undefined;const scores=results(r);for(const p of r.clients){p.data.ready=false;p.data.pose=undefined;p.data.run=undefined;send(p,{type:"results",map:r.map,round:r.round,running:false,peers:scores});}publish(r);}
function cleanup(code:string,r:Room){clearTimeout(r.cleanup);prune(r);if(r.clients.size)return;if(!r.saved.size){clearTimeout(r.timer);clearInterval(r.snapshotTimer);if(rooms.get(code)===r)rooms.delete(code);return;}r.cleanup=setTimeout(()=>cleanup(code,r),Math.max(1,Math.min(...Array.from(r.saved.values(),s=>s.expires))-Date.now()+1));}
export const raceSocket={
 open(ws:ServerWebSocket<Client>){ws.data.last=0;},
 message(ws:ServerWebSocket<Client>,raw:string|Buffer){
  if(typeof raw!=="string"){
   const r=rooms.get(ws.data.room),now=Date.now(),run=ws.data.run;
   if(ws.data.spectator||!r?.running||now<r.startAt-100||now>=r.endAt||!run||ws.data.slot===undefined||ws.data.finish!==undefined)return;
   const packets=decodeInputs(raw);if(!packets){if(!ws.data.rejected){ws.data.rejected=true;run.invalid=true;send(ws,{type:"invalid",message:"Ungültiges Eingabepaket."});publish(r);}return;}
   let accepted=true;for(const packet of packets){if(run.finished)break;if(!run.apply(packet,now-r.startAt)){accepted=false;break;}}
   if(!accepted){if(run.invalid&&!ws.data.rejected){ws.data.rejected=true;send(ws,{type:"invalid",message:"Lauf ungültig: Eingabefolge oder Simulationszeit stimmt nicht."});publish(r);}return;}
   ws.data.pose=run.pose();
   if(run.finished)snapshotRoom(r);
   if(run.finished){
    // No client finish or time is accepted. Server arrival time includes waiting and network delay.
    const ms=Math.max(1,now-r.startAt,Math.round(run.steps*1000/120));
    ws.data.finish=ms;ws.data.verified=true;
    if(ws.data.guest)try{saveBest(r.map,ws.data.guest,ws.data.name,ms,run.replay());}catch(e){console.error("Leaderboard write failed",e);}
    publish(r);
    if(drivers(r).every(p=>p.data.finish!==undefined||p.data.rejected)&&!Array.from(r.saved.values()).some(s=>!s.data.spectator&&s.expires>now&&s.data.raceRound===r!.round&&s.data.finish===undefined))end(r);
   }
   return;
  }
  if(raw.length>2048)return;let m:any;try{m=JSON.parse(raw);}catch{return;}const now=Date.now();
  if(m?.type==="ping"&&Number.isFinite(m.t)){send(ws,{type:"pong",t:m.t,serverNow:now});return;}
  if(now-(ws.data.lastCommand??0)<80&&m?.type!=="leave")return;ws.data.lastCommand=now;
  if(m?.type==="join"&&!ws.data.room){
   const code=typeof m.room==="string"?m.room.toUpperCase():"",name=ws.data.portal?.name??(typeof m.name==="string"?m.name.trim().slice(0,20):"");
   if(!/^[A-Z0-9_-]{1,16}$/.test(code)||!name||!Number.isInteger(m.map)||m.map<0||m.map>=tracks.length){send(ws,{type:"error",message:"Ungültige Lobby."});ws.close(1008);return;}
   if(m.protocol!==5||m.version!==physicsVersion){send(ws,{type:"error",message:"Spielversion abweichend. Bitte alle Tabs schließen und neu laden."});ws.close(1008);return;}
   if(!ws.data.portal&&(typeof m.guest!=="string"||!/^[a-f0-9-]{36}$/i.test(m.guest))){ws.close(1008);return;}
   const guest=new Bun.CryptoHasher("sha256").update(ws.data.portal?"portal:"+ws.data.portal.id:m.guest).digest("hex");
   let r=rooms.get(code);
   if(m.existingOnly===true&&!r){send(ws,{type:"error",message:"Der eingeladene Raum ist nicht mehr verfügbar."});ws.close(1008);return;} if(m.token&&!r){send(ws,{type:"error",message:"Sitzung abgelaufen."});ws.close(1008);return;}
   if(!r){if(rooms.size>=128){ws.close(1013);return;}r={map:m.map,host:"",running:false,clients:new Set(),saved:new Map(),startAt:0,endAt:0,round:0};rooms.set(code,r);}
   prune(r);
   const saved=typeof m.token==="string"?r.saved.get(m.token):undefined;
   if(m.token&&(!saved||saved.data.guest!==guest)){send(ws,{type:"error",message:"Sitzung abgelaufen."});ws.close(1008);return;}
   const spectator=saved?!!saved.data.spectator||r.running&&saved.data.raceRound!==r.round:!!m.spectator||r.running;
   const reserved=Array.from(r.saved.values()).filter(s=>!s.data.spectator&&s!==saved);
   if((spectator?Array.from(r.clients).filter(p=>p.data.spectator).length>=8:drivers(r).length+reserved.length>=8)){send(ws,{type:"error",message:"Lobby ist voll."});ws.close(1008);return;}
   const used=new Set([...drivers(r).map(p=>p.data.slot),...reserved.map(s=>s.data.slot)]);
   ws.data={...ws.data,...(saved?.data??{}),room:code,portal:ws.data.portal,name:ws.data.portal?.name??saved?.data.name??name,guest,spectator,ready:false,last:0,lastCommand:now,leaving:false,token:crypto.randomUUID()+crypto.randomUUID(),slot:spectator?undefined:saved?.data.slot??Array.from({length:8},(_,i)=>i).find(i=>!used.has(i))};
   if(saved)r.saved.delete(m.token);
   if(!r.running||spectator){ws.data.finish=undefined;ws.data.pose=undefined;ws.data.run=undefined;ws.data.verified=false;ws.data.rejected=false;}
   clearTimeout(r.cleanup);r.clients.add(ws);elect(r);
   send(ws,{type:"joined",id:ws.data.id,token:ws.data.token,resumed:!!saved,map:r.map,room:code,host:r.host,running:r.running,spectator,round:r.round,startAt:r.startAt,endAt:r.endAt,seq:ws.data.run?.steps??0,peers:snapshot(r),serverNow:now});
   publish(r);
   if(r.running)snapshotRoom(r,ws);
   return;
  }
  const r=rooms.get(ws.data.room);if(!r)return;
  if(m?.type==="leave"){ws.data.leaving=true;ws.close(1000);return;}
  if(ws.data.spectator)return;
  if(r.running&&m?.type==="lobby"&&r.host===ws.data.id){end(r);return;}
  if(!r.running){
   if(m?.type==="ready"&&typeof m.ready==="boolean"){ws.data.ready=m.ready;publish(r);return;}
   if(m?.type==="map"&&r.host===ws.data.id&&Number.isInteger(m.map)&&m.map>=0&&m.map<tracks.length){r.map=m.map;for(const p of r.clients){p.data.ready=false;p.data.finish=undefined;}publish(r);return;}
   if(m?.type==="start"&&r.host===ws.data.id&&drivers(r).length&&drivers(r).every(p=>p.data.ready)){
    r.running=true;r.round++;r.startAt=now+4000;r.endAt=r.startAt+180000;
    for(const p of r.clients){p.data.finish=undefined;p.data.verified=false;p.data.rejected=false;p.data.pose=undefined;p.data.run=p.data.spectator?undefined:new Run(r.map);p.data.raceRound=r.round;send(p,{type:"start",map:r.map,host:r.host,running:true,spectator:!!p.data.spectator,round:r.round,startAt:r.startAt,endAt:r.endAt,serverNow:now});}
    r.snapshotTimer=setInterval(()=>snapshotRoom(r!),40);r.timer=setTimeout(()=>end(r!),r.endAt-now);publish(r);return;
   }
  }

 },
 close(ws:ServerWebSocket<Client>){const code=ws.data.room,r=rooms.get(code);if(!r)return;r.clients.delete(ws);prune(r);if(!ws.data.leaving&&ws.data.token){if(r.saved.size>=16){const oldest=r.saved.keys().next().value;if(oldest)r.saved.delete(oldest);}r.saved.set(ws.data.token,{data:{...ws.data},expires:Date.now()+45000});}elect(r);if(r.clients.size)publish(r);else cleanup(code,r);}
};
