import {storage} from "./storage";
import type {Vec} from "./math";
type P=[number,number];
type Layout={version:1;points:P[]};
const storageKey="trackhania:custom-track:v1";
const initial:P[]=[[90,0],[65,55],[0,75],[-70,45],[-90,-15],[-45,-70],[35,-65],[75,-40]];
const dist=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function parse(value:unknown):P[]{
 const v=value as Layout;
 if(!v||v.version!==1||!Array.isArray(v.points)||v.points.length<4||v.points.length>24)throw Error("4–24 Wegpunkte erforderlich.");
 return v.points.map(p=>{
  if(!Array.isArray(p)||p.length!==2||!p.every(n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=150))throw Error("Ungültiger Wegpunkt.");
  return [p[0],p[1]];
 });
}
export function bake(points:P[]):Vec[]{
 if(points.length<4||points.length>24)throw Error("4–24 Wegpunkte erforderlich.");
 const dense:P[]=[];
 const n=points.length;
 for(let i=0;i<n;i++){
  const a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n],d=points[(i+2)%n];
  if(dist(b,c)<15)throw Error("Wegpunkte benötigen mindestens 15 m Abstand.");
  for(let k=0;k<32;k++){
   const t=k/32,t2=t*t,t3=t2*t;
   const val=(j:number)=>.5*((2*b[j])+(-a[j]+c[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t2+(-a[j]+3*b[j]-3*c[j]+d[j])*t3);
   dense.push([val(0),val(1)]);
  }
 }
 const sums=[0];for(let i=0;i<dense.length;i++)sums.push(sums[i]+dist(dense[i],dense[(i+1)%dense.length]));
 const len=sums[sums.length-1];if(len<180||len>1500)throw Error("Streckenlänge muss zwischen 180 und 1500 m liegen.");
 let i=0;const out:Vec[]=[];
 for(let k=0;k<128;k++){
  const s=k*len/128;while(i+1<dense.length&&sums[i+1]<s)i++;
  const a=dense[i],b=dense[(i+1)%dense.length],t=(s-sums[i])/Math.max(.0001,sums[i+1]-sums[i]);
  const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
  if(Math.abs(x)>165||Math.abs(z)>165)throw Error("Strecke außerhalb der Stadiongrenze.");
  out.push([x,0,z]);
 }
 for(let a=0;a<128;a++)for(let b=a+1;b<128;b++){
  const gap=Math.min(b-a,128-(b-a));if(gap<=Math.ceil(28/(len/128)))continue;
  if(Math.hypot(out[a][0]-out[b][0],out[a][2]-out[b][2])<17)throw Error("Streckenabschnitte überlappen. Kurven weiter auseinanderziehen.");
 }
 return out;
}
export function customId(points:Vec[]):string{
 let h=2166136261;for(const p of points)for(const n of [p[0],p[2]]){h^=Math.round(n*1000);h=Math.imul(h,16777619);}return "custom-"+(h>>>0).toString(16);
}
export function setupEditor(onDrive:(points:Vec[])=>void){
 const dialog=document.querySelector<HTMLDialogElement>("#editor")!, canvas=document.querySelector<HTMLCanvasElement>("#layout")!,ctx=canvas.getContext("2d")!;
 const status=document.querySelector<HTMLElement>("#editor-status")!,file=document.querySelector<HTMLInputElement>("#import-track")!;
 let points=initial.map(p=>[...p] as P),selected=-1,drag=false,history:P[][]=[];
 try{const raw=storage.getItem(storageKey);if(raw)points=parse(JSON.parse(raw));}catch{}
 const snapshot=()=>{history.push(points.map(p=>[...p] as P));if(history.length>40)history.shift();};
 const xy=(p:P):P=>[(p[0]+180)*canvas.width/360,(p[1]+180)*canvas.height/360];
 const pointer=(e:PointerEvent):P=>{const r=canvas.getBoundingClientRect();return [Math.max(-150,Math.min(150,Math.round((e.clientX-r.left)/r.width*360-180))),Math.max(-150,Math.min(150,Math.round((e.clientY-r.top)/r.height*360-180)))];};
 function draw(){
  ctx.fillStyle="#132431";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle="#263b4b";ctx.lineWidth=1;
  for(let i=0;i<=360;i+=20){let x=i*canvas.width/360,y=i*canvas.height/360;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}
  let smooth:P[];try{smooth=bake(points).map(p=>[p[0],p[2]]);status.textContent="Strecke bereit · "+points.length+" Wegpunkte";}catch(e){smooth=points;status.textContent=(e as Error).message;}
  if(smooth.length){ctx.beginPath();smooth.forEach((p,i)=>{const [x,y]=xy(p);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.closePath();ctx.strokeStyle="#42505c";ctx.lineWidth=canvas.width*16/360;ctx.lineJoin="round";ctx.stroke();ctx.strokeStyle="#e1e7ee";ctx.lineWidth=1;ctx.stroke();}
  points.forEach((p,i)=>{const [x,y]=xy(p);ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fillStyle=i===selected?"#f4c252":i===0?"#56df9b":"#66c8ff";ctx.fill();ctx.fillStyle="#fff";ctx.font="12px system-ui";ctx.fillText(String(i+1),x+10,y-8);});
 }
 canvas.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;const p=pointer(e);const hit=points.findIndex(q=>dist(q,p)<8);
  if(hit>=0){snapshot();selected=hit;drag=true;canvas.setPointerCapture(e.pointerId);}
  else if(points.length<24){snapshot();points.push(p);selected=points.length-1;drag=true;canvas.setPointerCapture(e.pointerId);}
  draw();
 });
 canvas.addEventListener("pointermove",e=>{if(drag&&selected>=0){points[selected]=pointer(e);draw();}});
 canvas.addEventListener("pointerup",()=>drag=false);canvas.addEventListener("lostpointercapture",()=>drag=false);
 const button=(id:string,fn:()=>void)=>document.querySelector<HTMLButtonElement>(id)!.addEventListener("click",fn);
 button("#editor-open",()=>{draw();dialog.showModal();});
 button("#editor-close",()=>dialog.close());
 button("#editor-undo",()=>{const p=history.pop();if(p){points=p;selected=-1;draw();}});
 button("#editor-remove",()=>{if(selected>=0){snapshot();points.splice(selected,1);selected=-1;draw();}});
 button("#editor-clear",()=>{snapshot();points=[];selected=-1;draw();});
 button("#editor-drive",()=>{try{const p=bake(points);onDrive(p);try{storage.setItem(storageKey,JSON.stringify({version:1,points}));}catch{}dialog.close();}catch(e){status.textContent=(e as Error).message;}});
 button("#editor-export",()=>{try{bake(points);const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,points})],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="trackhania-track.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){status.textContent=(e as Error).message;}});
 file.addEventListener("change",async()=>{try{const item=file.files?.[0];if(!item)return;if(item.size>16000)throw Error("Datei zu groß.");const p=parse(JSON.parse(await item.text()));bake(p);snapshot();points=p;selected=-1;draw();}catch(e){status.textContent=(e as Error).message;}finally{file.value="";}});
 return dialog;
}
