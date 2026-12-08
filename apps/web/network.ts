import type {Pose} from "./replay";
export type Peer={id:string;name:string;ready?:boolean;pose?:Pose};
type Msg={type:string;id?:string;map?:number;room?:string;peers?:Peer[];message?:string;host?:string;running?:boolean};
export class Network{
 private ws?:WebSocket;private id="";private peers:Peer[]=[];private last=0;private host="";private running=false;private map=0;
 private callback?:(m:Msg)=>void;
 private transitions=new Map<string,{from:Pose;to:Pose;at:number}>();
 private interpolate(id:string,now:number):Pose|undefined{const a=this.transitions.get(id);if(!a)return;const t=Math.max(0,Math.min(1,(now-a.at)/100));const delta=Math.atan2(Math.sin(a.to[2]-a.from[2]),Math.cos(a.to[2]-a.from[2]));return [a.from[0]+(a.to[0]-a.from[0])*t,a.from[1]+(a.to[1]-a.from[1])*t,a.from[2]+delta*t,a.from[3]+(a.to[3]-a.from[3])*t,a.from[4]+(a.to[4]-a.from[4])*t];}
 connect(room:string,name:string,map:number,cb:(m:Msg)=>void){
  this.close();this.callback=cb;
  const url=new URL("/race",location.href);url.protocol=location.protocol==="https:"?"wss:":"ws:";
  const ws=this.ws=new WebSocket(url);
  ws.onopen=()=>{if(this.ws===ws)ws.send(JSON.stringify({type:"join",room,name,map}));};
  ws.onmessage=e=>{if(this.ws!==ws)return;try{const m=JSON.parse(String(e.data)) as Msg;if(m.type==="joined"){this.id=m.id??"";}if(m.type==="lobby")this.transitions.clear();if(m.host!==undefined)this.host=m.host;if(m.running!==undefined)this.running=m.running;if(m.map!==undefined)this.map=m.map;if(m.peers){const now=performance.now();this.peers=m.peers;const ids=new Set(m.peers.map(p=>p.id));for(const id of this.transitions.keys())if(!ids.has(id))this.transitions.delete(id);for(const p of m.peers){if(!p.pose||p.id===this.id)continue;const old=this.transitions.get(p.id);if(old&&p.pose.every((n,i)=>n===old.to[i]))continue;let from=this.interpolate(p.id,now)??p.pose;if(Math.hypot(from[0]-p.pose[0],from[1]-p.pose[1])>20)from=p.pose;this.transitions.set(p.id,{from,to:p.pose,at:now});}}cb(m);}catch{}};
  ws.onerror=()=>{if(this.ws===ws)cb({type:"error",message:"Verbindung fehlgeschlagen."});};
  ws.onclose=()=>{if(this.ws===ws){this.ws=undefined;this.peers=[];this.transitions.clear();this.id="";cb({type:"closed",message:"Verbindung getrennt."});}};
 }
 send(pose:Pose){const now=performance.now();if(this.ws?.readyState!==WebSocket.OPEN||!this.id||now-this.last<66||this.ws.bufferedAmount>8192)return;this.last=now;this.ws.send(JSON.stringify({type:"pose",pose}));}
 otherPoses(now:number):Pose[]{return this.peers.filter(p=>p.id!==this.id&&p.pose).map(p=>this.interpolate(p.id,now)??p.pose!);}
 command(m:object){if(this.connected())this.ws!.send(JSON.stringify(m));}
 lobby(){return {connected:this.connected(),host:this.id===this.host,ready:!!this.peers.find(p=>p.id===this.id)?.ready,running:this.running,allReady:this.peers.length>0&&this.peers.every(p=>p.ready),map:this.map,players:this.peers.map(p=>p.name+(p.id===this.host?" · Host":"")+(p.ready?" · Bereit":""))};}
 names(){return this.peers.map(p=>p.name);}
 connected(){return !!this.id&&this.ws?.readyState===WebSocket.OPEN;}
 close(){const old=this.ws;this.ws=undefined;this.id="";this.host="";this.running=false;this.peers=[];this.transitions.clear();old?.close();}
}
