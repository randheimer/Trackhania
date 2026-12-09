// Protocol 4: compact 16-byte pose keyframes and 9-byte signed deltas.
// Quantized x,z,y and quaternion. Heading/pitch are reconstructed from quaternion.
export type Pose=[number,number,number,number,number,number,number,number,number];
export const POSE_SIZE=16;
const COMPONENTS=7,FULL=4,DELTA=5;
export function encodePose(p:Pose,slot=0):ArrayBuffer{
 const buf=new ArrayBuffer(POSE_SIZE),v=new DataView(buf);v.setUint8(0,FULL);v.setUint8(1,slot);
 const len=Math.hypot(p[5],p[6],p[7],p[8])||1,sign=p[8]<0?-1:1;
 const a=[p[0]*100,p[1]*100,p[3]*100,...p.slice(5,9).map(n=>n/len*sign*32767)];
 for(let i=0;i<COMPONENTS;i++)v.setInt16(2+i*2,Math.max(-32768,Math.min(32767,Math.round(a[i]))),true);
 return buf;
}
export function decodePose(buf:ArrayBuffer|ArrayBufferView):{slot:number;pose:Pose}|null{
 const v=ArrayBuffer.isView(buf)?new DataView(buf.buffer,buf.byteOffset,buf.byteLength):new DataView(buf);
 if(v.byteLength!==POSE_SIZE||v.getUint8(0)!==FULL||v.getUint8(1)>=8)return null;
 const x=v.getInt16(2,true)/100,z=v.getInt16(4,true)/100,y=v.getInt16(6,true)/100;
 const raw=Array.from({length:4},(_,i)=>v.getInt16(8+i*2,true)/32767),len=Math.hypot(...raw);
 if(Math.abs(x)>310||Math.abs(z)>310||Math.abs(y)>100||len<.95||len>1.05)return null;
 const [a,b,c,d]=raw.map(n=>n/len),fx=2*(a*c+b*d),fy=2*(b*c-a*d),fz=1-2*(a*a+b*b);
 const pose:Pose=[x,z,Math.atan2(fx,fz),y,Math.asin(Math.max(-1,Math.min(1,fy))),a,b,c,d];return {slot:v.getUint8(1),pose};
}
export class PoseEncoder{
 private states=new Map<number,{q:Int16Array;at:number}>();
 clear(){this.states.clear();}
 encode(p:Pose,slot:number,now:number,force=false):ArrayBuffer|null{
  const full=encodePose(p,slot),v=new DataView(full),q=new Int16Array(COMPONENTS);
  for(let i=0;i<COMPONENTS;i++)q[i]=v.getInt16(2+i*2,true);
  const old=this.states.get(slot);let result=full;
  if(!force&&old&&now-old.at<1000){
   const delta=Array.from(q,(n,i)=>n-old.q[i]);
   if(delta.every(n=>n===0))return null;
   if(delta.every(n=>n>=-127&&n<=127)){result=new ArrayBuffer(COMPONENTS+2);const out=new DataView(result);out.setUint8(0,DELTA);out.setUint8(1,slot);delta.forEach((n,i)=>out.setInt8(i+2,n));}
  }
  this.states.set(slot,{q,at:result===full?now:old!.at});return result;
 }
}
export class PoseDecoder{
 private states=new Map<number,Int16Array>();
 clear(){this.states.clear();}
 decode(bytes:ArrayBuffer):{slot:number;pose:Pose}|null{
  if(bytes.byteLength<2)return null;const v=new DataView(bytes),slot=v.getUint8(1);if(slot>=8)return null;
  let full=bytes;
  if(v.getUint8(0)===DELTA){
   const old=this.states.get(slot);if(!old||bytes.byteLength!==COMPONENTS+2)return null;
   full=new ArrayBuffer(POSE_SIZE);const w=new DataView(full);w.setUint8(0,FULL);w.setUint8(1,slot);
   for(let i=0;i<COMPONENTS;i++){const n=old[i]+v.getInt8(i+2);if(n< -32768||n>32767)return null;w.setInt16(2+i*2,n,true);}
  }
  const p=decodePose(full);if(!p)return null;
  const w=new DataView(full),q=new Int16Array(COMPONENTS);for(let i=0;i<COMPONENTS;i++)q[i]=w.getInt16(2+i*2,true);this.states.set(slot,q);return p;
 }
}

// Protocol 5: independently decodable, server-clock-stamped room snapshot.
// One websocket message, up to 7 other drivers, no delta baseline dependencies.
export type TimedPose={slot:number;pose:Pose};
export function encodeSnapshot(time:number,poses:TimedPose[]):ArrayBuffer{
 const count=Math.min(8,poses.length),b=new ArrayBuffer(10+count*POSE_SIZE),v=new DataView(b);
 v.setUint8(0,6);v.setUint8(1,count);v.setFloat64(2,time,true);
 const dst=new Uint8Array(b);for(let i=0;i<count;i++)dst.set(new Uint8Array(encodePose(poses[i].pose,poses[i].slot)),10+i*POSE_SIZE);
 return b;
}
export function decodeSnapshot(b:ArrayBuffer):{time:number;poses:TimedPose[]}|null{
 if(b.byteLength<10)return null;const v=new DataView(b),count=v.getUint8(1),time=v.getFloat64(2,true);
 if(v.getUint8(0)!==6||count>8||!Number.isFinite(time)||b.byteLength!==10+count*POSE_SIZE)return null;
 const poses:TimedPose[]=[];const slots=new Set<number>();
 for(let i=0;i<count;i++){const p=decodePose(new Uint8Array(b,10+i*POSE_SIZE,POSE_SIZE));if(!p||slots.has(p.slot))return null;slots.add(p.slot);poses.push(p);}
 return {time,poses};
}
