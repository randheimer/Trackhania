import {camera,type Vec} from "./math";
import {makeTrack,makeCar} from "./mesh";
import type {Pose} from "./replay";
export async function makeRenderer(canvas:HTMLCanvasElement,points:Vec[],surfaces:number[],gaps:boolean[],closed=false){
 if(!navigator.gpu)throw new Error("WebGPU nicht verfügbar. Verwende einen unterstützten Browser.");
 const adapter=await navigator.gpu.requestAdapter();
 if(!adapter)throw new Error("Keine WebGPU-Grafikkarte verfügbar.");
 const device=await adapter.requestDevice();
 const ctx=canvas.getContext("webgpu");
 if(!ctx)throw new Error("WebGPU-Kontext konnte nicht erstellt werden.");
 const format=navigator.gpu.getPreferredCanvasFormat();ctx.configure({device,format,alphaMode:"opaque"});
 const shader=device.createShaderModule({code:
 `struct Uniforms { vp:mat4x4<f32>, eye:vec4<f32>, car:vec4<f32> }; @group(0) @binding(0) var<uniform> u:Uniforms;
 struct Out { @builtin(position) pos:vec4<f32>, @location(0) color:vec3<f32>, @location(1) world:vec3<f32> };
 @vertex fn vs(@location(0) p:vec3<f32>,@location(1) c:vec3<f32>)->Out{
 var o:Out;o.pos=u.vp*vec4<f32>(p,1.0);o.color=c;o.world=p;return o;}
 fn hash(p:vec2<f32>)->f32{return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);}
 @fragment fn fs(i:Out)->@location(0) vec4<f32>{
 let view=normalize(u.eye.xyz-i.world);
 var n=normalize(cross(dpdx(i.world),dpdy(i.world)));
 if(dot(n,view)<0.0){n=-n;}
 let sun=normalize(vec3<f32>(-0.45,0.82,0.34));
 let light=max(dot(n,sun),0.0);
 let ground=abs(n.y)>0.7 && (i.world.y<0.08 || abs(i.world.y-u.car.y)<0.14);
 let grain=hash(floor(i.world.xz*24.0));
 let base=select(i.color,i.color*(0.91+grain*0.18),ground);
 let h=normalize(sun+view);
 let spec=pow(max(dot(n,h),0.0),select(32.0,12.0,ground))*select(0.18,0.025,ground);
 var rgb=base*(0.52+0.52*light)+vec3<f32>(spec);
 if(ground && abs(i.world.y-u.car.y)<0.22){
  let d=i.world.xz-u.car.xz;
  let c=cos(u.car.w);let s=sin(u.car.w);
  let local=vec2<f32>(d.x*c-d.y*s,d.x*s+d.y*c);
  let shadow=1.0-smoothstep(0.45,1.4,length(local/vec2<f32>(1.28,2.65)));
  rgb=rgb*(1.0-0.48*shadow);
 }
 let fog=smoothstep(70.0,280.0,distance(i.world,u.eye.xyz));
 rgb=mix(rgb,vec3<f32>(0.62,0.74,0.83),fog*0.82);
 return vec4<f32>(rgb,1.0);}`});
 const pipeline=device.createRenderPipeline({layout:"auto",vertex:{module:shader,entryPoint:"vs",buffers:[{arrayStride:24,attributes:[{shaderLocation:0,offset:0,format:"float32x3"},{shaderLocation:1,offset:12,format:"float32x3"}]}]},fragment:{module:shader,entryPoint:"fs",targets:[{format}]},primitive:{topology:"triangle-list"},depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
 const uniform=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
 let track=new Float32Array(makeTrack(points,surfaces,gaps,closed).data);
 let staticBuf=device.createBuffer({size:track.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 device.queue.writeBuffer(staticBuf,0,track);
 const carBase=new Float32Array(makeCar(0,0,0).data),ghostBase=new Float32Array(makeCar(0,0,0,true).data);
 const carData=new Float32Array(carBase.length),ghostData=new Float32Array(ghostBase.length);
 const dynamic=device.createBuffer({size:carData.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 const uniforms=new Float32Array(24);
 const ghostBuf=device.createBuffer({size:ghostData.byteLength*8,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 const transform=(base:Float32Array,out:Float32Array,x:number,z:number,yaw:number,y=0,pitch=0)=>{
  const co=Math.cos(yaw),si=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  for(let i=0;i<base.length;i+=6){const bz=base[i+2]*cp-base[i+1]*sp,by=base[i+1]*cp+base[i+2]*sp;out[i]=x+base[i]*co+bz*si;out[i+1]=y+by;out[i+2]=z-base[i]*si+bz*co;out[i+3]=base[i+3];out[i+4]=base[i+4];out[i+5]=base[i+5];}
 };
 let depth:GPUTexture|undefined;
 let eye:Vec|undefined;let lost=false;let resolution=1;
 void device.lost.then(()=>{lost=true;document.querySelector("#message")!.textContent="Grafikgerät verloren. Bitte Seite neu laden.";});
 return {setQuality(value:number){resolution=value;},isLost(){return lost;},setTrack(p:Vec[],s:number[],g:boolean[],loop=false){
  const data=new Float32Array(makeTrack(p,s,g,loop).data);
  const next=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(next,0,data);const old=staticBuf;staticBuf=next;track=data;
  void device.queue.onSubmittedWorkDone().then(()=>old.destroy());eye=undefined;
 },resetCamera(){eye=undefined;},draw(x:number,z:number,yaw:number,speed:number,dt:number,close:boolean,ghost?:Pose,y=0,pitch=0,peers:Pose[]=[]){
  if(lost)return;
  const scale=Math.min(devicePixelRatio,1.5)*resolution;
  const w=Math.min(device.limits.maxTextureDimension2D,Math.max(1,Math.floor(canvas.clientWidth*scale))),h=Math.min(device.limits.maxTextureDimension2D,Math.max(1,Math.floor(canvas.clientHeight*scale)));
  if(!depth||w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;depth?.destroy();depth=device.createTexture({size:[w,h],format:"depth24plus",usage:GPUTextureUsage.RENDER_ATTACHMENT});}
  const dx=Math.sin(yaw),dz=Math.cos(yaw),dist=close?5.8:8.2+speed*.009;
  const targetEye:Vec=[x-dx*dist,y+(close?2.15:4.15),z-dz*dist];
  if(!eye)eye=targetEye;else {const a=1-Math.exp(-dt*12);for(let i=0;i<3;i++)eye[i]+=(targetEye[i]-eye[i])*a;}
  const vp=camera(eye,[x+dx*5,y+1.10+pitch*2,z+dz*5],w/h,1.05+Math.min(speed/350,.8)*.16);
  uniforms.set(vp,0);uniforms.set([eye[0],eye[1],eye[2],1,x,y,z,yaw],16);device.queue.writeBuffer(uniform,0,uniforms);
  transform(carBase,carData,x,z,yaw,y,pitch);device.queue.writeBuffer(dynamic,0,carData);
  const ghosts=(ghost?[ghost,...peers]:peers).slice(0,8);for(let i=0;i<ghosts.length;i++){transform(ghostBase,ghostData,...ghosts[i]);device.queue.writeBuffer(ghostBuf,i*ghostData.byteLength,ghostData);}
  const encoder=device.createCommandEncoder();
  const pass=encoder.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),clearValue:{r:.52,g:.70,b:.86,a:1},loadOp:"clear",storeOp:"store"}],depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"discard"}});
  pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.setVertexBuffer(0,staticBuf);pass.draw(track.length/6);
  pass.setVertexBuffer(0,dynamic);pass.draw(carData.length/6);for(let i=0;i<ghosts.length;i++){pass.setVertexBuffer(0,ghostBuf,i*ghostData.byteLength,ghostData.byteLength);pass.draw(ghostData.length/6);}pass.end();device.queue.submit([encoder.finish()]);
 }};
}
