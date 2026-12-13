import {roadFrames,type Vec,type RoadFrame} from "./math";
type Color=Vec;
export type WheelRange={start:number;end:number;x:number;y:number;z:number;radius:number;front:boolean};
export class Mesh{
 data:number[]=[];wheels:WheelRange[]=[];paintSlots?:Uint8Array;uvs?:Float32Array;
 smoothNormals?:Float32Array;
 roadNormals?:number[];
 tri(a:Vec,b:Vec,c:Vec,col:Color){this.data.push(...a,...col,...b,...col,...c,...col);}
 quad(a:Vec,b:Vec,c:Vec,d:Vec,col:Color){this.tri(a,b,c,col);this.tri(a,c,d,col);}
 box(x:number,y:number,z:number,w:number,h:number,l:number,col:Color,angle=0){
  const co=Math.cos(angle),si=Math.sin(angle);
  const p=(a:number,b:number,c:number):Vec=>[x+a*co+c*si,y+b,z-a*si+c*co];
  const a=p(-w/2,0,-l/2),b=p(w/2,0,-l/2),c=p(w/2,0,l/2),d=p(-w/2,0,l/2);
  const e=p(-w/2,h,-l/2),f=p(w/2,h,-l/2),g=p(w/2,h,l/2),i=p(-w/2,h,l/2);
  const shade=(k:number):Color=>[col[0]*k,col[1]*k,col[2]*k];
  this.quad(e,f,g,i,col);this.quad(a,b,f,e,shade(.66));this.quad(b,c,g,f,shade(.83));
  this.quad(c,d,i,g,shade(.75));this.quad(d,a,e,i,shade(.83));this.quad(d,c,b,a,shade(.5));
 }
}
const letters:Record<string,string[]>={"1":["010","110","010","010","010","010","111"],"2":["01110","10001","00001","00010","00100","01000","11111"],"3":["11110","00001","00001","01110","00001","00001","11110"],"A":["01110","10001","10001","11111","10001","10001","10001"],"C":["01111","10000","10000","10000","10000","10000","01111"],"E":["11111","10000","10000","11110","10000","10000","11111"],"F":["11111","10000","10000","11110","10000","10000","10000"],"H":["10001","10001","10001","11111","10001","10001","10001"],"I":["111","010","010","010","010","010","111"],"K":["10001","10010","10100","11000","10100","10010","10001"],"N":["10001","11001","10101","10011","10001","10001","10001"],"O":["01110","10001","10001","10001","10001","10001","01110"],"P":["11110","10001","10001","11110","10000","10000","10000"],"R":["11110","10001","10001","11110","10100","10010","10001"],"S":["01111","10000","10000","01110","00001","00001","11110"],"T":["11111","00100","00100","00100","00100","00100","00100"]," ":["000","000","000","000","000","000","000"]};
function gateText(m:Mesh,p:Vec,angle:number,label:string,h:number){
 const rows=label.split("").map(c=>letters[c]??letters[" "]);const width=rows.reduce((n,r)=>n+r[0].length+1,0)-1;
 const scale=Math.min(.14,13/(width+2));const co=Math.cos(angle),si=Math.sin(angle);
 const point=(u:number,v:number,d:number):Vec=>[p[0]+u*si+d*co,p[1]+h+v,p[2]+u*co-d*si];
 for(const side of [-1,1]){
  const face=side*.19;const w=(width+4)*scale/2;
  m.quad(point(-w,-.18,face),point(w,-.18,face),point(w,7*scale+.18,face),point(-w,7*scale+.18,face),[.055,.075,.09]);
  let cursor=-width*scale/2;
  for(const glyph of rows){for(let y=0;y<7;y++)for(let x=0;x<glyph[y].length;x++){if(glyph[y][x]!=="1")continue;
   const u=cursor+x*scale,v=(6-y)*scale,offset=side*.195;
   const pos=(a:number,b:number)=>point(side*a,b,offset);
   m.quad(pos(u,v),pos(u+scale*.92,v),pos(u+scale*.92,v+scale*.92),pos(u,v+scale*.92),[.92,.94,.96]);
  }cursor+=(glyph[0].length+1)*scale;}
 }
}
export function makeTrack(points:Vec[],surfaces:number[],gaps:boolean[]=[],closed=false,rails:boolean[]=[],theme=0,frames:RoadFrame[]=roadFrames(points,[],closed)):Mesh{
 const m=new Mesh();const palette:Color[]=[[.20,.43,.20],[.36,.40,.22],[.30,.42,.48],[.38,.29,.21],[.24,.32,.28]];const themeId=theme%palette.length;m.quad([-310,-.15,-310],[310,-.15,-310],[310,-.15,310],[-310,-.15,310],palette[themeId]);
 const n=points.length,gateList=theme===49?[0,34,64,112]:[0,48,64,112];
 const edge=(i:number,offset:number,y:number):Vec=>{
  const p=points[i],f=frames[i];return p.map((v,k)=>v+f.right[k]*offset+f.up[k]*y) as Vec;
 };

 m.roadNormals=[];
 // The shared physics frames give each corner the same normal on either side of a seam.
 const ribbon=(i:number,j:number,x0:number,x1:number,y:number,color:Color)=>{
  const o=m.data.length/2, a=edge(i,x0,y),b=edge(i,x1,y),c=edge(j,x1,y),d=edge(j,x0,y);
  m.quad(a,b,c,d,color);
  const u=frames[i].up,v=frames[j].up;
  for(const [k,normal] of [u,u,v,u,v,v].entries())for(let h=0;h<3;h++)m.roadNormals![o+k*3+h]=normal[h];
 };
 for(let i=0;i<(closed?n:n-1);i++){
  const j=(i+1)%n;
  if(gaps[i])continue;
  const surface=surfaces[i]??0;
  const road:Color=surface===1?[.57,.33,.15]:surface===2?[.48,.76,.88]:surface===3?[.12,.33,.40]:[.25,.28,.32];
  ribbon(i,j,-8,8,0,road);
  if(surface===3){
   ribbon(i,j,-6,6,.018,[.95,.58,.08]);
   m.tri(edge(i,-3,.03),edge(i,3,.03),edge(j,0,.03),[.97,.98,.85]);
  }
  if(points[i][1]>.2||points[j][1]>.2){
   for(const s of [-1,1])m.quad(edge(i,s*8,0),edge(j,s*8,0),edge(j,s*8,-.4),edge(i,s*8,-.4),[.30,.33,.36]);
   if(i%5===0&&points[i][1]>1.2&&frames[i].up[1]>.96&&theme!==49){for(const s of [-1,1]){const e=edge(i,s*6,-.4);m.box(e[0],0,e[2],.8,e[1],.8,[.45,.48,.50]);}}
  }
  const curb:Color=i%2?[.85,.88,.90]:[.8,.10,.12];
  for(const s of [-1,1]){
    ribbon(i,j,s*7.4,s*8,.025,curb);
    m.quad(edge(i,s*8.1,.005),edge(i,s*8.25,.005),edge(j,s*8.25,.005),edge(j,s*8.1,.005),[.88,.9,.92]);
  }
  if(rails[i]){
   for(const s of [-1,1]){
    const inner=s*8.65,outer=s*9.0,c:Color=[.49,.53,.57],dark:Color=[.28,.31,.34];
    const a=edge(i,inner,-.20),b=edge(j,inner,-.20),d=edge(i,inner,1.45),e=edge(i,outer,-.20),f=edge(j,outer,-.20),g=edge(j,outer,1.45),h=edge(i,outer,1.45),top=edge(j,inner,1.45);
    m.quad(a,b,top,d,c);m.quad(e,h,g,f,dark);m.quad(d,top,g,h,[.67,.70,.72]);m.quad(a,e,f,b,dark);
    if((!closed&&i===0)||!rails[(i+n-1)%n]||gaps[(i+n-1)%n])m.quad(a,d,h,e,dark);
    if((!closed&&j===n-1)||!rails[j]||gaps[j])m.quad(b,f,g,top,dark);
   }
  }
  if(surface===0){
   if(i%3===0)ribbon(i,j,-.09,.09,.016,[.75,.78,.80]);
   for(const s of [-1,1])ribbon(i,j,s*2.7,s*3.1,.009,[.22,.24,.26]);
  }
  for(const s of [-1,1]){
   m.quad(edge(i,s*8,-.012),edge(i,s*10,-.012),edge(j,s*10,-.012),edge(j,s*8,-.012),[.40,.43,.42]);
   m.quad(edge(i,s*10,-.025),edge(i,s*13,-.025),edge(j,s*13,-.025),edge(j,s*10,-.025),[.31,.40,.25]);
  }
  if((closed?i%32===0:gateList.includes(i))&&!gaps[i]){
   const a=edge(i,-8.5,0),b=edge(i,8.5,0),p=points[i],angle=Math.atan2(b[0]-a[0],b[2]-a[2]);
   const col:Color=i===0?[.1,.8,.42]:[.05,.5,1];
   for(const side of [-1,1])m.quad(edge(i,side*8.5-.14,0),edge(i,side*8.5+.14,0),edge(i,side*8.5+.14,7),edge(i,side*8.5-.14,7),col);
   m.quad(edge(i,-8.65,6.70),edge(i,8.65,6.70),edge(i,8.65,7),edge(i,-8.65,7),col);
   if(frames[i].up[1]>.96)gateText(m,p,angle,i===0?"START":"CHECKPOINT "+(closed?i/32:gateList.indexOf(i)),5.65);
   for(let k=0;k<16;k++){
    const u=-8+k,cc:Color=k%2?[.92,.94,.96]:[.05,.07,.08];
    m.quad(edge(i,u,.04),edge(i,u+1,.04),edge(j,u+1,.04),edge(j,u,.04),cc);
   }
  }
 }
 if(!closed){
  const i=n-1,a=edge(i,-8.5,0),b=edge(i,8.5,0),p=points[i],angle=Math.atan2(b[0]-a[0],b[2]-a[2]);
  const red:Color=[.8,.12,.09];for(const s of [-1,1])m.quad(edge(i,s*8.5-.32,0),edge(i,s*8.5+.32,0),edge(i,s*8.5+.32,5.5),edge(i,s*8.5-.32,5.5),red);m.quad(edge(i,-8.65,4.9),edge(i,8.65,4.9),edge(i,8.65,5.5),edge(i,-8.65,5.5),red);if(frames[i].up[1]>.96)gateText(m,p,angle,"FINISH",4.1);
  const prev=points[i-1],dx=p[0]-prev[0],dy=p[1]-prev[1],dz=p[2]-prev[2],l=Math.hypot(dx,dy,dz),extension:Vec=[dx/l*12,dy/l*12,dz/l*12];
  const end=(v:Vec):Vec=>[v[0]+extension[0],v[1],v[2]+extension[2]];
  m.quad(edge(i,-8,0),edge(i,8,0),end(edge(i,8,0)),end(edge(i,-8,0)),[.25,.28,.32]);
  for(let k=0;k<16;k++){const a=edge(i,-8+k,.025),b=edge(i,-7+k,.025),c:Color=k%2?[.94,.94,.94]:[.06,.07,.08];m.quad(a,b,[b[0]+dx/l,b[1],b[2]+dz/l],[a[0]+dx/l,a[1],a[2]+dz/l],c);}
 }
 // Distinct stadium layouts. Scenery stays outside the playable course and recovery area.
 const stadium=Math.floor(theme/5)%5;
 const accent:Color=[[.80,.14,.12],[.14,.48,.30],[.10,.40,.73],[.90,.55,.12],[.45,.31,.65]][themeId] as Color;
 
 const rng=(i:number)=>{const a=Math.sin((i+1)*127.1+(theme+1)*311.7)*43758.5453;return a-Math.floor(a);};
 for(let i=0;i<24;i++){
  const a=i/24*Math.PI*2,r=267+rng(i)*15,x=Math.cos(a)*r,z=Math.sin(a)*r,rot=Math.PI/2-a;
  if(stadium===0){m.box(x,0,z,18,8+rng(i+30)*14,12,[.24,.29,.34],rot);m.box(x,4,z,17,.4,12,accent,rot);}
  else if(stadium===1){const h=7+rng(i+30)*10;m.box(x,0,z,1.3,h,1.3,[.25,.17,.10]);for(let k=0;k<4;k++)m.box(x,h*.35+k*h*.14,z,8-k*1.5,h*.18,8-k*1.5,[.12,.28+k*.035,.14],rot);}
  else if(stadium===2){m.box(x,-.1,z,24,7+rng(i+30)*19,16,[.51,.64,.70],rot);m.box(x,6,z,24,.5,16,[.80,.88,.90],rot);}
  else if(stadium===3){for(let k=0;k<3;k++)m.box(x+k*2,0,z,19-k*4,4+k*3,14-k*3,[.48+k*.05,.29+k*.03,.17],rot);}
  else {m.box(x,0,z,10,12+rng(i+30)*14,10,[.12,.17,.24],rot);m.box(x,5,z,10.2,.3,10.2,accent,rot);}
 }
 // Outer grandstands, separated from drivable area; no misleading trackside collision geometry.
 for(let i=0;i<32;i++){
  const a=i/32*Math.PI*2,x=Math.cos(a)*238,z=Math.sin(a)*238,rot=Math.PI/2-a;
  if(stadium===1&&i%4===2||stadium===3&&i%3===1)continue;
  m.box(x,-.1,z,35,3,13,[.34,.37,.40],rot);
  for(let k=0;k<5;k++){
   const r=238+k*1.25;
   m.box(Math.cos(a)*r,3+k*.8,Math.sin(a)*r,34,.8,13-k*1.7,k%2?accent:[.40,.43,.47],rot);
  }
  m.box(x,8.5,z,35,.4,9,[.48,.52,.56],rot);
  if((i+themeId)%4===0||stadium===4){m.box(x,9,z,35,.32,16,[.30,.34,.38],rot);for(const off of [-13,13])m.box(x+off*Math.cos(rot),3,z-off*Math.sin(rot),.38,6,.38,[.64,.67,.70],rot);}
  if(i%4===0){
   m.box(Math.cos(a)*229,0,Math.sin(a)*229,.7,18,.7,[.55,.59,.63]);
   m.box(Math.cos(a)*229,17,Math.sin(a)*229,5,1.3,1,[.83,.87,.89],rot);
  }
 }
 return m;
}

// Original formula-style body: lofted sections, rounded slicks, halo, aero and suspension.
const paint:Color=[.12,.19,.29], stripe:Color=[.78,.09,.075], carbon:Color=[.055,.065,.078], alloy:Color=[.35,.38,.42], rubber:Color=[.047,.048,.052];
function loft(m:Mesh,sections:number[][],color:Color,n=12){
 const rings=sections.map(([z,w,y,h])=>Array.from({length:n},(_,i):Vec=>{const a=i/n*Math.PI*2;return [Math.cos(a)*w,y+Math.sin(a)*h,z];}));
 for(let j=0;j<rings.length-1;j++)for(let i=0;i<n;i++){const k=(i+1)%n;m.quad(rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i],color);}
 for(let i=1;i<n-1;i++){m.tri(rings[0][0],rings[0][i+1],rings[0][i],color);const a=rings[rings.length-1];m.tri(a[0],a[i],a[i+1],color);}
}
function tube(m:Mesh,a:Vec,b:Vec,r:number,c:Color,n=10){
 const d=b.map((v,i)=>v-a[i]) as Vec, l=Math.hypot(...d)||1;const v=d.map(t=>t/l) as Vec;
 const ref:Vec=Math.abs(v[1])>.9?[1,0,0]:[0,1,0];
 let u:Vec=[v[1]*ref[2]-v[2]*ref[1],v[2]*ref[0]-v[0]*ref[2],v[0]*ref[1]-v[1]*ref[0]];
 const ul=Math.hypot(...u)||1;u=u.map(t=>t/ul) as Vec;
 const w:Vec=[v[1]*u[2]-v[2]*u[1],v[2]*u[0]-v[0]*u[2],v[0]*u[1]-v[1]*u[0]];
 const p=(o:Vec,i:number):Vec=>o.map((t,k)=>t+r*(u[k]*Math.cos(i/n*Math.PI*2)+w[k]*Math.sin(i/n*Math.PI*2))) as Vec;
 for(let i=0;i<n;i++){m.quad(p(a,i),p(a,i+1),p(b,i+1),p(b,i),c);m.tri(a,p(a,i+1),p(a,i),c);m.tri(b,p(b,i),p(b,i+1),c);}
}
function tire(m:Mesh,x:number,z:number,r:number,width:number){
 const profile=[[-.5,.80],[-.48,.94],[-.36,1],[.36,1],[.48,.94],[.5,.80]];
 const p=(j:number,i:number):Vec=>[x+profile[j][0]*width,r+.035+Math.cos(i/28*Math.PI*2)*r*profile[j][1],z+Math.sin(i/28*Math.PI*2)*r*profile[j][1]];
 for(let j=0;j<profile.length-1;j++)for(let i=0;i<28;i++)m.quad(p(j,i),p(j,i+1),p(j+1,i+1),p(j+1,i),rubber);
 for(const side of [-1,1]){
  const face=x+side*width*.51,center:Vec=[face,r+.035,z];
  tube(m,[face-side*.035,center[1],z],[face+side*.012,center[1],z],r*.72,carbon,24);
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;tube(m,center,[face,center[1]+Math.cos(a)*r*.60,z+Math.sin(a)*r*.60],.022,alloy,6);}
  tube(m,[face,center[1],z],[face+side*.03,center[1],z],r*.17,alloy,12);
 }
}
export function makeCar(x:number,z:number,yaw:number,ghost=false):Mesh{
 const m=new Mesh();
 loft(m,[[-2.25,.25,.32,.13],[-1.60,.62,.40,.29],[-.75,.65,.44,.32],[.15,.42,.48,.31],[.82,.31,.40,.23],[1.55,.23,.34,.15],[2.25,.14,.27,.09]],paint);
 loft(m,[[-1.4,.15,.68,.10],[-.9,.26,.87,.22],[-.5,.30,.96,.29],[-.15,.22,.79,.18]],paint);
 m.box(0,.12,-.38,1.55,.10,2.4,carbon);
 for(const s of [-1,1]){
  const side=new Mesh();loft(side,[[-1.55,.16,.29,.12],[-.95,.32,.41,.25],[-.15,.37,.40,.24],[.30,.26,.34,.15]],paint);
  for(let i=0;i<side.data.length;i+=6)side.data[i]+=s*.64;m.data.push(...side.data);
  m.box(s*.68,.48,.17,.48,.07,.45,stripe);
  m.box(s*.64,.21,.30,.38,.20,.035,carbon);
  for(const [z,r,w] of [[1.28,.35,.29],[-1.34,.38,.39]]){
   const start=m.data.length;tire(m,s*.99,z,r,w);
   m.wheels.push({start,end:m.data.length,x:s*.99,y:r+.035,z,radius:r,front:z>0});
  }
  for(const zc of [1.28,-1.34])for(const offset of [-.30,.26]){
   tube(m,[s*.25,.43,zc+offset],[s*.86,.40,zc],.023,carbon,8);
   tube(m,[s*.30,.22,zc+offset],[s*.86,.31,zc],.024,carbon,8);
  }
  m.box(s*.98,.12,2.04,.075,.36,.48,carbon);
  m.box(s*.73,.67,-1.95,.065,.42,.64,carbon);
  m.box(s*.37,.55,-1.88,.065,.25,.18,carbon);
 }
 // Nose stripe and sculpted front/rear wings.
 loft(m,[[.68,.17,.64,.018],[1.5,.12,.49,.018],[2.21,.075,.35,.015]],stripe);
 m.box(0,.16,2.04,2.02,.08,.47,carbon);
 m.box(0,.25,1.92,1.84,.065,.25,stripe);
 m.box(0,.87,-1.95,1.53,.08,.52,paint);
 m.box(0,1.04,-2.05,1.53,.055,.29,stripe);
 m.box(0,.36,-2.24,.19,.15,.045,[.85,.045,.025]);
 // Cockpit, driver helmet, tubular halo.
 loft(m,[[-.55,.30,.71,.12],[-.2,.36,.76,.14],[.25,.29,.65,.09]],carbon);
 loft(m,[[-.42,.09,.89,.12],[-.31,.21,.96,.22],[-.06,.22,.96,.21],[.13,.14,.92,.16]], [ .84,.85,.82 ],16);
 loft(m,[[.04,.19,.98,.08],[.14,.13,.98,.06]],carbon,16);
 const halo:Vec[]=[[-.38,.75,-.53],[-.39,1.11,-.29],[-.32,1.20,.04],[0,1.18,.34],[.32,1.20,.04],[.39,1.11,-.29],[.38,.75,-.53]];
 for(let i=0;i<halo.length-1;i++)tube(m,halo[i],halo[i+1],.035,carbon);
 tube(m,[0,.64,.64],[0,1.18,.34],.035,carbon);
 const co=Math.cos(yaw),si=Math.sin(yaw);
 for(let i=0;i<m.data.length;i+=6){const a=m.data[i],b=m.data[i+2];m.data[i]=x+a*co+b*si;m.data[i+2]=z-a*si+b*co;if(ghost){m.data[i+3]=.27;m.data[i+4]=.64;m.data[i+5]=.72;}}
 return m;
}
