import type {Pose} from "./replay";
export type Peer={id:string;name:string;pose?:Pose};
type Msg={type:string;id?:string;map?:number;room?:string;peers?:Peer[];message?:string};
export class Network{
 private ws?:WebSocket;private id="";private peers:Peer[]=[];private last=0;
 private callback?:(m:Msg)=>void;
 connect(room:string,name:string,map:number,cb:(m:Msg)=>void){
  this.close();this.callback=cb;
  const url=new URL("/race",location.href);url.protocol=location.protocol==="https:"?"wss:":"ws:";
  const ws=this.ws=new WebSocket(url);
  ws.onopen=()=>{if(this.ws===ws)ws.send(JSON.stringify({type:"join",room,name,map}));};
  ws.onmessage=e=>{if(this.ws!==ws)return;try{const m=JSON.parse(String(e.data)) as Msg;if(m.type==="joined"){this.id=m.id??"";}if(m.peers)this.peers=m.peers;cb(m);}catch{}};
  ws.onerror=()=>{if(this.ws===ws)cb({type:"error",message:"Verbindung fehlgeschlagen."});};
  ws.onclose=()=>{if(this.ws===ws){this.ws=undefined;this.peers=[];this.id="";cb({type:"closed",message:"Verbindung getrennt."});}};
 }
 send(pose:Pose){const now=performance.now();if(this.ws?.readyState!==WebSocket.OPEN||!this.id||now-this.last<66||this.ws.bufferedAmount>8192)return;this.last=now;this.ws.send(JSON.stringify({type:"pose",pose}));}
 otherPoses():Pose[]{return this.peers.filter(p=>p.id!==this.id&&p.pose).map(p=>p.pose!);}
 names(){return this.peers.map(p=>p.name);}
 connected(){return !!this.id&&this.ws?.readyState===WebSocket.OPEN;}
 close(){const old=this.ws;this.ws=undefined;this.id="";this.peers=[];old?.close();}
}
