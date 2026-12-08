import {storage} from "./storage";
// Cosmetic, collision-free local best-run playback. Not a ranked proof.
export type Pose=[number,number,number,number,number];
export type Sample=[number,number,number,number,number,number];
export type RecordData={ticks:number,samples:Sample[];splits?:number[]};
const LIMIT=7200;
const key=(map:number|string)=>"trackhania:physics-5:"+map;
export function loadRecord(map:number|string):RecordData|null{
 try{
  const v=JSON.parse(storage.getItem(key(map))??"null") as RecordData|null;
  if(!v||!Number.isInteger(v.ticks)||v.ticks<=0||!Array.isArray(v.samples)||v.samples.length>LIMIT)return null;
  let last=-1;for(const s of v.samples){if(!Array.isArray(s)||s.length!==6||!s.every(Number.isFinite)||!Number.isInteger(s[0])||s[0]<=last||s[0]>v.ticks)return null;last=s[0];}
  if(v.splits!==undefined&&(!Array.isArray(v.splits)||v.splits.length>4||!v.splits.every(n=>Number.isFinite(n)&&n>=0&&n<=v.ticks)))delete v.splits;
  return v;
 }catch{return null;}
}
export function saveRecord(map:number|string,v:RecordData){try{storage.setItem(key(map),JSON.stringify(v));}catch{/* Session best remains available. */}}
export class Recorder{
 samples:Sample[]=[];private overflow=false;
 add(tick:number,x:number,z:number,yaw:number,y=0,pitch=0,force=false){
  if(this.overflow||(!force&&tick%6!==0))return;
  const last=this.samples[this.samples.length-1];
  if(last&&tick===last[0])this.samples.pop();
  if(this.samples.length>=LIMIT){this.samples=[];this.overflow=true;return;}
  this.samples.push([tick,x,z,yaw,y,pitch]);
 }
 finish(ticks:number):RecordData{return {ticks,samples:this.overflow?[]:this.samples};}
}
export function poseAt(record:RecordData|null,tick:number):Pose|undefined{
 const a=record?.samples;if(!a?.length||tick<0||tick>(record?.ticks??0))return;
 let l=0,r=a.length-1;while(l<r){const m=Math.ceil((l+r)/2);if(a[m][0]<=tick)l=m;else r=m-1;}
 const p=a[l],q=a[Math.min(l+1,a.length-1)];const t=q[0]===p[0]?0:Math.max(0,Math.min(1,(tick-p[0])/(q[0]-p[0])));
 if(Math.hypot(q[1]-p[1],q[2]-p[2])>12)return [p[1],p[2],p[3],p[4],p[5]];
 const angle=Math.atan2(Math.sin(q[3]-p[3]),Math.cos(q[3]-p[3]));
 return [p[1]+(q[1]-p[1])*t,p[2]+(q[2]-p[2])*t,p[3]+angle*t,p[4]+(q[4]-p[4])*t,p[5]+(q[5]-p[5])*t];
}
