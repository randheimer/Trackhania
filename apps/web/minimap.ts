import type{Vec}from "./math";
export class Minimap{
 private points:Vec[]=[];private gaps:boolean[]=[];private closed=false;private base:HTMLCanvasElement;
 constructor(private canvas:HTMLCanvasElement){this.base=document.createElement("canvas");this.base.width=canvas.width;this.base.height=canvas.height;}
 setTrack(p:Vec[],g:boolean[],closed:boolean,gates:number[]=closed?[0,32,64,96,0]:[0,48,64,112,127]){this.points=p;this.gaps=g;this.closed=closed;const c=this.base.getContext("2d")!;c.clearRect(0,0,this.base.width,this.base.height);
  c.lineWidth=5;c.lineCap="round";c.strokeStyle="#d6dbe2";
  for(let i=0;i<(closed?p.length:p.length-1);i++){c.beginPath();c.setLineDash(g[i]?[2,5]:[]);c.moveTo(...this.xy(p[i][0],p[i][2]));const b=p[(i+1)%p.length];c.lineTo(...this.xy(b[0],b[2]));c.stroke();}
  c.setLineDash([]);for(const i of new Set(gates)){c.beginPath();c.fillStyle=i===0?"#57c48c":i===127?"#ef4e48":"#8fbde6";c.arc(...this.xy(p[i][0],p[i][2]),3.4,0,Math.PI*2);c.fill();}
 }
 private xy(x:number,z:number):[number,number]{return [this.base.width/2+x*this.base.width/440,this.base.height/2-z*this.base.height/440];}
 draw(x:number,z:number){const c=this.canvas.getContext("2d")!;c.clearRect(0,0,this.canvas.width,this.canvas.height);c.drawImage(this.base,0,0);c.fillStyle="#ffcc57";c.beginPath();c.arc(...this.xy(x,z),4.5,0,Math.PI*2);c.fill();}
}
