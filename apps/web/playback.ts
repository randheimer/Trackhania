import {poseAt,type RecordData} from "./replay";
export class Playback{
 private data:RecordData|null=null;private tick=0;private playing=false;private speed=1;private mode=0;
 private panel=document.querySelector<HTMLElement>("#replay-panel")!;
 private seek=document.querySelector<HTMLInputElement>("#replay-seek")!;
 private toggle=document.querySelector<HTMLButtonElement>("#replay-toggle")!;
 private label=document.querySelector<HTMLElement>("#replay-clock")!;
 constructor(private exit:()=>void,private resetCamera:()=>void){
  this.toggle.onclick=()=>{if(!this.data)return;if(this.tick>=this.data.ticks)this.tick=0;this.playing=!this.playing;this.update();};
  this.seek.oninput=()=>{this.tick=Number(this.seek.value);this.resetCamera();this.update();};
  document.querySelector<HTMLSelectElement>("#replay-rate")!.onchange=e=>{this.speed=Number((e.target as HTMLSelectElement).value);};
  document.querySelector<HTMLSelectElement>("#replay-camera")!.onchange=e=>{this.mode=Number((e.target as HTMLSelectElement).value);this.resetCamera();};
  document.querySelector<HTMLButtonElement>("#replay-exit")!.onclick=()=>this.stop();
 }
 start(data:RecordData){if(!data.samples.length)return false;this.data=data;this.tick=0;this.playing=true;this.speed=1;this.mode=0;document.querySelector<HTMLSelectElement>("#replay-rate")!.value="1";document.querySelector<HTMLSelectElement>("#replay-camera")!.value="0";this.seek.max=String(data.ticks);this.panel.hidden=false;document.body.classList.add("replay-open");this.resetCamera();this.update();return true;}
 active(){return !!this.data;}
 stop(){if(!this.data)return;this.data=null;this.playing=false;this.panel.hidden=true;document.body.classList.remove("replay-open");this.exit();}
 frame(dt:number){if(!this.data)return;if(this.playing){this.tick=Math.min(this.data.ticks,this.tick+Math.min(dt,.1)*120*this.speed);if(this.tick>=this.data.ticks)this.playing=false;}
  const pose=poseAt(this.data,this.tick),a=poseAt(this.data,Math.max(0,this.tick-6)),b=poseAt(this.data,Math.min(this.data.ticks,this.tick+6));
  const span=Math.min(this.data.ticks,this.tick+6)-Math.max(0,this.tick-6);
  const kmh=a&&b&&span>0?Math.min(500,Math.hypot(b[0]-a[0],b[1]-a[1])*432/span):0;
  this.update();return pose?{pose,kmh,mode:this.mode}:undefined;
 }
 private update(){this.seek.value=String(Math.floor(this.tick));this.toggle.textContent=this.playing?"Pause":this.data&&this.tick>=this.data.ticks?"Erneut ansehen":"Abspielen";const fmt=(n:number)=>{const ms=Math.floor(n*1000/120);return Math.floor(ms/60000).toString().padStart(2,"0")+":"+Math.floor(ms/1000%60).toString().padStart(2,"0")+"."+String(ms%1000).padStart(3,"0");};this.label.textContent=fmt(this.tick)+" / "+fmt(this.data?.ticks??0);}
}
