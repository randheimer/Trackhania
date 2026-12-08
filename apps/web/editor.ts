import {storage} from "./storage";
import type {Vec} from "./math";
export type TrackLayout={points:Vec[];banks:number[];surfaces:number[]};
type Node={x:number;y:number;z:number;bank:number;surface:number};
type Draft={version:2;nodes:Node[]};
const storageKey="trackhania:custom-track:v2",legacyKey="trackhania:custom-track:v1";
const initial:Node[]=[[90,0],[65,55],[0,75],[-70,45],[-90,-15],[-45,-70],[35,-65],[75,-40]].map(([x,z])=>({x,y:0,z,bank:0,surface:0}));
const clone=(nodes:Node[])=>nodes.map(p=>({...p}));
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const dist=(a:Node,b:Node)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const deg=Math.PI/180;
const surfaces=["Asphalt","Erde","Eis","Turbo"];
function parse(value:unknown):Node[]{
 const v=value as {version:number;nodes?:Node[];points?:number[][]};
 const nodes=v?.version===1&&Array.isArray(v.points)?v.points.map(p=>({x:p[0],y:0,z:p[1],bank:0,surface:0})):v?.version===2?v.nodes:undefined;
 if(!Array.isArray(nodes)||nodes.length<4||nodes.length>48)throw Error("4–48 Module erforderlich.");
 return nodes.map(p=>{if(!p||![p.x,p.y,p.z,p.bank,p.surface].every(Number.isFinite)||Math.abs(p.x)>150||Math.abs(p.z)>150||p.y<0||p.y>40||Math.abs(p.bank)>80||!Number.isInteger(p.surface)||p.surface<0||p.surface>3)throw Error("Ungültiges Modul.");return {...p};});
}
export function bake(nodes:Node[]):TrackLayout{
 if(nodes.length<4||nodes.length>48)throw Error("4–48 Module erforderlich.");
 const dense:Node[]=[];const n=nodes.length;
 for(let i=0;i<n;i++){
  const a=nodes[(i+n-1)%n],b=nodes[i],c=nodes[(i+1)%n],d=nodes[(i+2)%n];
  if(Math.hypot(b.x-c.x,b.z-c.z)<15)throw Error("Module benötigen horizontal mindestens 15 m Abstand.");
  if(Math.abs(b.y-c.y)>Math.hypot(b.x-c.x,b.z-c.z)*.65)throw Error("Rampe zu steil: Höhe oder Abstand anpassen.");
  for(let k=0;k<32;k++){
   const t=k/32,t2=t*t,t3=t2*t;
   const val=(j:"x"|"z")=>.5*((2*b[j])+(-a[j]+c[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t2+(-a[j]+3*b[j]-3*c[j]+d[j])*t3);
   // Smooth elevation and banking, no negative spline overshoot.
   const s=t2*(3-2*t);
   const bank=b.bank+(c.bank-b.bank)*s;dense.push({x:val("x"),z:val("z"),y:Math.max(b.y+(c.y-b.y)*s,8.9*Math.sin(Math.abs(bank)*deg)),bank,surface:b.surface});
  }
 }
 const sums=[0];for(let i=0;i<dense.length;i++)sums.push(sums[i]+dist(dense[i],dense[(i+1)%dense.length]));
 const len=sums[sums.length-1];if(len<180||len>1500)throw Error("Streckenlänge muss zwischen 180 und 1500 m liegen.");
 let i=0;const points:Vec[]=[],banks:number[]=[],material:number[]=[];
 for(let k=0;k<128;k++){
  const s=k*len/128;while(i+1<dense.length&&sums[i+1]<s)i++;
  const a=dense[i],b=dense[(i+1)%dense.length],t=(s-sums[i])/Math.max(.0001,sums[i+1]-sums[i]);
  const angle=(a.bank+(b.bank-a.bank)*t)*deg,x=a.x+(b.x-a.x)*t,y=Math.max(a.y+(b.y-a.y)*t,8.9*Math.sin(Math.abs(angle))),z=a.z+(b.z-a.z)*t;
  if(Math.abs(x)>165||Math.abs(z)>165||y<0||y>45)throw Error("Strecke außerhalb der Stadiongrenze.");
  points.push([x,y,z]);banks.push(angle);material.push(a.surface);
 }
 for(let a=0;a<128;a++){
  const b=(a+1)%128,p=points[a],q=points[b],d=Math.hypot(q[0]-p[0],q[2]-p[2]);
  if(d<.4||Math.abs(q[1]-p[1])>d*.9)throw Error("Übergang zu steil oder zu kurz.");
  if(Math.abs(banks[a]-banks[b])>Math.max(.07,d*.09))throw Error("Neigungswechsel zu abrupt.");
 }
 for(let a=0;a<128;a++)for(let b=a+1;b<128;b++){
  const gap=Math.min(b-a,128-(b-a));if(gap*len/128<29)continue;
  if(Math.hypot(points[a][0]-points[b][0],points[a][2]-points[b][2])<18&&Math.abs(points[a][1]-points[b][1])<19)throw Error("Streckenmodule überlappen. Abstand oder Überführungshöhe erhöhen.");
 }
 return {points,banks,surfaces:material};
}
export function customId(layout:TrackLayout):string{
 let h=2166136261;layout.points.forEach((p,i)=>{for(const n of [...p,layout.banks[i],layout.surfaces[i]]){h^=Math.round(n*1000);h=Math.imul(h,16777619);}});return "custom-"+(h>>>0).toString(16);
}
export function setupEditor(onDrive:(layout:TrackLayout)=>void,onPreview:(layout:TrackLayout)=>Promise<ImageData>){
 const q=<T extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<T>(s)!;
 const dialog=q<HTMLDialogElement>("#editor"),canvas=q<HTMLCanvasElement>("#layout"),ctx=canvas.getContext("2d")!,preview=q<HTMLCanvasElement>("#editor-preview"),previewCtx=preview.getContext("2d")!;
 const status=q("#editor-status"),file=q<HTMLInputElement>("#import-track"),height=q<HTMLInputElement>("#module-height"),bank=q<HTMLInputElement>("#module-bank"),surface=q<HTMLSelectElement>("#module-surface"),grid=q<HTMLSelectElement>("#module-grid"),preset=q<HTMLSelectElement>("#module-type");
 let nodes=clone(initial),selected=-1,drag=false,history:Node[][]=[],future:Node[][]=[],previewSeq=0;
 try{const raw=storage.getItem(storageKey)??storage.getItem(legacyKey);if(raw)nodes=parse(JSON.parse(raw));}catch{}
 const snapshot=()=>{history.push(clone(nodes));if(history.length>60)history.shift();future=[];};
 const fields=()=>{const p=nodes[selected];height.value=String(p?.y??0);bank.value=String(p?.bank??0);surface.value=String(p?.surface??0);q("#module-selected").textContent=p?"Modul "+(selected+1):"Neues Modul";};
 const xy=(x:number,z:number):[number,number]=>[(x+180)*canvas.width/360,(z+180)*canvas.height/360];
 const pointer=(e:PointerEvent):[number,number]=>{const r=canvas.getBoundingClientRect(),s=Number(grid.value);return [clamp(Math.round(((e.clientX-r.left)/r.width*360-180)/s)*s,-150,150),clamp(Math.round(((e.clientY-r.top)/r.height*360-180)/s)*s,-150,150)];};
 const properties=()=>({y:clamp(Number(height.value)||0,0,40),bank:clamp(Number(bank.value)||0,-80,80),surface:clamp(Number(surface.value)||0,0,3)});
 const invalidate=()=>{previewSeq++;preview.hidden=true;q("#editor-preview-note").textContent="3D-Vorschau aktualisieren";};
 function draw(){
  invalidate();ctx.fillStyle="#132431";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.strokeStyle="#263b4b";ctx.lineWidth=1;
  const step=Math.max(10,Number(grid.value));for(let i=0;i<=360;i+=step){const x=i*canvas.width/360,y=i*canvas.height/360;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}
  let smooth:Vec[],material:number[];
  try{const layout=bake(nodes);smooth=layout.points;material=layout.surfaces;status.textContent="Bereit · "+nodes.length+" Module";q<HTMLButtonElement>("#editor-drive").disabled=false;q<HTMLButtonElement>("#editor-render").disabled=false;}
  catch(e){smooth=nodes.map(p=>[p.x,p.y,p.z]);material=nodes.map(p=>p.surface);status.textContent=(e as Error).message;q<HTMLButtonElement>("#editor-drive").disabled=true;q<HTMLButtonElement>("#editor-render").disabled=true;}
  const colors=["#57646e","#a06a3e","#6eacc7","#e6a845"];
  for(let i=0;i<smooth.length;i++){const a=smooth[i],b=smooth[(i+1)%smooth.length];ctx.beginPath();ctx.moveTo(...xy(a[0],a[2]));ctx.lineTo(...xy(b[0],b[2]));ctx.lineWidth=canvas.width*16/360;ctx.lineCap="round";ctx.strokeStyle=colors[material[i]??0];ctx.stroke();}
  if(smooth.length){ctx.beginPath();smooth.forEach((p,i)=>{const [x,y]=xy(p[0],p[2]);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.closePath();ctx.strokeStyle="#e1e7ee";ctx.lineWidth=1;ctx.stroke();}
  nodes.forEach((p,i)=>{const [x,y]=xy(p.x,p.z);ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fillStyle=i===selected?"#f4c252":i===0?"#56df9b":"#66c8ff";ctx.fill();ctx.fillStyle="#fff";ctx.font="12px system-ui";ctx.fillText(String(i+1)+" · "+p.y+"m",x+10,y-8);});
  q<HTMLButtonElement>("#editor-undo").disabled=!history.length;q<HTMLButtonElement>("#editor-redo").disabled=!future.length;
 }
 canvas.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;const [x,z]=pointer(e),hit=nodes.findIndex(p=>Math.hypot(p.x-x,p.z-z)<9);
  if(hit>=0){selected=hit;snapshot();fields();}
  else if(nodes.length<48){const props=properties();snapshot();const index=selected>=0?selected+1:nodes.length;nodes.splice(index,0,{x,z,...props});selected=index;fields();}
  else return;
  drag=true;canvas.setPointerCapture(e.pointerId);draw();
 });
 canvas.addEventListener("pointermove",e=>{if(drag&&selected>=0){const [x,z]=pointer(e);nodes[selected].x=x;nodes[selected].z=z;draw();}});
 canvas.addEventListener("pointerup",()=>drag=false);canvas.addEventListener("lostpointercapture",()=>drag=false);
 const button=(id:string,fn:()=>void)=>q<HTMLButtonElement>(id).addEventListener("click",fn);
 const apply=()=>{if(selected<0)return;snapshot();Object.assign(nodes[selected],properties());draw();};
 button("#module-apply",apply);
 preset.addEventListener("change",()=>{
  const base=nodes[selected]?.y??(Number(height.value)||0);
  const v=preset.value;
  if(v==="straight"){height.value=String(base);bank.value="0";surface.value="0";}
  if(v==="ramp-up"||v==="ramp-down"){height.value=String(clamp(base+(v==="ramp-up"?5:-5),0,40));bank.value="0";surface.value="0";}
  if(v==="bank-left"||v==="bank-right"||v==="wall-left"||v==="wall-right"){bank.value=String((v.endsWith("left")?1:-1)*(v.startsWith("wall")?80:40));surface.value="0";}
  if(["dirt","ice","boost"].includes(v))surface.value=String(v==="dirt"?1:v==="ice"?2:3);
  if(selected>=0)apply();
 });
 button("#editor-open",()=>{fields();draw();dialog.showModal();});button("#editor-close",()=>dialog.close());
 button("#editor-undo",()=>{const p=history.pop();if(p){future.push(clone(nodes));nodes=p;selected=-1;fields();draw();}});
 button("#editor-redo",()=>{const p=future.pop();if(p){history.push(clone(nodes));nodes=p;selected=-1;fields();draw();}});
 button("#editor-remove",()=>{if(selected>=0){snapshot();nodes.splice(selected,1);selected=-1;fields();draw();}});
 button("#editor-clear",()=>{snapshot();nodes=[];selected=-1;fields();draw();});
 button("#editor-default",()=>{snapshot();nodes=clone(initial);selected=-1;fields();draw();});
 button("#editor-save",()=>{try{bake(nodes);storage.setItem(storageKey,JSON.stringify({version:2,nodes} satisfies Draft));status.textContent="Strecke gespeichert.";}catch(e){status.textContent=(e as Error).message;}});
 button("#editor-drive",()=>{try{const layout=bake(nodes);onDrive(layout);storage.setItem(storageKey,JSON.stringify({version:2,nodes} satisfies Draft));dialog.close();}catch(e){status.textContent=(e as Error).message;}});
 button("#editor-render",()=>{try{const layout=bake(nodes),seq=++previewSeq;q("#editor-preview-note").textContent="3D-Vorschau wird gerendert…";void onPreview(layout).then(image=>{if(seq!==previewSeq||!dialog.open)return;preview.width=image.width;preview.height=image.height;previewCtx.putImageData(image,0,0);preview.hidden=false;q("#editor-preview-note").textContent="3D-Ansicht aus der Spielgeometrie";}).catch(()=>{if(seq===previewSeq)q("#editor-preview-note").textContent="3D-Vorschau nicht verfügbar.";});}catch(e){status.textContent=(e as Error).message;}});
 button("#editor-export",()=>{try{bake(nodes);const url=URL.createObjectURL(new Blob([JSON.stringify({version:2,nodes} satisfies Draft,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="trackhania-track.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){status.textContent=(e as Error).message;}});
 file.addEventListener("change",async()=>{try{const item=file.files?.[0];if(!item)return;if(item.size>32000)throw Error("Datei zu groß.");const p=parse(JSON.parse(await item.text()));bake(p);snapshot();nodes=p;selected=-1;fields();draw();}catch(e){status.textContent=(e as Error).message;}finally{file.value="";}});
 grid.addEventListener("change",draw);dialog.addEventListener("close",()=>previewSeq++);
 return dialog;
}
