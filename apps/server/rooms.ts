import {tracks} from "../web/tracks";
import type {ServerWebSocket} from "bun";
import {encodePose,decodePose,type Pose} from "../../packages/protocol/pose";
export type Client={id:string;name:string;room:string;last:number;ready?:boolean;pose?:Pose;slot?:number;finish?:number;lastCommand?:number};
type Room={map:number;host:string;running:boolean;clients:Set<ServerWebSocket<Client>>;startAt:number;endAt:number;round:number;timer?:ReturnType<typeof setTimeout>};
const rooms=new Map<string,Room>();
const snapshot=(r:Room)=>Array.from(r.clients,p=>({id:p.data.id,name:p.data.name,ready:!!p.data.ready,slot:p.data.slot,finish:p.data.finish}));
function send(ws:ServerWebSocket<Client>,msg:object){if(ws.getBufferedAmount()<32768)ws.send(JSON.stringify(msg));else ws.close(1013,"Slow client");}
function publish(r:Room){const data={type:"peers",peers:snapshot(r),host:r.host,map:r.map,running:r.running,round:r.round,startAt:r.startAt,endAt:r.endAt};for(const p of r.clients)send(p,data);}
function results(r:Room){return snapshot(r).sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity));}
function end(r:Room){if(!r.running)return;r.running=false;clearTimeout(r.timer);r.timer=undefined;for(const p of r.clients){p.data.ready=false;p.data.pose=undefined;send(p,{type:"results",map:r.map,round:r.round,running:false,peers:results(r)});}publish(r);}
export const raceSocket={
 open(ws:ServerWebSocket<Client>){ws.data.last=0;},
 message(ws:ServerWebSocket<Client>,raw:string|Buffer){
  if(typeof raw!=="string"){
   const r=rooms.get(ws.data.room),now=Date.now();
   if(!r?.running||now<r.startAt||now>=r.endAt||now-ws.data.last<40||ws.data.slot===undefined||ws.data.finish!==undefined)return;
   const packet=decodePose(raw);if(!packet)return;ws.data.last=now;ws.data.pose=packet.pose;
   const out=encodePose(packet.pose,ws.data.slot);for(const p of r.clients)if(p!==ws&&p.getBufferedAmount()<8192)p.send(out);return;
  }
  if(raw.length>2048)return;
  let m:any;try{m=JSON.parse(raw);}catch{return;}
  const now=Date.now();
  if(m?.type==="ping"&&Number.isFinite(m.t)){send(ws,{type:"pong",t:m.t,serverNow:now});return;}
  if(now-(ws.data.lastCommand??0)<80)return;ws.data.lastCommand=now;
  if(m?.type==="join"&&!ws.data.room){
   const code=typeof m.room==="string"?m.room.toUpperCase():"",name=typeof m.name==="string"?m.name.trim().slice(0,20):"";
   if(!/^[A-Z0-9_-]{1,16}$/.test(code)||!name||!Number.isInteger(m.map)||m.map<0||m.map>=tracks.length){send(ws,{type:"error",message:"Ungültige Lobby."});ws.close();return;}
   let r=rooms.get(code);if(!r){if(rooms.size>=128){ws.close();return;}r={map:m.map,host:ws.data.id,running:false,clients:new Set(),startAt:0,endAt:0,round:0};rooms.set(code,r);}
   if(r.running||r.clients.size>=8){send(ws,{type:"error",message:r.running?"Rennen läuft bereits.":"Lobby ist voll."});ws.close();return;}
   const used=new Set(Array.from(r.clients,p=>p.data.slot));ws.data.slot=Array.from({length:8},(_,i)=>i).find(i=>!used.has(i));
   ws.data.name=name;ws.data.room=code;ws.data.ready=false;r.clients.add(ws);
   send(ws,{type:"joined",id:ws.data.id,map:r.map,room:code,host:r.host,running:r.running,peers:snapshot(r),serverNow:now});publish(r);return;
  }
  const r=rooms.get(ws.data.room);if(!r)return;
  if(r.running&&m?.type==="lobby"&&r.host===ws.data.id){end(r);return;}
  if(!r.running){
   if(m?.type==="ready"&&typeof m.ready==="boolean"){ws.data.ready=m.ready;publish(r);return;}
   if(m?.type==="map"&&r.host===ws.data.id&&Number.isInteger(m.map)&&m.map>=0&&m.map<tracks.length){r.map=m.map;for(const p of r.clients){p.data.ready=false;p.data.finish=undefined;}publish(r);return;}
   if(m?.type==="start"&&r.host===ws.data.id&&Array.from(r.clients).every(p=>p.data.ready)){
    r.running=true;r.round++;r.startAt=now+4000;r.endAt=r.startAt+180000;
    for(const p of r.clients){p.data.finish=undefined;p.data.pose=undefined;send(p,{type:"start",map:r.map,host:r.host,running:true,round:r.round,startAt:r.startAt,endAt:r.endAt,serverNow:now});}
    r.timer=setTimeout(()=>end(r!),r.endAt-now);publish(r);return;
   }
  }
  // Casual only: finish is self-reported, timed by server arrival, not a validated record.
  if(r.running&&m?.type==="finish"&&m.round===r.round&&now>=r.startAt&&now<r.endAt&&ws.data.finish===undefined){
   ws.data.finish=now-r.startAt;publish(r);if(Array.from(r.clients).every(p=>p.data.finish!==undefined))end(r);
  }
 },
 close(ws:ServerWebSocket<Client>){const r=rooms.get(ws.data.room);if(!r)return;r.clients.delete(ws);if(!r.clients.size){clearTimeout(r.timer);rooms.delete(ws.data.room);}else{if(r.host===ws.data.id)r.host=r.clients.values().next().value!.data.id;if(r.running&&Array.from(r.clients).every(p=>p.data.finish!==undefined))end(r);else publish(r);}}
};
