import {Mesh} from "./mesh";
// Native interleaved mesh exported from the same Blender scene as the GLB source.
export async function loadCarAsset(name:string):Promise<Mesh>{
 const res=await fetch("/models/"+name+".mesh");if(!res.ok)throw Error("Vehicle asset unavailable");
 const b=await res.arrayBuffer(),v=new DataView(b);if(b.byteLength<124||v.getUint32(0,false)!==0x54484d31)throw Error("Invalid vehicle mesh");
 const count=v.getUint32(4,true),n=v.getUint32(8,true),start=12+n*28;
 if(n!==4||!count||count>150000||count%3!==0||b.byteLength!==start+count*24)throw Error("Invalid mesh dimensions");
 const m=new Mesh();for(let i=0;i<n;i++){const o=12+i*28,first=v.getUint32(o,true),end=v.getUint32(o+4,true),x=v.getFloat32(o+8,true),y=v.getFloat32(o+12,true),z=v.getFloat32(o+16,true),radius=v.getFloat32(o+20,true),front=v.getUint32(o+24,true)===1;if(first>=end||end>count*6||first%18!==0||end%18!==0||![x,y,z,radius].every(Number.isFinite)||radius<=0)throw Error("Invalid wheel range");m.wheels.push({start:first,end,x,y,z,radius,front});}
 const raw=new Float32Array(b,start,count*6);for(const n of raw){if(!Number.isFinite(n))throw Error("Nonfinite mesh");}
 m.data=Array.from(raw);return m;
}
