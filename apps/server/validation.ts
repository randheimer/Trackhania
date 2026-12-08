import type {Input} from "../../packages/protocol/input";
import type {Pose} from "../../packages/protocol/pose";
const bytes=await Bun.file("dist/sim.wasm").arrayBuffer();
export const physicsVersion=new Bun.CryptoHasher("sha256").update(new Uint8Array(bytes)).digest("hex");
const module=await WebAssembly.compile(bytes);
type Sim={select_track(i:number):void;step(g:number,b:number,s:number):void;state(i:number):number};
export class Run{
 private sim:Sim;steps=0;invalid=false;finished=false;lastRelay=0;
 constructor(map:number){this.sim=new WebAssembly.Instance(module).exports as unknown as Sim;this.sim.select_track(map);}
 apply(i:Input,elapsed:number){
  if(this.invalid||this.finished)return false;
  // Bound accepted simulation work to elapsed server time plus clock/network tolerance.
  if(i.seq!==this.steps||i.seq+i.count>21600||i.seq+i.count>Math.floor(Math.max(0,elapsed)*.12)+30){this.invalid=true;return false;}
  for(let n=0;n<i.count;n++){this.sim.step(i.gas,i.brake,i.steer);this.steps++;if(this.sim.state(6)>0&&this.sim.state(5)===4){this.finished=true;break;}}
  return true;
 }
 pose():Pose{return [this.sim.state(0),this.sim.state(1),this.sim.state(2),this.sim.state(10),this.sim.state(11)];}
}
