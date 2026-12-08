import type {ServerWebSocket} from "bun";
type Pose=[number,number,number,number,number];
export type Client={id:string;name:string;room:string;last:number;ready?:boolean;pose?:Pose};
type Room={map:number;host:string;running:boolean;clients:Set<ServerWebSocket<Client>>};
const rooms=new Map<string,Room>();
const snapshot=(r:Room)=>Array.from(r.clients,p=>({id:p.data.id,name:p.data.name,ready:!!p.data.ready,pose:p.data.pose}));
function send(ws:ServerWebSocket<Client>,msg:object){if(ws.getBufferedAmount()<32768)ws.send(JSON.stringify(msg));}
function publish(r:Room){const data={type:"peers",peers:snapshot(r),host:r.host,map:r.map,running:r.running};for(const p of r.clients)send(p,data);}
export const raceSocket={
 open(ws:ServerWebSocket<Client>){ws.data.last=0;},
 message(ws:ServerWebSocket<Client>,raw:string|Buffer){
  if(typeof raw!=="string"||raw.length>2048)return;
  let m:any;try{m=JSON.parse(raw);}catch{return;}
  if(m?.type==="join"&&!ws.data.room){
   const code=typeof m.room==="string"?m.room.toUpperCase():"",name=typeof m.name==="string"?m.name.trim().slice(0,20):"";
   if(!/^[A-Z0-9_-]{1,16}$/.test(code)||!name||!Number.isInteger(m.map)||m.map<0||m.map>=25){send(ws,{type:"error",message:"Ungültige Lobby."});ws.close();return;}
   let r=rooms.get(code);if(!r){if(rooms.size>=128){ws.close();return;}r={map:m.map,host:ws.data.id,running:false,clients:new Set()};rooms.set(code,r);}
   if(r.running){send(ws,{type:"error",message:"Rennen läuft bereits."});ws.close();return;}
   if(r.clients.size>=8){send(ws,{type:"error",message:"Lobby ist voll."});ws.close();return;}
   ws.data.name=name;ws.data.room=code;ws.data.ready=false;r.clients.add(ws);send(ws,{type:"joined",id:ws.data.id,map:r.map,room:code,host:r.host,running:r.running,peers:snapshot(r)});publish(r);return;
  }
  const room=rooms.get(ws.data.room);
  if(room?.running&&m?.type==="lobby"&&room.host===ws.data.id){room.running=false;for(const p of room.clients){p.data.ready=false;p.data.pose=undefined;send(p,{type:"lobby",map:room.map,host:room.host,running:false,peers:[]});}publish(room);return;}
  if(room&&!room.running){
   if(m?.type==="ready"&&typeof m.ready==="boolean"){ws.data.ready=m.ready;publish(room);return;}
   if(m?.type==="map"&&room.host===ws.data.id&&Number.isInteger(m.map)&&m.map>=0&&m.map<25){room.map=m.map;for(const p of room.clients)p.data.ready=false;publish(room);return;}
   if(m?.type==="start"&&room.host===ws.data.id&&Array.from(room.clients).every(p=>p.data.ready)){room.running=true;for(const p of room.clients)send(p,{type:"start",map:room.map,host:room.host,running:true});publish(room);return;}
  }
  if(m?.type==="pose"&&room?.running){
   const now=Date.now();if(now-ws.data.last<40)return;ws.data.last=now;
   const p=m.pose;if(!Array.isArray(p)||p.length!==5||!p.every((v:unknown)=>typeof v==="number"&&Number.isFinite(v))||Math.abs(p[0])>300||Math.abs(p[1])>300||Math.abs(p[3])>100||Math.abs(p[2])>7||Math.abs(p[4])>2)return;
   ws.data.pose=p as Pose;const r=rooms.get(ws.data.room);if(r)publish(r);
  }
 },
 close(ws:ServerWebSocket<Client>){const r=rooms.get(ws.data.room);if(!r)return;r.clients.delete(ws);if(!r.clients.size)rooms.delete(ws.data.room);else{if(r.host===ws.data.id)r.host=r.clients.values().next().value!.data.id;publish(r);}}
};
