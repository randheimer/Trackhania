import {camera,type Vec} from "./math";
import {makeTrack,makeCar} from "./mesh";
import type {Pose} from "./replay";
export async function makeRenderer(canvas:HTMLCanvasElement,points:Vec[],surfaces:number[]){
 if(!navigator.gpu)throw new Error("WebGPU nicht verfügbar. Verwende einen unterstützten Browser.");
 const adapter=await navigator.gpu.requestAdapter();
 if(!adapter)throw new Error("Keine WebGPU-Grafikkarte verfügbar.");
 const device=await adapter.requestDevice();
 const ctx=canvas.getContext("webgpu");
 if(!ctx)throw new Error("WebGPU-Kontext konnte nicht erstellt werden.");
 const format=navigator.gpu.getPreferredCanvasFormat();ctx.configure({device,format,alphaMode:"opaque"});
 const shader=device.createShaderModule({code:
 `struct Uniforms { vp:mat4x4<f32> }; @group(0) @binding(0) var<uniform> u:Uniforms;
 struct Out { @builtin(position) pos:vec4<f32>, @location(0) color:vec3<f32> };
 @vertex fn vs(@location(0) p:vec3<f32>,@location(1) c:vec3<f32>)->Out{
 var o:Out;o.pos=u.vp*vec4<f32>(p,1.0);o.color=c;return o;}
 @fragment fn fs(i:Out)->@location(0) vec4<f32>{return vec4<f32>(i.color,1.0);}`});
 const pipeline=device.createRenderPipeline({layout:"auto",vertex:{module:shader,entryPoint:"vs",buffers:[{arrayStride:24,attributes:[{shaderLocation:0,offset:0,format:"float32x3"},{shaderLocation:1,offset:12,format:"float32x3"}]}]},fragment:{module:shader,entryPoint:"fs",targets:[{format}]},primitive:{topology:"triangle-list"},depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
 const uniform=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
 let track=new Float32Array(makeTrack(points,surfaces).data);
 let staticBuf=device.createBuffer({size:track.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 device.queue.writeBuffer(staticBuf,0,track);
 const dynamic=device.createBuffer({size:65536,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 const carBase=new Float32Array(makeCar(0,0,0).data),ghostBase=new Float32Array(makeCar(0,0,0,true).data);
 const carData=new Float32Array(carBase.length),ghostData=new Float32Array(ghostBase.length);
 const ghostBuf=device.createBuffer({size:ghostData.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 const transform=(base:Float32Array,out:Float32Array,x:number,z:number,yaw:number)=>{
  const co=Math.cos(yaw),si=Math.sin(yaw);
  for(let i=0;i<base.length;i+=6){out[i]=x+base[i]*co+base[i+2]*si;out[i+1]=base[i+1];out[i+2]=z-base[i]*si+base[i+2]*co;out[i+3]=base[i+3];out[i+4]=base[i+4];out[i+5]=base[i+5];}
 };
 let depth:GPUTexture|undefined;
 let eye:Vec|undefined;let lost=false;let resolution=1;
 void device.lost.then(()=>{lost=true;document.querySelector("#message")!.textContent="Grafikgerät verloren. Bitte Seite neu laden.";});
 return {setQuality(value:number){resolution=value;},isLost(){return lost;},setTrack(p:Vec[],s:number[]){
  const data=new Float32Array(makeTrack(p,s).data);
  const next=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(next,0,data);const old=staticBuf;staticBuf=next;track=data;
  void device.queue.onSubmittedWorkDone().then(()=>old.destroy());eye=undefined;
 },resetCamera(){eye=undefined;},draw(x:number,z:number,yaw:number,speed:number,dt:number,close:boolean,ghost?:Pose){
  if(lost)return;
  const scale=Math.min(devicePixelRatio,1.5)*resolution;
  const w=Math.min(device.limits.maxTextureDimension2D,Math.max(1,Math.floor(canvas.clientWidth*scale))),h=Math.min(device.limits.maxTextureDimension2D,Math.max(1,Math.floor(canvas.clientHeight*scale)));
  if(!depth||w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;depth?.destroy();depth=device.createTexture({size:[w,h],format:"depth24plus",usage:GPUTextureUsage.RENDER_ATTACHMENT});}
  const dx=Math.sin(yaw),dz=Math.cos(yaw),dist=close?5:10+speed*.008;
  const targetEye:Vec=[x-dx*dist,close?2.4:5.8,z-dz*dist];
  if(!eye)eye=targetEye;else {const a=1-Math.exp(-dt*12);for(let i=0;i<3;i++)eye[i]+=(targetEye[i]-eye[i])*a;}
  const vp=camera(eye,[x+dx*8,1.15,z+dz*8],w/h,1.05+Math.min(speed/350,.8)*.16);
  device.queue.writeBuffer(uniform,0,vp as Float32Array<ArrayBuffer>);
  transform(carBase,carData,x,z,yaw);device.queue.writeBuffer(dynamic,0,carData);
  if(ghost){transform(ghostBase,ghostData,...ghost);device.queue.writeBuffer(ghostBuf,0,ghostData);}
  const encoder=device.createCommandEncoder();
  const pass=encoder.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),clearValue:{r:.35,g:.65,b:.88,a:1},loadOp:"clear",storeOp:"store"}],depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"discard"}});
  pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.setVertexBuffer(0,staticBuf);pass.draw(track.length/6);
  pass.setVertexBuffer(0,dynamic);pass.draw(carData.length/6);if(ghost){pass.setVertexBuffer(0,ghostBuf);pass.draw(ghostData.length/6);}pass.end();device.queue.submit([encoder.finish()]);
 }};
}
