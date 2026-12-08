export type Vec=[number,number,number];
export const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:Vec):Vec=>{const n=Math.hypot(...a)||1;return [a[0]/n,a[1]/n,a[2]/n]};
export function camera(eye:Vec,target:Vec,aspect:number,fov:number):Float32Array{
 const z=norm(sub(eye,target)),x=norm(cross([0,1,0],z)),y=cross(z,x);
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
