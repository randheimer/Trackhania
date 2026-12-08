type Layer={source:AudioBufferSourceNode;gain:GainNode;center:number;rpm:number;peak:number};
export function drivetrain(speed:number,gas:number){
 const limits=[0,68,106,146,190,235,285,340,440];
 let gear=1;while(gear<8&&speed>=limits[gear])gear++;
 const t=Math.max(0,Math.min(1,(speed-limits[gear-1])/(limits[gear]-limits[gear-1])));
 return {gear,rpm:Math.round(gear===1?1500+t*9700+gas*350:6500+t*5000)};
}
export class EngineAudio {
 private ctx?:AudioContext;private layers:Layer[]=[];private master?:GainNode;private filter?:BiquadFilterNode;private wind?:GainNode;private skid?:GainNode;private volume=.35;
 private shiftNoise?:AudioBuffer;private lastGear=1;private wasActive=false;private shiftUntil=0;private loading?:Promise<void>;private fallback?:{source:AudioBufferSourceNode;gain:GainNode};private mode: 'locked'|'loading'|'recording'|'fallback'='locked';
 status(){return this.mode;}
 async enable(){
  if(!this.ctx){
   const c=this.ctx=new AudioContext(), master=this.master=c.createGain();master.gain.value=0;this.mode="loading";
   // Always available offline: original synthesized cylinder pulse loop. Not a real recording.
   const loop=c.createBuffer(1,c.sampleRate,c.sampleRate),wave=loop.getChannelData(0);
   for(let i=0;i<wave.length;i++){const t=i/wave.length;let v=0;for(let h=1;h<=18;h++){const phase=2*Math.PI*75*t*h;v+=Math.sin(phase+Math.sin(h*2.7)*.5)*Math.exp(-h*.12)/Math.sqrt(h);}wave[i]=Math.tanh(v*.42)*.65;}
   const fallbackSource=c.createBufferSource(),fallbackGain=c.createGain();fallbackSource.buffer=loop;fallbackSource.loop=true;fallbackGain.gain.value=0;this.fallback={source:fallbackSource,gain:fallbackGain};fallbackSource.connect(fallbackGain);fallbackSource.start();
   const compressor=c.createDynamicsCompressor();compressor.threshold.value=-16;compressor.ratio.value=3;master.connect(compressor).connect(c.destination);
   const filter=this.filter=c.createBiquadFilter();filter.type="lowpass";filter.frequency.value=3200;filter.connect(master);fallbackGain.connect(filter);
   const noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate),data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
   this.shiftNoise=c.createBuffer(1,Math.floor(c.sampleRate*.11),c.sampleRate);const shift=this.shiftNoise.getChannelData(0);for(let i=0;i<shift.length;i++){const t=i/c.sampleRate;shift[i]=(Math.random()*2-1)*Math.exp(-t*48)*.35+Math.sin(2*Math.PI*180*t)*Math.exp(-t*38)*.23;}
   const noiseSrc=c.createBufferSource();noiseSrc.buffer=noise;noiseSrc.loop=true;
   const windFilter=c.createBiquadFilter();windFilter.type="lowpass";windFilter.frequency.value=650;this.wind=c.createGain();this.wind.gain.value=0;noiseSrc.connect(windFilter).connect(this.wind).connect(master);
   const tireFilter=c.createBiquadFilter();tireFilter.type="bandpass";tireFilter.frequency.value=1250;this.skid=c.createGain();this.skid.gain.value=0;noiseSrc.connect(tireFilter).connect(this.skid).connect(master);noiseSrc.start();
   this.loading=Promise.allSettled(["low","mid","high"].map(async(name,i)=>{
    const res=await fetch("/audio/engine-"+name+".wav");if(!res.ok)throw Error("Sample unavailable");
    const buffer=await c.decodeAudioData(await res.arrayBuffer());
    const source=c.createBufferSource();source.buffer=buffer;source.loop=true;
    const gain=c.createGain();gain.gain.value=0;source.connect(gain).connect(filter);source.start();
    let peak=.02;for(let ch=0;ch<buffer.numberOfChannels;ch++){const samples=buffer.getChannelData(ch);for(let k=0;k<samples.length;k++)peak=Math.max(peak,Math.abs(samples[k]));}
    this.layers.push({source,gain,center:[2977,6040,7252][i]/11800,rpm:[2977,6040,7252][i],peak});
   })).then(()=>{this.mode=this.layers.length?"recording":"fallback";});
  }
  await this.ctx.resume();await this.loading;
 }
 setVolume(value:number){this.volume=Math.max(0,Math.min(1,value));}
 update(speed:number,gas:number,steer:number,loose:boolean,boost:boolean,active:boolean){
  if(!this.ctx||!this.master||!this.filter||!this.wind||!this.skid)return;
  const t=this.ctx.currentTime,{rpm,gear}=drivetrain(speed,gas),rev=Math.min(1,rpm/11800);
  if(active&&this.wasActive&&gear!==this.lastGear&&this.shiftNoise){const s=this.ctx.createBufferSource(),g=this.ctx.createGain();s.buffer=this.shiftNoise;g.gain.value=.18+gas*.15;s.connect(g).connect(this.master);s.start();this.shiftUntil=t+.10;}
  this.lastGear=gear;this.wasActive=active;const shiftCut=t<this.shiftUntil?.48:1;
  if(this.fallback){this.fallback.source.playbackRate.setTargetAtTime(Math.max(.45,Math.min(7.5,rpm/1800)),t,.045);this.fallback.gain.gain.setTargetAtTime(this.layers.length?0:(.20+.50*gas+rev*.10),t,.06);}
  const weights=this.layers.map(l=>Math.max(0.015,1-Math.abs(rev-l.center)*2.1));const sum=weights.reduce((a,b)=>a+b,0)||1;
  this.layers.forEach((l,i)=>{
   l.source.playbackRate.setTargetAtTime(Math.max(.45,Math.min(1.75,rpm/l.rpm)),t,.055);
   l.gain.gain.setTargetAtTime(weights[i]/sum*Math.min(12,.85/l.peak)*(.25+.68*gas)*shiftCut,t,.045);
  });
  this.filter.frequency.setTargetAtTime(650+rev*3700+gas*2400,t,.08);
  this.master.gain.setTargetAtTime(active?this.volume:0,t,.07);
  this.wind.gain.setTargetAtTime(Math.min(.13,(speed/360)**2*.13),t,.12);
  this.skid.gain.setTargetAtTime(Math.min(1,speed/120)*(loose?.09:Math.abs(steer)*.035),t,.09);
 }
}
