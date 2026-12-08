import type {Vec} from "./math";
type Color=Vec;
export class Mesh{
 data:number[]=[];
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
export function makeTrack(points:Vec[],surfaces:number[]):Mesh{
 const m=new Mesh();m.quad([-210,-.15,-210],[210,-.15,-210],[210,-.15,210],[-210,-.15,210],[.20,.43,.20]);
 const n=points.length;
 const edge=(i:number,offset:number,y:number):Vec=>{
  const p=points[(i+n)%n],a=points[(i+n-1)%n],b=points[(i+1)%n];
  const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
  return [p[0]+dz/len*offset,y,p[2]-dx/len*offset];
 };
 for(let i=0;i<n;i++){
  const j=(i+1)%n;
  const surface=surfaces[i]??0;
  const road:Color=surface===1?[.57,.33,.15]:surface===2?[.48,.76,.88]:surface===3?[.12,.33,.40]:[.25,.28,.32];
  m.quad(edge(i,-8,0),edge(i,8,0),edge(j,8,0),edge(j,-8,0),road);
  if(surface===3){
   m.quad(edge(i,-6,.018),edge(i,6,.018),edge(j,6,.018),edge(j,-6,.018),[.95,.58,.08]);
   m.tri(edge(i,-3,.03),edge(i,3,.03),edge(j,0,.03),[.97,.98,.85]);
  }
  const curb:Color=i%2?[.85,.88,.90]:[.8,.10,.12];
  for(const s of [-1,1]){
    m.quad(edge(i,s*7.4,.025),edge(i,s*8,.025),edge(j,s*8,.025),edge(j,s*7.4,.025),curb);
    m.quad(edge(i,s*8.1,.005),edge(i,s*8.25,.005),edge(j,s*8.25,.005),edge(j,s*8.1,.005),[.88,.9,.92]);
  }
  if(i%4===0)m.quad(edge(i,-.08,.015),edge(i,.08,.015),edge(j,.08,.015),edge(j,-.08,.015),[.62,.65,.66]);
  if(i%32===0){
   const a=edge(i,-8.5,0),b=edge(i,8.5,0),p=points[i],angle=Math.atan2(b[0]-a[0],b[2]-a[2]);
   const col:Color=i===0?[.1,.8,.42]:[.05,.5,1];
   m.box(a[0],0,a[2],.55,5,.55,col);m.box(b[0],0,b[2],.55,5,.55,col);
   m.box(p[0],4.6,p[2],.55,.7,17.4,col,angle);
   for(let k=0;k<16;k++){
    const u=-8+k,cc:Color=k%2?[.92,.94,.96]:[.05,.07,.08];
    m.quad(edge(i,u,.04),edge(i,u+1,.04),edge(j,u+1,.04),edge(j,u,.04),cc);
   }
  }
 }
 for(let i=0;i<24;i++){
  const a=i/24*Math.PI*2;
  m.box(Math.cos(a)*185,0,Math.sin(a)*160,3,7,3,[.55,.62,.7]);
  m.box(Math.cos(a)*110,7,Math.sin(a)*95,4,.4,4,[.85,.92,.95]);
 }
 return m;
}
export function makeCar(x:number,z:number,yaw:number,ghost=false):Mesh{
 const m=new Mesh(),co=Math.cos(yaw),si=Math.sin(yaw);
 const part=(a:number,y:number,b:number,w:number,h:number,l:number,c:Color)=>{
   m.box(x+a*co+b*si,y,z-a*si+b*co,w,h,l,ghost?[.34,.83,.94]:c,yaw);
 };
 part(0,.15,0,1.25,.48,2.7,[.12,.52,.94]);
 part(0,.42,-.22,.7,.45,.95,[.07,.15,.25]);
 part(0,.14,1.25,.6,.25,1.2,[.87,.93,1]);
 part(0,.25,1.68,1.95,.14,.42,[.12,.52,.94]);
 part(0,.82,-1.48,1.95,.12,.43,[.1,.34,.7]);
 for(const a of [-.9,.9])for(const b of [-1.12,1.1]){
   part(a,.05,b,.46,.66,.68,[.035,.04,.05]);
   part(a,.2,b,.49,.3,.3,[.38,.42,.46]);
 }
 part(0,.32,-1.39,.6,.12,.1,[1,.12,.12]);return m;
}
