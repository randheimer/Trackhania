export type Vec=[number,number,number];
export const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:Vec):Vec=>{const n=Math.hypot(...a)||1;return [a[0]/n,a[1]/n,a[2]/n]};
export function camera(eye:Vec,target:Vec,aspect:number,fov:number,up:Vec=[0,1,0]):Float32Array{
 const z=norm(sub(eye,target)),x=norm(cross(up,z)),y=cross(z,x);
 const v=[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
 const n=.1,f=500,s=1/Math.tan(fov/2);
 const p=[s/aspect,0,0,0,0,s,0,0,0,0,f/(n-f),-1,0,0,n*f/(n-f),0];
 const out=new Float32Array(16);
 for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=p[k*4+r]*v[c*4+k];
 return out;
}

export function sunCamera(center:Vec,extent:number):Float32Array{
 const z=norm([-.45,.82,.34]),x=norm(cross([0,1,0],z)),y=cross(z,x);
 const eye:Vec=[center[0]+z[0]*110,center[1]+z[1]*110,center[2]+z[2]*110];
 const near=1,far=240,inv=1/(near-far);
 return new Float32Array([x[0]/extent,y[0]/extent,z[0]*inv,0,x[1]/extent,y[1]/extent,z[1]*inv,0,x[2]/extent,y[2]/extent,z[2]*inv,0,-dot(x,eye)/extent,-dot(y,eye)/extent,(-dot(z,eye)+near)*inv,1]);
}

export type Quat=[number,number,number,number];
export type RoadFrame={right:Vec;up:Vec};
export function normalizeQuat(q:Quat):Quat{const n=Math.hypot(...q);return n>.00001?q.map(v=>v/n) as Quat:[0,0,0,1];}
export function anglesQuat(yaw:number,pitch:number):Quat{
 const y=yaw*.5,p=-pitch*.5;return [Math.cos(y)*Math.sin(p),Math.sin(y)*Math.cos(p),-Math.sin(y)*Math.sin(p),Math.cos(y)*Math.cos(p)];
}
export function mixQuat(a:Quat,b:Quat,t:number):Quat{const s=a.reduce((n,v,i)=>n+v*b[i],0)<0?-1:1;return normalizeQuat(a.map((v,i)=>v+(s*b[i]-v)*t) as Quat);}
export function rotateQuat(q:Quat,p:Vec):Vec{const xyz:Vec=[q[0],q[1],q[2]],c=cross(xyz,p),d=cross(xyz,[c[0]+q[3]*p[0],c[1]+q[3]*p[1],c[2]+q[3]*p[2]]);return [p[0]+2*d[0],p[1]+2*d[1],p[2]+2*d[2]];}
export function roadFrames(points:Vec[],banks:number[]=[],closed=false):RoadFrame[]{const n=points.length;return points.map((_,i)=>{const a=points[closed?(i+n-1)%n:Math.max(0,i-1)],b=points[closed?(i+1)%n:Math.min(n-1,i+1)],f=norm(sub(b,a)),r=norm(cross([0,1,0],f)),u=cross(f,r),bank=banks[i]??0;const right=r.map((v,k)=>v*Math.cos(bank)+u[k]*Math.sin(bank)) as Vec;return {right,up:norm(cross(f,right))};});}
