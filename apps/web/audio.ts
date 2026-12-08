export class EngineAudio {
 private ctx?:AudioContext;private motor?:OscillatorNode;private harmonic?:OscillatorNode;private filter?:BiquadFilterNode;private gain?:GainNode;private skid?:GainNode;private volume=.35;
 async enable(){
  if(!this.ctx){
   const c=this.ctx=new AudioContext(),g=this.gain=c.createGain();g.gain.value=0;
   const filter=this.filter=c.createBiquadFilter();filter.type="lowpass";filter.frequency.value=400;
   const motor=this.motor=c.createOscillator(),harmonic=this.harmonic=c.createOscillator();motor.type="sawtooth";harmonic.type="triangle";
   const h=c.createGain();h.gain.value=.18;motor.connect(filter);harmonic.connect(h).connect(filter);filter.connect(g).connect(c.destination);
   const noise=c.createBuffer(1,c.sampleRate,c.sampleRate),data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
   const source=c.createBufferSource();source.buffer=noise;source.loop=true;const band=c.createBiquadFilter();band.type="bandpass";band.frequency.value=1100;
   this.skid=c.createGain();this.skid.gain.value=0;source.connect(band).connect(this.skid).connect(c.destination);
   motor.start();harmonic.start();source.start();
  }
  await this.ctx.resume();
 }
 setVolume(value:number){this.volume=Math.max(0,Math.min(1,value));}
 update(speed:number,gas:number,steer:number,loose:boolean,boost:boolean,active:boolean){
  if(!this.ctx||!this.motor||!this.harmonic||!this.gain||!this.skid||!this.filter)return;
  const t=this.ctx.currentTime;const rpm=45+speed*.65+gas*22+(boost?35:0);
  this.motor.frequency.setTargetAtTime(rpm,t,.07);this.harmonic.frequency.setTargetAtTime(rpm*2,t,.07);
  this.filter.frequency.setTargetAtTime(220+speed*8+gas*240,t,.09);
  this.gain.gain.setTargetAtTime(active?this.volume*(.035+gas*.045+Math.min(speed/300,1)*.025):0,t,.08);
  this.skid.gain.setTargetAtTime(active?this.volume*Math.min(1,speed/150)*(loose?.045:Math.abs(steer)*.025):0,t,.09);
 }
}
