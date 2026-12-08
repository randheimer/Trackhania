import {storage} from "./storage";
import {encodeInput,type Input} from "../../packages/protocol/input";
import {mixPose,type Pose} from "./replay";
import {PoseDecoder} from "../../packages/protocol/pose";
export type Peer={id:string;name:string;ready?:boolean;slot?:number;finish?:number;verified?:boolean;rejected?:boolean;spectator?:boolean};
type Msg={type:string;id?:string;map?:number;room?:string;peers?:Peer[];message?:string;host?:string;running?:boolean;round?:number;startAt?:number;endAt?:number;serverNow?:number;t?:number;token?:string;resumed?:boolean;spectator?:boolean;seq?:number};
export class Network{
 private room="";private settleJoin?:(ok:boolean)=>void;private ws?:WebSocket;private id="";private peers:Peer[]=[];private last=0;private host="";private running=false;private map=0;private round=0;
 private offset=0;private bestRtt=Infinity;private clockReady=false;private pingTimer?:ReturnType<typeof setInterval>;private lastPacket?:Uint8Array;
 private seq=0;private invalid=false;private guest="";constructor(private version:string){let id=storage.getItem("trackhania:guest");if(!id||! /^[a-f0-9-]{36}$/i.test(id)){id=crypto.randomUUID();storage.setItem("trackhania:guest",id);}this.guest=id;}
 private token="";private retry?:ReturnType<typeof setTimeout>;private spectator=false;private retryUntil=0;
 private decoder=new PoseDecoder();
 private transitions=new Map<string,{from:Pose;to:Pose;at:number}>();
 private interpolate(id:string,now:number):Pose|undefined{const a=this.transitions.get(id);if(!a)return;return mixPose(a.from,a.to,Math.max(0,Math.min(1,(now-a.at)/100)));}

 serverTime(){return performance.timeOrigin+performance.now()+this.offset;}
 connect(room:string,name:string,map:number,cb:(m:Msg)=>void,spectator=false,existingOnly=false):Promise<boolean>{
  this.close();
  const result=new Promise<boolean>(resolve=>{
   const timer=setTimeout(()=>{this.close();cb({type:"closed",message:"Zeitüberschreitung beim Raumbeitritt."});},8000);
   this.settleJoin=ok=>{clearTimeout(timer);this.settleJoin=undefined;resolve(ok);};
  });
  this.open(room,name,map,cb,spectator,existingOnly);return result;
 }
 currentRoom(){return this.connected()?this.room:null;}
 private open(room:string,name:string,map:number,cb:(m:Msg)=>void,spectator:boolean,existingOnly:boolean){this.retry=undefined;const url=new URL("/race",location.href);url.protocol=location.protocol==="https:"?"wss:":"ws:";
  const ws=this.ws=new WebSocket(url);ws.binaryType="arraybuffer";
  const ping=()=>{if(this.ws===ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:"ping",t:performance.timeOrigin+performance.now()}));};
  ws.onopen=()=>{if(this.ws!==ws)return;ws.send(JSON.stringify({type:"join",room,name,map,spectator,existingOnly,protocol:4,version:this.version,guest:this.guest,token:this.token||undefined}));ping();this.pingTimer=setInterval(ping,1000);};
  let rejectReason:string|undefined; ws.onmessage=e=>{if(this.ws!==ws)return;
   if(e.data instanceof ArrayBuffer){const p=this.decoder.decode(e.data);if(!p)return;const peer=this.peers.find(x=>x.slot===p.slot);if(!peer||peer.id===this.id)return;const now=performance.now();let from=this.interpolate(peer.id,now)??p.pose;if(Math.hypot(from[0]-p.pose[0],from[1]-p.pose[1],from[3]-p.pose[3])>20)from=p.pose;this.transitions.set(peer.id,{from,to:p.pose,at:now});return;}
   try{const m=JSON.parse(String(e.data)) as Msg;
    if(m.type==="pong"&&typeof m.t==="number"&&typeof m.serverNow==="number"){const n=performance.timeOrigin+performance.now(),rtt=n-m.t;if(rtt>=0&&rtt<=this.bestRtt+10){this.bestRtt=Math.min(this.bestRtt,rtt);this.offset=m.serverNow-(m.t+n)/2;this.clockReady=true;}return;}
    if(!this.clockReady&&typeof m.serverNow==="number")this.offset=m.serverNow-(performance.timeOrigin+performance.now());
    if(m.type==="joined"){if(m.resumed&&m.running&&this.seq!==(m.seq??0))this.invalid=true;this.seq=m.seq??0;this.id=m.id??"";this.token=m.token??"";this.retryUntil=0;this.spectator=!!m.spectator;this.room=m.room??room;this.settleJoin?.(true);}
    if(m.type==="start"){this.seq=0;this.invalid=false;}if(m.type==="invalid")this.invalid=true;
    if(["start","lobby","results"].includes(m.type)){this.transitions.clear();this.decoder.clear();this.lastPacket=undefined;}
    if(m.host!==undefined)this.host=m.host;if(m.running!==undefined)this.running=m.running;if(m.map!==undefined)this.map=m.map;if(m.round!==undefined)this.round=m.round;
    if(m.peers){this.peers=m.peers;const ids=new Set(m.peers.map(p=>p.id));for(const id of this.transitions.keys())if(!ids.has(id))this.transitions.delete(id);}
    if(m.type==="error"){rejectReason=m.message;this.settleJoin?.(false);}cb(m);
   }catch{}
  };
  ws.onerror=()=>{if(this.ws===ws&&!this.retryUntil)cb({type:"error",message:"Verbindung fehlgeschlagen."});};
  ws.onclose=e=>{if(this.ws!==ws)return;clearInterval(this.pingTimer);this.ws=undefined;this.id="";this.transitions.clear();this.decoder.clear();this.lastPacket=undefined;if(this.token&&e.code!==1008){if(!this.retryUntil)this.retryUntil=performance.now()+35000;if(performance.now()<this.retryUntil){cb({type:"reconnecting",message:"Verbindung unterbrochen · Wiederverbindung…"});this.retry=setTimeout(()=>this.open(room,name,map,cb,spectator,existingOnly),1500);return;}}this.close();cb({type:"closed",message:rejectReason??"Verbindung getrennt."});};
 }
 canInput(){return this.connected()&&this.running&&!this.invalid&&!this.spectator&&this.ws!.bufferedAmount<8192&&!this.peers.some(p=>p.id===this.id&&(p.finish!==undefined||p.rejected));}
 input(count:number,gas:number,brake:number,steer:number){if(!this.canInput())return false;const i:Input={count,seq:this.seq,gas,brake,steer};this.ws!.send(encodeInput(i));this.seq+=count;return true;}
 otherPoses(now:number):Pose[]{return this.peers.filter(p=>p.id!==this.id&&this.transitions.has(p.id)).map(p=>this.interpolate(p.id,now)!);}
 command(m:object){if(this.connected())this.ws!.send(JSON.stringify(m));}
 lobby(){return {connected:this.connected(),host:!!this.id&&this.id===this.host,spectator:this.spectator,ready:!!this.peers.find(p=>p.id===this.id)?.ready,running:this.running,allReady:this.peers.some(p=>!p.spectator)&&this.peers.filter(p=>!p.spectator).every(p=>p.ready),map:this.map,players:[...this.peers].sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)).map(p=>p.name+(p.spectator?" · Zuschauer":"")+(p.id===this.host?" · Host":"")+(p.finish!==undefined?" · "+(p.finish/1000).toFixed(3)+" s"+(p.verified?" · validiert":" · ungeprüft"):p.rejected?" · Ungültig":p.ready?" · Bereit":""))};}
 invalidRun(){return this.invalid||this.peers.some(p=>p.id===this.id&&p.rejected);}
 reconnecting(){return this.retryUntil>0;}
 names(){return this.peers.map(p=>p.name);}
 connected(){return !!this.id&&this.ws?.readyState===WebSocket.OPEN;}
 close(){this.settleJoin?.(false);this.room="";const old=this.ws;if(old?.readyState===WebSocket.OPEN)old.send(JSON.stringify({type:"leave"}));clearTimeout(this.retry);this.retry=undefined;this.token="";this.invalid=false;this.seq=0;this.retryUntil=0;this.spectator=false;this.ws=undefined;clearInterval(this.pingTimer);this.pingTimer=undefined;this.id="";this.host="";this.running=false;this.peers=[];this.transitions.clear();this.decoder.clear();this.lastPacket=undefined;this.bestRtt=Infinity;this.clockReady=false;this.offset=0;old?.close();}
}
