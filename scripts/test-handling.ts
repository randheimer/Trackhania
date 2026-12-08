import assert from "node:assert/strict";
import {Run,physicsVersion} from "../apps/server/validation";
import {encodeInput,decodeInput,quantize} from "../packages/protocol/input";
const bytes=await Bun.file("dist/sim.wasm").arrayBuffer();
assert.equal(physicsVersion,new Bun.CryptoHasher("sha256").update(new Uint8Array(bytes)).digest("hex"));
const module=await WebAssembly.compile(bytes);
type Sim={select_track(i:number):void,step(g:number,b:number,s:number):void,state(i:number):number};
let count=0;
for(const map of [0,5,14,30,47,48,49]){
 const local=new WebAssembly.Instance(module).exports as unknown as Sim;
 local.select_track(map);
 const authoritative=new Run(map);
 for(let seq=0;seq<720;seq+=8){
  const cmd={seq,count:8,...quantize(seq<408?0.98:0.42,seq>520&&seq<592?0.66:0,seq<220?0:Math.sin(seq/42)*0.45)};
  const decoded=decodeInput(new Uint8Array(encodeInput(cmd)))!;
  for(let i=0;i<cmd.count;i++)local.step(cmd.gas,cmd.brake,cmd.steer);
  assert.ok(authoritative.apply(decoded,((seq+8)*1000)/120));
  const pose=[0,1,2,10,11,21,22,23,24].map(i=>local.state(i));
  assert.ok(pose.every(Number.isFinite));
  assert.deepEqual(authoritative.pose(),pose,`Pose mismatch on track ${map} at tick ${seq+8}`);
  count++;
 }
 assert.equal(authoritative.steps,720);
}
console.log(`Matched ${count} real input batches bit-for-bit between browser WASM and server replay across seven courses.`);