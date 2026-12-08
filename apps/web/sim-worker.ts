export {};
// The live race has a private WASM instance. No DOM or rendering work.
type Sim={reset():void;respawn():void;step(g:number,b:number,s:number):void;state(i:number):number;select_track(i:number):void;custom_point3(i:number,x:number,y:number,z:number,bank:number,surface:number):number;custom_commit():number};
type Command={kind:"select";epoch:number;map:number;layout?:{points:number[][];banks:number[];surfaces:number[]}}|{kind:"reset"|"respawn";epoch:number}|{kind:"step";epoch:number;count:number;gas:number;brake:number;steer:number};
const scope=self as unknown as {postMessage:(v:unknown,transfer?:Transferable[])=>void;onmessage:((e:MessageEvent<Command>)=>void)|null};
async function init(){
 const response=await fetch("/sim.wasm");if(!response.ok)throw Error("WASM unavailable");
 const {instance}=await WebAssembly.instantiate(await response.arrayBuffer());const sim=instance.exports as unknown as Sim;
 let epoch=0;
 const snapshot=(out:Float32Array,offset:number)=>{for(let i=0;i<25;i++)out[offset+i]=sim.state(i);};
 const reply=(kind:string,n:number)=>{const a=new Float32Array(n*25);snapshot(a,0);scope.postMessage({kind,epoch,data:a},[a.buffer]);};
 scope.onmessage=e=>{const m=e.data;try{
  if(m.kind==="step"){
   if(m.epoch!==epoch)return;
   const n=Math.max(1,Math.min(12,Math.floor(m.count))),a=new Float32Array(n*25);
   for(let i=0;i<n;i++){sim.step(m.gas,m.brake,m.steer);snapshot(a,i*25);}
   scope.postMessage({kind:"steps",epoch,data:a},[a.buffer]);return;
  }
  epoch=m.epoch;
  if(m.kind==="select"){if(m.layout){for(let i=0;i<128;i++){const p=m.layout.points[i];if(!sim.custom_point3(i,p[0],p[1],p[2],m.layout.banks[i],m.layout.surfaces[i]))throw Error("Invalid custom track");}if(!sim.custom_commit())throw Error("Invalid custom track");}else sim.select_track(m.map);}
  else if(m.kind==="reset")sim.reset();else if(m.kind==="respawn")sim.respawn();
  reply("state",1);
 }catch(e){scope.postMessage({kind:"error",epoch,message:String(e)});}};
 reply("ready",1);
}
void init().catch(e=>scope.postMessage({kind:"error",epoch:0,message:String(e)}));
