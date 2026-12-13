import {Mesh} from "./mesh";

const THM1=0x54484d31,THM2=0x54484d32,THM3=0x54484d33;
export const carAssetNames=["f1-sketchfab-textured-high","f1-sketchfab-textured-low"] as const;
export const carAtlasPath="/models/f1-sketchfab-atlas.png";
export const fallbackCarAssetNames=["formula-high","formula-low"] as const;

export function decodeCarAsset(b:ArrayBuffer):Mesh{
 if(b.byteLength<124)throw Error("Invalid vehicle mesh");
 const v=new DataView(b),magic=v.getUint32(0,false);
 if(magic!==THM1&&magic!==THM2&&magic!==THM3)throw Error("Invalid vehicle mesh");
 const textured=magic===THM3,hasPaint=magic!==THM1,stride=textured?48:hasPaint?28:24;
 const count=v.getUint32(4,true),n=v.getUint32(8,true),start=12+n*28;
 if(n!==4||!count||count>150000||count%3!==0||b.byteLength!==start+count*stride)throw Error("Invalid mesh dimensions");
 const m=new Mesh();
 const corners=new Set<string>();
 let previousEnd=0;
 for(let i=0;i<n;i++){
  const o=12+i*28,first=v.getUint32(o,true),end=v.getUint32(o+4,true),
   x=v.getFloat32(o+8,true),y=v.getFloat32(o+12,true),z=v.getFloat32(o+16,true),
   radius=v.getFloat32(o+20,true),axle=v.getUint32(o+24,true),front=axle===1;
  const corner=String(x>0)+String(front);
  if(first>=end||first<previousEnd||end>count*6||first%18!==0||end%18!==0||
   ![x,y,z,radius].every(Number.isFinite)||x===0||radius<=0||axle>1||corners.has(corner)||
   (hasPaint&&i>0&&first!==previousEnd))throw Error("Invalid wheel range");
  corners.add(corner);previousEnd=end;
  m.wheels.push({start:first,end,x,y,z,radius,front});
 }
 if(hasPaint&&previousEnd!==count*6)throw Error("Incomplete wheel ranges");
 if(hasPaint)m.paintSlots=new Uint8Array(count);
 if(textured){m.smoothNormals=new Float32Array(count*3);m.uvs=new Float32Array(count*2);}
 for(let i=0,o=start;i<count;i++,o+=stride){
  for(let f=0;f<6;f++){
   const value=v.getFloat32(o+f*4,true);
   if(!Number.isFinite(value))throw Error("Nonfinite mesh");
   m.data.push(value);
  }
  if(m.paintSlots){
   const slot=v.getUint32(o+24,true);
   if(slot>2)throw Error("Invalid paint slot");
   m.paintSlots[i]=slot;
  }
  if(m.smoothNormals&&m.uvs){
   const normal=[v.getFloat32(o+28,true),v.getFloat32(o+32,true),v.getFloat32(o+36,true)];
   const u=v.getFloat32(o+40,true),vv=v.getFloat32(o+44,true);
   if(!normal.every(Number.isFinite)||Math.hypot(...normal)>1.01||
      !Number.isFinite(u)||!Number.isFinite(vv)||
      !(u===-1&&vv===-1)&&!(u>=0&&u<=1&&vv>=0&&vv<=1))throw Error("Invalid car surface attributes");
   m.smoothNormals.set(normal,i*3);m.uvs.set([u,vv],i*2);
  }
 }
 return m;
}

export async function loadCarAsset(name:string):Promise<Mesh>{
 const res=await fetch("/models/"+name+".mesh");
 if(!res.ok)throw Error("Vehicle asset unavailable");
 return decodeCarAsset(await res.arrayBuffer());
}
