import {storage} from "./storage";
import {encodeInput,type Input} from "../../packages/protocol/input";
import {mixPose,type Pose} from "./replay";
import {decodeSnapshot} from "../../packages/protocol/pose";
export type Peer={id:string;name:string;ready?:boolean;slot?:number;finish?:number;verified?:boolean;rejected?:boolean;spectator?:boolean};
type Msg={type:string;id?:string;map?:number;room?:string;peers?:Peer[];message?:string;host?:string;running?:boolean;round?:number;startAt?:number;endAt?:number;serverNow?:number;t?:number;token?:string;resumed?:boolean;spectator?:boolean;seq?:number};
export class Network{
 private room="";private settleJoin?:(ok:boolean)=>void;private ws?:WebSocket;private id="";private peers:Peer[]=[];private last=0;private host="";private running=false;private map=0;private round=0;
 private offset=0;private bestRtt=Infinity;private clockReady=false;private pingTimer?:ReturnType<typeof setInterval>;private lastPacket?:Uint8Array;
 private seq=0;private invalid=false;private guest="";constructor(private version:string){let id=storage.getItem("trackhania:guest");if(!id||! /^[a-f0-9-]{36}$/i.test(id)){id=crypto.randomUUID();storage.setItem("trackhania:guest",id);}this.guest=id;}
 private token="";private retry?:ReturnType<typeof setTimeout>;private spectator=false;private retryUntil=0;
 private samples=new Map<string,{time:number;pose:Pose}[]>();
 private lastSnapshot=0;private lastArrival=0;private jitter=0;private displayDelay=100;private displayTime=0;private rtt=0;
 private pending:Input[]=[];private flushTimer?:ReturnType<typeof setTimeout>;
 private clearSnapshots(){this.samples.clear();this.lastSnapshot=0;this.lastArrival=0;this.displayTime=0;this.jitter=0;this.displayDelay=100;}
 private receiveSnapshot(packet:ArrayBuffer){
  const m=decodeSnapshot(packet);if(!m||m.time<=this.lastSnapshot)return;
  const now=performance.now();
  if(this.lastSnapshot&&this.lastArrival){const d=Math.abs((now-this.lastArrival)-(m.time-this.lastSnapshot));this.jitter+=.12*(Math.min(500,d)-this.jitter);}
  this.lastSnapshot=m.time;this.lastArrival=now;
  for(const p of m.poses){const peer=this.peers.find(x=>x.slot===p.slot);if(!peer||peer.id===this.id)continue;
   const a=this.samples.get(peer.id)??[],last=a[a.length-1];
   // Respawn or discontinuity: do not interpolate through walls.
   if(last&&Math.hypot(last.pose[0]-p.pose[0],last.pose[1]-p.pose[1],last.pose[3]-p.pose[3])>20)a.length=0;
   a.push({time:m.time,pose:p.pose});while(a.length>32)a.shift();this.samples.set(peer.id,a);
  }
 }
 private interpolate(id:string,time:number):Pose|undefined{
  const a=this.samples.get(id);if(!a?.length)return;
  while(a.length>2&&a[1].time<=time)a.shift();
  if(time<=a[0].time)return a[0].pose;
  if(a.length>=2&&time<=a[1].time)return mixPose(a[0].pose,a[1].pose,(time-a[0].time)/Math.max(1,a[1].time-a[0].time));
  // A short bounded linear extrapolation, then freeze until the next sample.
  const b=a[a.length-1],prev=a[a.length-2];if(!prev)return b.pose;
  const dt=b.time-prev.time,extra=Math.min(65,Math.max(0,time-b.time));
  if(dt<=0||dt>200)return b.pose;
  const scale=extra/dt,p=b.pose,q=prev.pose;
  return [p[0]+(p[0]-q[0])*scale,p[1]+(p[1]-q[1])*scale,p[2],p[3]+(p[3]-q[3])*scale,p[4],p[5],p[6],p[7],p[8]];
 }
 latency(){return Math.round(this.rtt);}
 congested(){return (this.ws?.bufferedAmount??0)>=8192||this.pending.length>=8||this.pending.reduce((n,p)=>n+p.count,0)>36;}
 private clearPending(){clearTimeout(this.flushTimer);this.flushTimer=undefined;this.pending=[];}
 private flush(){
  clearTimeout(this.flushTimer);this.flushTimer=undefined;
  if(!this.pending.length)return;
  if(this.ws?.readyState!==WebSocket.OPEN){this.invalid=true;this.clearPending();return;}
  if(this.ws.bufferedAmount>8192){this.flushTimer=setTimeout(()=>this.flush(),16);return;}
  const bytes=new Uint8Array(this.pending.length*8);this.pending.forEach((v,i)=>bytes.set(new Uint8Array(encodeInput(v)),i*8));
  try{this.ws.send(bytes);this.pending=[];}catch{this.invalid=true;this.clearPending();}
 }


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
  ws.onopen=()=>{if(this.ws!==ws)return;ws.send(JSON.stringify({type:"join",room,name,map,spectator,existingOnly,protocol:5,version:this.version,guest:this.guest,token:this.token||undefined}));ping();this.pingTimer=setInterval(ping,1000);};
  let rejectReason:string|undefined; ws.onmessage=e=>{if(this.ws!==ws)return;
   if(e.data instanceof ArrayBuffer){this.receiveSnapshot(e.data);return;}
   try{const m=JSON.parse(String(e.data)) as Msg;
    if(m.type==="pong"&&typeof m.t==="number"&&typeof m.serverNow==="number"){const n=performance.timeOrigin+performance.now(),rtt=n-m.t;if(rtt>=0&&rtt<10000){this.rtt=this.rtt?this.rtt*.8+rtt*.2:rtt;this.bestRtt=Math.min(this.bestRtt+2,rtt);if(rtt<=this.bestRtt+30){const next=m.serverNow-(m.t+n)/2;this.offset=this.clockReady?this.offset+Math.max(-5,Math.min(5,(next-this.offset)*.2)):next;this.clockReady=true;}}return;}
    if(!this.clockReady&&typeof m.serverNow==="number")this.offset=m.serverNow-(performance.timeOrigin+performance.now());
    if(m.type==="joined"){if(m.resumed&&m.running&&this.seq!==(m.seq??0))this.invalid=true;this.seq=m.seq??0;this.id=m.id??"";this.token=m.token??"";this.retryUntil=0;this.spectator=!!m.spectator;this.room=m.room??room;this.settleJoin?.(true);}
    if(m.type==="start"){this.clearPending();this.seq=0;this.invalid=false;}if(m.type==="results"||m.type==="lobby")this.clearPending();if(m.type==="invalid")this.invalid=true;
    if(["start","lobby","results"].includes(m.type)){this.clearSnapshots();this.lastPacket=undefined;}
    if(m.host!==undefined)this.host=m.host;if(m.running!==undefined)this.running=m.running;if(m.map!==undefined)this.map=m.map;if(m.round!==undefined)this.round=m.round;
    if(m.peers){const previous=this.peers;for(const p of m.peers){const old=previous.find(x=>x.slot!==undefined&&x.slot===p.slot);if(old&&old.id!==p.id)this.samples.delete(old.id);}this.peers=m.peers;const ids=new Set(m.peers.map(p=>p.id));for(const id of this.samples.keys())if(!ids.has(id))this.samples.delete(id);}
    if(m.type==="error"){rejectReason=m.message;this.settleJoin?.(false);}cb(m);
   }catch{}
  };
  ws.onerror=()=>{if(this.ws===ws&&!this.retryUntil)cb({type:"error",message:"Verbindung fehlgeschlagen."});};
  ws.onclose=e=>{if(this.ws!==ws)return;clearInterval(this.pingTimer);this.ws=undefined;this.id="";if(this.pending.length)this.invalid=true;this.clearPending();this.clearSnapshots();this.lastPacket=undefined;if(this.token&&e.code!==1008){if(!this.retryUntil)this.retryUntil=performance.now()+35000;if(performance.now()<this.retryUntil){cb({type:"reconnecting",message:"Verbindung unterbrochen · Wiederverbindung…"});this.retry=setTimeout(()=>this.open(room,name,map,cb,spectator,existingOnly),1500);return;}}this.close();cb({type:"closed",message:rejectReason??"Verbindung getrennt."});};
 }
 canInput(){return this.connected()&&this.running&&!this.invalid&&!this.spectator&&this.ws!.bufferedAmount<8192&&this.pending.length<8&&this.pending.reduce((n,p)=>n+p.count,0)<=36&&!this.peers.some(p=>p.id===this.id&&(p.finish!==undefined||p.rejected));}
 input(count:number,gas:number,brake:number,steer:number){if(!this.canInput())return false;const i:Input={count,seq:this.seq,gas,brake,steer},last=this.pending[this.pending.length-1];if(last&&last.count+count<=12&&last.gas===gas&&last.brake===brake&&last.steer===steer)last.count+=count;else this.pending.push(i);this.seq+=count;if(this.pending.length>=8||this.pending.reduce((n,p)=>n+p.count,0)>=36)this.flush();else if(!this.flushTimer)this.flushTimer=setTimeout(()=>this.flush(),25);return true;}
 otherPoses(_now:number):Pose[]{
  const target=Math.max(80,Math.min(240,60+this.rtt*.5+this.jitter*2.5));this.displayDelay+=(target-this.displayDelay)*.035;
  const desired=this.serverTime()-this.displayDelay;this.displayTime=Math.max(this.displayTime,Math.min(desired,this.lastSnapshot+65||desired));
  const out:Pose[]=[];for(const p of this.peers){if(p.id===this.id)continue;const pose=this.interpolate(p.id,this.displayTime);if(pose)out.push(pose);}return out;
 }
 command(m:object){if(this.connected())this.ws!.send(JSON.stringify(m));}
 lobby(){return {connected:this.connected(),host:!!this.id&&this.id===this.host,spectator:this.spectator,ready:!!this.peers.find(p=>p.id===this.id)?.ready,running:this.running,allReady:this.peers.some(p=>!p.spectator)&&this.peers.filter(p=>!p.spectator).every(p=>p.ready),map:this.map,players:[...this.peers].sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)).map(p=>p.name+(p.spectator?" · Zuschauer":"")+(p.id===this.host?" · Host":"")+(p.finish!==undefined?" · "+(p.finish/1000).toFixed(3)+" s"+(p.verified?" · validiert":" · ungeprüft"):p.rejected?" · Ungültig":p.ready?" · Bereit":""))};}
 invalidRun(){return this.invalid||this.peers.some(p=>p.id===this.id&&p.rejected);}
 reconnecting(){return this.retryUntil>0;}
 names(){return this.peers.map(p=>p.name);}
 connected(){return !!this.id&&this.ws?.readyState===WebSocket.OPEN;}
 close(){this.clearPending();this.rtt=0;this.settleJoin?.(false);this.room="";const old=this.ws;if(old?.readyState===WebSocket.OPEN)old.send(JSON.stringify({type:"leave"}));clearTimeout(this.retry);this.retry=undefined;this.token="";this.invalid=false;this.seq=0;this.retryUntil=0;this.spectator=false;this.ws=undefined;clearInterval(this.pingTimer);this.pingTimer=undefined;this.id="";this.host="";this.running=false;this.peers=[];this.clearSnapshots();this.lastPacket=undefined;this.bestRtt=Infinity;this.clockReady=false;this.offset=0;old?.close();}
}
