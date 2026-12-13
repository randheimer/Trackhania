import {camera,sunCamera,anglesQuat,rotateQuat,mixQuat,type Vec,type Quat,type RoadFrame} from "./math";
import {makeTrack,makeCar} from "./mesh";
import type {Pose} from "./replay";
import {liveries} from "./liveries";
import {carAssetNames,carAtlasPath,fallbackCarAssetNames,loadCarAsset} from "./car-asset";
export async function makeRenderer(canvas:HTMLCanvasElement,points:Vec[],surfaces:number[],gaps:boolean[],closed=false,rails:boolean[]=[],frames?:RoadFrame[]){
 if(!navigator.gpu)throw new Error("WebGPU nicht verfügbar. Verwende einen unterstützten Browser.");
 const adapter=await navigator.gpu.requestAdapter();
 if(!adapter)throw new Error("Keine WebGPU-Grafikkarte verfügbar.");
 const device=await adapter.requestDevice();
 const ctx=canvas.getContext("webgpu");
 if(!ctx)throw new Error("WebGPU-Kontext konnte nicht erstellt werden.");
 const format=navigator.gpu.getPreferredCanvasFormat();ctx.configure({device,format,alphaMode:"opaque"});
 const shader=device.createShaderModule({code:
 `struct Uniforms { vp:mat4x4<f32>, eye:vec4<f32>, car:vec4<f32> }; @group(0) @binding(0) var<uniform> u:Uniforms;
 @group(1) @binding(0) var<uniform> lightVP:mat4x4<f32>;
 @group(1) @binding(1) var shadowMap:texture_depth_2d;
 @group(1) @binding(2) var shadowSampler:sampler_comparison;
 @group(2) @binding(0) var paintAtlas:texture_2d<f32>;
 @group(2) @binding(1) var paintSampler:sampler;
 struct Out { @builtin(position) pos:vec4<f32>, @location(0) color:vec3<f32>, @location(1) world:vec3<f32>, @location(2) normal:vec3<f32>, @location(3) detail:vec3<f32> };
 @vertex fn vehicle(@location(0) p:vec3<f32>,@location(1) c:vec3<f32>,@location(2) wheel:vec4<f32>,@location(3) a:vec4<f32>,@location(4) b:vec4<f32>,@location(5) suspension:vec4<f32>,@location(6) orientation:vec4<f32>,@location(7) normal:vec3<f32>,@location(8) detail:vec3<f32>)->Out{
 var local=p;var localNormal=normal;
 if(abs(wheel.w)>0.001){
  let angle=b.z/abs(wheel.w);let spin=vec2<f32>(cos(angle),sin(angle));
  let steer=select(0.0,b.y*0.46,wheel.w>0.0);let cs=cos(steer);let ss=sin(steer);
  let d=p-wheel.xyz;let ry=d.y*spin.x-d.z*spin.y;let rz=d.y*spin.y+d.z*spin.x;
  let index=select(0u,2u,wheel.x>0.0)+select(0u,1u,wheel.z<0.0);
  local=wheel.xyz+vec3<f32>(d.x*cs+rz*ss,ry+suspension[index],-d.x*ss+rz*cs);
  let ny=normal.y*spin.x-normal.z*spin.y;let nz=normal.y*spin.y+normal.z*spin.x;
  localNormal=vec3<f32>(normal.x*cs+nz*ss,ny,-normal.x*ss+nz*cs);
 }
 let q=normalize(orientation);
 let rotated=local+2.0*cross(q.xyz,cross(q.xyz,local)+q.w*local);
 let world=vec3<f32>(a.x,a.w,a.y)+rotated;

 var o:Out;o.pos=u.vp*vec4<f32>(world,1);o.world=world;o.color=select(c,vec3<f32>(.27,.64,.72),b.w>0.5);
 o.normal=localNormal+2.0*cross(q.xyz,cross(q.xyz,localNormal)+q.w*localNormal);
 o.detail=vec3<f32>(detail.xy,max(detail.z,select(0.0,1.0,b.w>0.5)));return o;
 }
 @vertex fn vs(@location(0) p:vec3<f32>,@location(1) c:vec3<f32>,@location(7) normal:vec3<f32>)->Out{
 var o:Out;o.pos=u.vp*vec4<f32>(p,1.0);o.color=c;o.world=p;o.normal=normal;o.detail=vec3<f32>(-1.0);return o;}
 fn hash(p:vec2<f32>)->f32{return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);}
 @fragment fn fs(i:Out)->@location(0) vec4<f32>{
 let view=normalize(u.eye.xyz-i.world);
 let rawN=cross(dpdx(i.world),dpdy(i.world));
 let useSmooth=dot(i.normal,i.normal)>0.01;
 var n=normalize(select(rawN,i.normal,useSmooth));
 if(dot(n,view)<0.0){n=-n;}
 let sun=normalize(vec3<f32>(-0.45,0.82,0.34));
 let light=max(dot(n,sun),0.0);
 let lp=lightVP*vec4<f32>(i.world,1.0);let uv=vec2<f32>(lp.x*.5+.5,.5-lp.y*.5);
 var visibility=1.0;
 if(u.eye.w>0.5 && u.car.x<9999.0 && all(uv>vec2<f32>(0.002)) && all(uv<vec2<f32>(0.998)) && lp.z>0.0 && lp.z<1.0){
  let texel=1.0/vec2<f32>(textureDimensions(shadowMap));let bias=0.0007+0.0014*(1.0-light);var sum=0.0;
  for(var iy:i32=-1;iy<=1;iy++){for(var ix:i32=-1;ix<=1;ix++){sum+=textureSampleCompareLevel(shadowMap,shadowSampler,uv+vec2<f32>(f32(ix),f32(iy))*texel,lp.z-bias);}}
  visibility=sum/9.0;
 }
 let ground=abs(n.y)>0.7 && (i.world.y<0.08 || abs(i.world.y-u.car.y)<0.14);
 let grain=hash(floor(i.world.xz*24.0));
 let sampled=textureSample(paintAtlas,paintSampler,clamp(i.detail.xy,vec2<f32>(0.0),vec2<f32>(1.0))).rgb;
 let colour=select(i.color,mix(sampled,i.color,clamp(i.detail.z,0.0,1.0)),i.detail.x>=0.0);
 let base=select(colour,colour*(0.975+grain*0.05),ground);
 let h=normalize(sun+view);
 let road=ground||(i.detail.x<0.0&&useSmooth);
 let metallic=select(0.12,0.022,road);let spec=pow(max(dot(n,h),0.0),select(38.0,12.0,road))*metallic*visibility;
 var rgb=base*(0.40+0.60*light*visibility)+vec3<f32>(spec);
 if(ground && abs(i.world.y-u.car.y)<0.22){
  let d=i.world.xz-u.car.xz;
  let c=cos(u.car.w);let s=sin(u.car.w);
  let local=vec2<f32>(d.x*c-d.y*s,d.x*s+d.y*c);
  let shadow=1.0-smoothstep(0.45,1.4,length(local/vec2<f32>(1.28,2.65)));
  rgb=rgb*(1.0-0.48*shadow);
 }
 let fog=select(smoothstep(150.0,360.0,distance(i.world,u.eye.xyz)),0.0,u.car.x>9999.0);
 rgb=mix(rgb,vec3<f32>(0.62,0.74,0.83),fog*0.62);
 return vec4<f32>(rgb,1.0);}`});
 const layout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:"uniform"}}]});
 const shadowLayout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"depth"}},{binding:2,visibility:GPUShaderStage.FRAGMENT,sampler:{type:"comparison"}}]});
 const paintLayout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"float"}},{binding:1,visibility:GPUShaderStage.FRAGMENT,sampler:{type:"filtering"}}]});
 const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout,shadowLayout,paintLayout]});
 let atlasAvailable=false;
 let atlas=device.createTexture({size:[1,1],format:"rgba8unorm",usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
 device.queue.writeTexture({texture:atlas},new Uint8Array([0,0,0,255]),{bytesPerRow:4},[1,1]);
 try{
  const res=await fetch(carAtlasPath);if(!res.ok)throw Error("F1 color atlas unavailable");
  const source=await createImageBitmap(await res.blob(),{colorSpaceConversion:"none"});
  let next:GPUTexture|undefined;
  try{
   if(source.width>device.limits.maxTextureDimension2D||source.height>device.limits.maxTextureDimension2D)throw Error("F1 color atlas too large");
   const mipLevelCount=Math.min(4,1+Math.floor(Math.log2(Math.min(source.width,source.height))));
   next=device.createTexture({size:[source.width,source.height],mipLevelCount,format:"rgba8unorm",usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
   for(let mipLevel=0;mipLevel<mipLevelCount;mipLevel++){
    const width=Math.max(1,source.width>>mipLevel),height=Math.max(1,source.height>>mipLevel);
    const bitmap=mipLevel?await createImageBitmap(source,{resizeWidth:width,resizeHeight:height,resizeQuality:"high",colorSpaceConversion:"none"}):source;
    try{device.queue.copyExternalImageToTexture({source:bitmap},{texture:next,mipLevel},[width,height]);}
    finally{if(bitmap!==source)bitmap.close();}
   }
   atlas.destroy();atlas=next;next=undefined;atlasAvailable=true;
  }finally{source.close();next?.destroy();}
 }catch(e){console.warn("F1 textures",e);}
 const paintGroup=device.createBindGroup({layout:paintLayout,entries:[{binding:0,resource:atlas.createView()},{binding:1,resource:device.createSampler({minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4})}]});
 const depthLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
 const shadowSize=2048;
 const shadow=device.createTexture({size:[shadowSize,shadowSize],format:"depth32float",usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
 const lightUniform=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const lightGroup=device.createBindGroup({layout,entries:[{binding:0,resource:{buffer:lightUniform}}]});
 const shadowGroup=device.createBindGroup({layout:shadowLayout,entries:[{binding:0,resource:{buffer:lightUniform,size:64}},{binding:1,resource:shadow.createView()},{binding:2,resource:device.createSampler({compare:"less-equal",magFilter:"linear",minFilter:"linear"})}]});
 const baseAttributes:GPUVertexAttribute[]=[{shaderLocation:0,offset:0,format:"float32x3"},{shaderLocation:1,offset:12,format:"float32x3"}];
 const trackStride=9,carStride=16;
 const roadLayout:GPUVertexBufferLayout={arrayStride:trackStride*4,attributes:[...baseAttributes,{shaderLocation:7,offset:24,format:"float32x3"}]};
 const carLayout:GPUVertexBufferLayout={arrayStride:carStride*4,attributes:[...baseAttributes,{shaderLocation:2,offset:24,format:"float32x4"},{shaderLocation:7,offset:40,format:"float32x3"},{shaderLocation:8,offset:52,format:"float32x3"}]};
 const instanceLayout:GPUVertexBufferLayout={arrayStride:64,stepMode:"instance",attributes:[{shaderLocation:3,offset:0,format:"float32x4"},{shaderLocation:4,offset:16,format:"float32x4"},{shaderLocation:5,offset:32,format:"float32x4"},{shaderLocation:6,offset:48,format:"float32x4"}]};
 const createPipeline=(vehicle:boolean,samples:number,shadowPass=false)=>device.createRenderPipeline({layout:shadowPass?depthLayout:pipelineLayout,vertex:{module:shader,entryPoint:vehicle?"vehicle":"vs",buffers:vehicle?[carLayout,instanceLayout]:[roadLayout]},fragment:shadowPass?undefined:{module:shader,entryPoint:"fs",targets:[{format}]},primitive:{topology:"triangle-list"},depthStencil:{format:shadowPass?"depth32float":"depth24plus",depthWriteEnabled:true,depthCompare:"less",depthBias:shadowPass?2:0,depthBiasSlopeScale:shadowPass?1.5:0},multisample:{count:samples}});
 const roadData=(mesh:ReturnType<typeof makeTrack>)=>{
  const data=new Float32Array(mesh.data.length/6*trackStride);
  for(let i=0,j=0;i<mesh.data.length;i+=6,j+=trackStride){
   for(let c=0;c<6;c++)data[j+c]=mesh.data[i+c];
   for(let c=0;c<3;c++)data[j+6+c]=mesh.roadNormals?.[i/2+c]??0;
  }
  return data;
 };
 const pipeline=createPipeline(false,1),vehiclePipeline=createPipeline(true,1);
 const aaPipeline=createPipeline(false,4),aaVehiclePipeline=createPipeline(true,4);
 const shadowPipeline=createPipeline(false,1,true),shadowVehicle=createPipeline(true,1,true);
 const uniform=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const group=device.createBindGroup({layout,entries:[{binding:0,resource:{buffer:uniform}}]});
 let track=roadData(makeTrack(points,surfaces,gaps,closed,rails,0,frames));
 let staticBuf=device.createBuffer({size:track.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 device.queue.writeBuffer(staticBuf,0,track);
 const meshes=await Promise.all(carAssetNames.map(async(name,i)=>{
  try{return await loadCarAsset(name);}
  catch(e){console.warn(name,e);}
  try{return await loadCarAsset(fallbackCarAssetNames[i]);}
  catch(e){console.warn(fallbackCarAssetNames[i],e);return makeCar(0,0,0);}
 }));
 const cars=meshes.map(carMesh=>{
  const factoryBase=new Float32Array(carMesh.data),carBase=new Float32Array(factoryBase.length/6*carStride);
  for(let i=0,j=0;i<factoryBase.length;i+=6,j+=carStride){
   const vertex=i/6;carBase.set(factoryBase.subarray(i,i+6),j);
   if(carMesh.smoothNormals)carBase.set(carMesh.smoothNormals.subarray(vertex*3,vertex*3+3),j+10);
   carBase[j+13]=atlasAvailable?(carMesh.uvs?.[vertex*2]??-1):-1;
   carBase[j+14]=atlasAvailable?(carMesh.uvs?.[vertex*2+1]??-1):-1;
  }
  for(const w of carMesh.wheels)for(let i=w.start;i<w.end;i+=6){const j=i/6*carStride+6;carBase.set([w.x,w.y,w.z,w.radius*(w.front?1:-1)],j);}
  const carBuffer=device.createBuffer({size:carBase.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});device.queue.writeBuffer(carBuffer,0,carBase);
  return {factoryBase,carBase,carBuffer,paintSlots:carMesh.paintSlots};
 });
 const instances=new Float32Array(9*16),instanceBuffer=device.createBuffer({size:instances.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 const uniforms=new Float32Array(24);
 let travel=0,depth:GPUTexture|undefined,msaa:GPUTexture|undefined,sampleCount=1;
 const previewCache=new Map<number,Promise<ImageData>>();
 let previewQueue=Promise.resolve();
 function renderPreview(id:number,p:Vec[],s:number[],g:boolean[],r:boolean[],frames?:RoadFrame[],closed=false):Promise<ImageData>{
  const cached=id>=0?previewCache.get(id):undefined;if(cached)return cached;
  const task=previewQueue.then(async()=>{
   if(lost)throw Error("GPU lost");
   if(!document.body.classList.contains("menu-open")&&!document.querySelector<HTMLDialogElement>("#editor")?.open)throw Error("Preview deferred while racing");
   const w=384,h=216,bytesPerRow=1536;
   const data=roadData(makeTrack(p,s,g,closed,r,Math.max(0,id),frames));
   const vb=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
   const tex=device.createTexture({size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
   const d=device.createTexture({size:[w,h],format:"depth24plus",usage:GPUTextureUsage.RENDER_ATTACHMENT});
   const ub=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
   const read=device.createBuffer({size:bytesPerRow*h,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
   try{
    let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
    for(const v of p){minX=Math.min(minX,v[0]);maxX=Math.max(maxX,v[0]);minZ=Math.min(minZ,v[2]);maxZ=Math.max(maxZ,v[2]);}
    const x=(minX+maxX)/2,z=(minZ+maxZ)/2,span=Math.max(maxX-minX,maxZ-minZ,100);
    const eye:Vec=[x+span*.27,span*.87,z+span*.34],u=new Float32Array(24);
    u.set(camera(eye,[x,0,z],w/h,1.22));u.set([eye[0],eye[1],eye[2],1,10000,10000,10000,0],16);
    device.queue.writeBuffer(vb,0,data);device.queue.writeBuffer(ub,0,u);
    const bg=device.createBindGroup({layout,entries:[{binding:0,resource:{buffer:ub}}]});
    const enc=device.createCommandEncoder(),pass=enc.beginRenderPass({colorAttachments:[{view:tex.createView(),clearValue:{r:.52,g:.70,b:.86,a:1},loadOp:"clear",storeOp:"store"}],depthStencilAttachment:{view:d.createView(),depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"discard"}});
    pass.setPipeline(pipeline);pass.setBindGroup(0,bg);pass.setBindGroup(1,shadowGroup);pass.setBindGroup(2,paintGroup);pass.setVertexBuffer(0,vb);pass.draw(data.length/trackStride);pass.end();enc.copyTextureToBuffer({texture:tex},{buffer:read,bytesPerRow},[w,h]);device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);const src=new Uint8Array(read.getMappedRange()),out=new Uint8ClampedArray(src.length);out.set(src);
    if(format.startsWith("bgra"))for(let i=0;i<out.length;i+=4){const t=out[i];out[i]=out[i+2];out[i+2]=t;}read.unmap();return new ImageData(out,w,h);
   }finally{vb.destroy();tex.destroy();d.destroy();ub.destroy();read.destroy();}
  });
  if(id>=0)previewCache.set(id,task);previewQueue=task.then(()=>{},()=>{previewCache.delete(id);});return task;
 }
 let eye:Vec|undefined;let cameraOrientation:Quat|undefined;let lost=false;let resolution=1;let framesInFlight=0;let skippedDt=0,skippedDistance=0;
 void device.lost.then(()=>{lost=true;document.querySelector("#message")!.textContent="Grafikgerät verloren. Bitte Seite neu laden.";});
 return {renderPreview,setLivery(index:number){
  const l=liveries[index];if(!l)return;
  for(const {factoryBase,carBase,carBuffer,paintSlots} of cars){
   for(let i=3;i<factoryBase.length;i+=6){
    const vertex=(i-3)/6,dst=vertex*carStride+3,r=factoryBase[i],g=factoryBase[i+1],b=factoryBase[i+2];
    let color:readonly number[]|undefined,shade=1;
    if(paintSlots){
     const slot=paintSlots[vertex];
     if(index!==0&&slot!==0){
      color=slot===1?l.body:l.stripe;
      shade=.45+.55*Math.max(r,g,b);
     }
    }else{
     const blueShade=g/.19,redShade=r/.78;
     const blue=blueShade>.4&&blueShade<1.1&&Math.abs(r-.12*blueShade)<.00001&&Math.abs(b-.29*blueShade)<.00001;
     const red=redShade>.4&&redShade<1.1&&Math.abs(g-.09*redShade)<.00001&&Math.abs(b-.075*redShade)<.00001;
     if(blue){color=l.body;shade=blueShade;}else if(red){color=l.stripe;shade=redShade;}
    }
    for(let j=0;j<3;j++)carBase[dst+j]=color?color[j]*shade:factoryBase[i+j];
    carBase[vertex*carStride+15]=color?1:0;
   }
   device.queue.writeBuffer(carBuffer,0,carBase);
  }
 },setQuality(value:number){resolution=value;},isLost(){return lost;},setTrack(p:Vec[],s:number[],g:boolean[],loop=false,r:boolean[]=[],id=0,frames?:RoadFrame[]){
  const data=roadData(makeTrack(p,s,g,loop,r,id,frames));
  const next=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(next,0,data);const old=staticBuf;staticBuf=next;track=data;
  void device.queue.onSubmittedWorkDone().then(()=>old.destroy());eye=undefined;cameraOrientation=undefined;
 },resetCamera(){eye=undefined;cameraOrientation=undefined;travel=0;skippedDt=0;skippedDistance=0;},draw(x:number,z:number,yaw:number,speed:number,dt:number,close:boolean,ghost?:Pose,y=0,pitch=0,peers:Pose[]=[],steer=0,distance=0,overhead=false,suspension:number[]=[0,0,0,0],orientation:Quat=anglesQuat(yaw,pitch)){
  if(lost)return;
  if(framesInFlight>=2){skippedDt=Math.min(.1,skippedDt+dt);skippedDistance+=distance;return;}
  dt=Math.min(.1,dt+skippedDt);distance+=skippedDistance;skippedDt=0;skippedDistance=0;
  const {carBase,carBuffer}=cars[resolution<1?1:0];
  const scale=Math.min(devicePixelRatio,1.5)*resolution;
  const w=Math.min(device.limits.maxTextureDimension2D,Math.max(1,Math.floor(canvas.clientWidth*scale))),h=Math.min(device.limits.maxTextureDimension2D,Math.max(1,Math.floor(canvas.clientHeight*scale)));
  const samples=resolution>=1?4:1;
  if(!depth||w!==canvas.width||h!==canvas.height||samples!==sampleCount){canvas.width=w;canvas.height=h;depth?.destroy();msaa?.destroy();sampleCount=samples;depth=device.createTexture({size:[w,h],sampleCount:samples,format:"depth24plus",usage:GPUTextureUsage.RENDER_ATTACHMENT});msaa=samples===4?device.createTexture({size:[w,h],sampleCount:4,format,usage:GPUTextureUsage.RENDER_ATTACHMENT}):undefined;}
  cameraOrientation=cameraOrientation&&eye?mixQuat(cameraOrientation,orientation,1-Math.exp(-Math.min(dt,0.1)*12)):orientation;
  const forward=rotateQuat(cameraOrientation,[0,0,1]),up=rotateQuat(cameraOrientation,[0,1,0]),right=rotateQuat(cameraOrientation,[1,0,0]),dist=close?5.8:8.2+speed*.009;
  const base:Vec=[x,y,z];const targetEye:Vec=base.map((v,i)=>v-forward[i]*(overhead?14:dist)+up[i]*(overhead?28:close?2.15:4.15)+right[i]*(overhead?18:0)) as Vec;
  if(!eye||Math.hypot(eye[0]-x,eye[1]-y,eye[2]-z)>55)eye=targetEye;else {const a=1-Math.exp(-dt*18);for(let i=0;i<3;i++)eye[i]+=(targetEye[i]-eye[i])*a;}
  const target:Vec=overhead?base:base.map((v,i)=>v+forward[i]*5+up[i]*1.1) as Vec;
  const vp=camera(eye,target,w/h,1.05+Math.min(speed/350,.8)*.16,up);
  uniforms.set(vp,0);uniforms.set([eye[0],eye[1],eye[2],resolution>=1?1:0,x,y,z,yaw],16);device.queue.writeBuffer(uniform,0,uniforms);
  travel=(travel+distance)%10000;instances.set([x,z,yaw,y,pitch,steer,travel,0,...suspension,...orientation],0);
  let count=1;if(ghost){instances.set([ghost[0],ghost[1],ghost[2],ghost[3],ghost[4],0,0,1,0,0,0,0,...ghost.slice(5,9)],count++*16);}
  for(const p of peers){if(count>=9)break;instances.set([p[0],p[1],p[2],p[3],p[4],0,0,1,0,0,0,0,...p.slice(5,9)],count++*16);}
  device.queue.writeBuffer(instanceBuffer,0,instances,0,count*16);
  const encoder=device.createCommandEncoder(),view=ctx.getCurrentTexture().createView();
  if(resolution>=1){
   const span=75,step=span*2/shadowSize;const c:Vec=[Math.round(x/step)*step,Math.round(y/step)*step,Math.round(z/step)*step];
   const lightData=new Float32Array(24);lightData.set(sunCamera(c,span));device.queue.writeBuffer(lightUniform,0,lightData);
   const sh=encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:shadow.createView(),depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"}});
   sh.setPipeline(shadowPipeline);sh.setBindGroup(0,lightGroup);sh.setVertexBuffer(0,staticBuf);sh.draw(track.length/trackStride);
   sh.setPipeline(shadowVehicle);sh.setVertexBuffer(0,carBuffer);sh.setVertexBuffer(1,instanceBuffer);sh.draw(carBase.length/carStride,count);sh.end();
  }
  const pass=encoder.beginRenderPass({colorAttachments:[{view:msaa?msaa.createView():view,resolveTarget:msaa?view:undefined,clearValue:{r:.52,g:.70,b:.86,a:1},loadOp:"clear",storeOp:msaa?"discard":"store"}],depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"discard"}});
  pass.setPipeline(msaa?aaPipeline:pipeline);pass.setBindGroup(0,group);pass.setBindGroup(1,shadowGroup);pass.setBindGroup(2,paintGroup);pass.setVertexBuffer(0,staticBuf);pass.draw(track.length/trackStride);
  pass.setPipeline(msaa?aaVehiclePipeline:vehiclePipeline);pass.setVertexBuffer(0,carBuffer);pass.setVertexBuffer(1,instanceBuffer);pass.draw(carBase.length/carStride,count);pass.end();device.queue.submit([encoder.finish()]);
  framesInFlight++;void device.queue.onSubmittedWorkDone().then(()=>{framesInFlight--;},()=>{framesInFlight--;});

 }};
}
