import type {TrackLayout} from "./editor";
const STRIDE=25;
type Reply={kind:string;epoch:number;data?:Float32Array;message?:string};
export class Physics{
 private worker=new Worker("/sim-worker.js",{type:"module"});
 private epoch=0;private busy=true;private ready=false;private queue:Float32Array[]=[];
 private current=new Float32Array(STRIDE);error="";
 async init(){
  await new Promise<void>((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error("Physik-Worker antwortet nicht.")),8000);
   this.worker.onmessage=(e:MessageEvent<Reply>)=>{
    const m=e.data;if(m.epoch!==this.epoch)return;
    if(m.kind==="error"){this.error=m.message??"Physikfehler";this.busy=false;clearTimeout(timeout);if(!this.ready)reject(Error(this.error));return;}
    if(!m.data||m.data.length%STRIDE!==0)return;
    if(m.kind==="ready"){this.current.set(m.data.subarray(0,STRIDE));this.ready=true;this.busy=false;clearTimeout(timeout);resolve();return;}
    if(m.kind==="state"){this.current.set(m.data.subarray(0,STRIDE));this.queue=[];}
    else if(m.kind==="steps")this.queue.push(m.data);
    this.busy=false;
   };
   this.worker.onerror=e=>{this.error=e.message||"Physik-Worker beendet";this.busy=false;clearTimeout(timeout);if(!this.ready)reject(Error(this.error));};
  });
 }
 state(i:number){return this.current[i]??0;}
 waiting(){return this.busy;}
 private command(kind:string,fields:object={},initial?:number[]){
  this.epoch++;this.queue=[];this.busy=true;if(initial)this.current.set(initial);
  this.worker.postMessage({kind,epoch:this.epoch,...fields});
 }
 select(map:number,initial:number[],layout?:TrackLayout){this.command("select",{map,layout},initial);}
 reset(initial:number[]){this.command("reset",{},initial);}
 respawn(){this.command("respawn");}
 advance(count:number,gas:number,brake:number,steer:number){
  if(this.busy||this.error||count<1)return false;
  this.busy=true;this.worker.postMessage({kind:"step",epoch:this.epoch,count:Math.min(count,12),gas,brake,steer});return true;
 }
 drain(fn:()=>void){for(const a of this.queue){for(let i=0;i<a.length;i+=STRIDE){this.current.set(a.subarray(i,i+STRIDE));fn();}}this.queue=[];}
}
