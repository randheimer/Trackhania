// Version 1: 12-byte fixed-size quantized pose. Slot is server assigned.
// x,z,y in centimeters, yaw and pitch in radians. All signed little-endian i16.
export type Pose=[number,number,number,number,number];
export const POSE_SIZE=12;
export function encodePose(p:Pose,slot=0):ArrayBuffer{
 const buf=new ArrayBuffer(POSE_SIZE),v=new DataView(buf);v.setUint8(0,1);v.setUint8(1,slot);
 const a=[p[0]*100,p[1]*100,Math.atan2(Math.sin(p[2]),Math.cos(p[2]))*10000,p[3]*100,p[4]*10000];
 for(let i=0;i<5;i++)v.setInt16(2+i*2,Math.max(-32768,Math.min(32767,Math.round(a[i]))),true);
 return buf;
}
export function decodePose(buf:ArrayBuffer|ArrayBufferView):{slot:number;pose:Pose}|null{
 const v=ArrayBuffer.isView(buf)?new DataView(buf.buffer,buf.byteOffset,buf.byteLength):new DataView(buf);
 if(v.byteLength!==POSE_SIZE||v.getUint8(0)!==1)return null;
 const pose:Pose=[v.getInt16(2,true)/100,v.getInt16(4,true)/100,v.getInt16(6,true)/10000,v.getInt16(8,true)/100,v.getInt16(10,true)/10000];
 if(Math.abs(pose[0])>300||Math.abs(pose[1])>300||Math.abs(pose[2])>3.142||Math.abs(pose[3])>100||Math.abs(pose[4])>2)return null;
 return {slot:v.getUint8(1),pose};
}

// Version 3: signed 8-bit deltas against the previous successfully queued frame.
// TCP WebSocket ordering is required; periodic full frames reset the baseline.
export class PoseEncoder{
 private states=new Map<number,{q:Int16Array;at:number}>();
 clear(){this.states.clear();}
 encode(p:Pose,slot:number,now:number,force=false):ArrayBuffer|null{
  const full=encodePose(p,slot),v=new DataView(full),q=new Int16Array(5);
  for(let i=0;i<5;i++)q[i]=v.getInt16(2+i*2,true);
  const old=this.states.get(slot);let result=full;
  if(!force&&old&&now-old.at<1000){
   const d=Array.from(q,(n,i)=>n-old.q[i]);
   if(d.every(n=>n===0))return null;
   if(d.every(n=>n>=-127&&n<=127)){result=new ArrayBuffer(7);const out=new DataView(result);out.setUint8(0,3);out.setUint8(1,slot);d.forEach((n,i)=>out.setInt8(i+2,n));}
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
  if(v.getUint8(0)===3){
   const old=this.states.get(slot);if(!old||bytes.byteLength!==7)return null;
   full=new ArrayBuffer(12);const w=new DataView(full);w.setUint8(0,1);w.setUint8(1,slot);
   for(let i=0;i<5;i++){const n=old[i]+v.getInt8(i+2);if(n< -32768||n>32767)return null;w.setInt16(2+i*2,n,true);}
  }
  const p=decodePose(full);if(!p)return null;
  const w=new DataView(full),q=new Int16Array(5);for(let i=0;i<5;i++)q[i]=w.getInt16(2+i*2,true);this.states.set(slot,q);return p;
 }
}
