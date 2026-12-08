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
