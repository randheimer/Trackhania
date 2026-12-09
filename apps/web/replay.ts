import {storage} from "./storage";
import {mixQuat,normalizeQuat,type Quat} from "./math";
// xyz (x,z,y), legacy heading/pitch for HUD, quaternion for full 3D orientation.
export type Pose=[number,number,number,number,number,number,number,number,number];
export type Sample=[number,...Pose];
export type RecordData={ticks:number,samples:Sample[];splits?:number[]};
const LIMIT=7200;
const key=(map:number|string)=>"trackhania:physics-7:"+map;
export const poseQuat=(p:Pose)=>normalizeQuat(p.slice(5,9) as Quat);
export function mixPose(p:Pose,q:Pose,t:number):Pose{
 const angle=Math.atan2(Math.sin(q[2]-p[2]),Math.cos(q[2]-p[2]));
 return [p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,p[2]+angle*t,p[3]+(q[3]-p[3])*t,p[4]+(q[4]-p[4])*t,...mixQuat(poseQuat(p),poseQuat(q),t)];
}
export function loadRecord(map:number|string):RecordData|null{
 try{const v=JSON.parse(storage.getItem(key(map))??"null") as RecordData|null;
  if(!v||!Number.isInteger(v.ticks)||v.ticks<=0||!Array.isArray(v.samples)||v.samples.length>LIMIT)return null;
  let last=-1;for(const s of v.samples){if(!Array.isArray(s)||s.length!==10||!s.every(Number.isFinite)||!Number.isInteger(s[0])||s[0]<=last||s[0]>v.ticks)return null;last=s[0];}
  if(v.splits!==undefined&&(!Array.isArray(v.splits)||v.splits.length>4||!v.splits.every(n=>Number.isFinite(n)&&n>=0&&n<=v.ticks)))delete v.splits;
  return v;
 }catch{return null;}
}
export function saveRecord(map:number|string,v:RecordData){try{storage.setItem(key(map),JSON.stringify(v));}catch{}}
export class Recorder{
 samples:Sample[]=[];private overflow=false;
 add(tick:number,pose:Pose,force=false){if(this.overflow||(!force&&tick%6!==0))return;const last=this.samples[this.samples.length-1];if(last&&tick===last[0])this.samples.pop();if(this.samples.length>=LIMIT){this.samples=[];this.overflow=true;return;}this.samples.push([tick,...pose]);}
 finish(ticks:number):RecordData{return {ticks,samples:this.overflow?[]:this.samples};}
}
export function poseAt(record:RecordData|null,tick:number):Pose|undefined{
 const a=record?.samples;if(!a?.length||tick<0||tick>(record?.ticks??0))return;
 let l=0,r=a.length-1;while(l<r){const m=Math.ceil((l+r)/2);if(a[m][0]<=tick)l=m;else r=m-1;}
 const p=a[l],q=a[Math.min(l+1,a.length-1)],t=q[0]===p[0]?0:Math.max(0,Math.min(1,(tick-p[0])/(q[0]-p[0])));
 const from=p.slice(1) as Pose,to=q.slice(1) as Pose;
 return Math.hypot(to[0]-from[0],to[1]-from[1],to[3]-from[3])>12?from:mixPose(from,to,t);
}
