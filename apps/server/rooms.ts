import type {ServerWebSocket} from "bun";
type Pose=[number,number,number,number,number];
export type Client={id:string;name:string;room:string;last:number;pose?:Pose};
type Room={map:number;clients:Set<ServerWebSocket<Client>>};
const rooms=new Map<string,Room>();
const snapshot=(r:Room)=>Array.from(r.clients,p=>({id:p.data.id,name:p.data.name,pose:p.data.pose}));
function send(ws:ServerWebSocket<Client>,msg:object){if(ws.getBufferedAmount()<32768)ws.send(JSON.stringify(msg));}
function publish(r:Room){const data={type:"peers",peers:snapshot(r)};for(const p of r.clients)send(p,data);}
export const raceSocket={
 open(ws:ServerWebSocket<Client>){ws.data.last=0;},
 message(ws:ServerWebSocket<Client>,raw:string|Buffer){
  if(typeof raw!=="string"||raw.length>2048)return;
  let m:any;try{m=JSON.parse(raw);}catch{return;}
  if(m?.type==="join"&&!ws.data.room){
   const code=typeof m.room==="string"?m.room.toUpperCase():"",name=typeof m.name==="string"?m.name.trim().slice(0,20):"";
   if(!/^[A-Z0-9_-]{1,16}$/.test(code)||!name||!Number.isInteger(m.map)||m.map<0||m.map>=25){send(ws,{type:"error",message:"Ungültige Lobby."});ws.close();return;}
   let r=rooms.get(code);if(!r){if(rooms.size>=128){ws.close();return;}r={map:m.map,clients:new Set()};rooms.set(code,r);}
   if(r.clients.size>=8){send(ws,{type:"error",message:"Lobby ist voll."});ws.close();return;}
   ws.data.name=name;ws.data.room=code;r.clients.add(ws);send(ws,{type:"joined",id:ws.data.id,map:r.map,room:code,peers:snapshot(r)});publish(r);return;
  }
  if(m?.type==="pose"&&ws.data.room){
   const now=Date.now();if(now-ws.data.last<40)return;ws.data.last=now;
   const p=m.pose;if(!Array.isArray(p)||p.length!==5||!p.every((v:unknown)=>typeof v==="number"&&Number.isFinite(v))||Math.abs(p[0])>300||Math.abs(p[1])>300||Math.abs(p[3])>100||Math.abs(p[2])>7||Math.abs(p[4])>2)return;
   ws.data.pose=p as Pose;const r=rooms.get(ws.data.room);if(r)publish(r);
  }
 },
 close(ws:ServerWebSocket<Client>){const r=rooms.get(ws.data.room);if(!r)return;r.clients.delete(ws);if(!r.clients.size)rooms.delete(ws.data.room);else publish(r);}
};
