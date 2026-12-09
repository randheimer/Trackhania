import {storage} from "./storage";
const defaults={gas:["KeyW","ArrowUp"],brake:["KeyS","ArrowDown","Space"],left:["KeyA","ArrowLeft"],right:["KeyD","ArrowRight"],restart:["KeyR"],checkpoint:["Backspace"],camera:["KeyC"]};
type Action=keyof typeof defaults;
const labels:Record<Action,string>={gas:"Beschleunigen",brake:"Bremse / Rückwärts",left:"Links",right:"Rechts",restart:"Neustart",checkpoint:"Checkpoint",camera:"Kamera"};
const actions=Object.keys(defaults) as Action[];
const valid=(s:string)=>/^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Backspace|Enter|Shift(Left|Right)|Control(Left|Right)|Numpad[0-9])$/.test(s);
const label=(s:string)=>s.replace(/^Key/,"").replace(/^Digit/,"").replace("ArrowUp","↑").replace("ArrowDown","↓").replace("ArrowLeft","←").replace("ArrowRight","→").replace("Space","Leertaste");
export class Controls{
 private keys:Record<Action,string[]>=structuredClone(defaults);
 private deadzone=.12;private pending?:Action;
 private pad={gas:7,brake:6,axis:0};
 constructor(private root:HTMLElement){
  try{const saved=JSON.parse(storage.getItem("trackhania:controls:v1")??"null");if(saved){
   const all=actions.flatMap(a=>Array.isArray(saved.keys?.[a])?saved.keys[a]:[]);
   if(actions.every(a=>Array.isArray(saved.keys?.[a])&&saved.keys[a].length>=1&&saved.keys[a].length<=3&&saved.keys[a].every((v:unknown)=>typeof v==="string"&&valid(v)))&&new Set(all).size===all.length)this.keys=saved.keys;
   if(Number.isFinite(saved.deadzone))this.deadzone=Math.max(0,Math.min(.4,saved.deadzone));
   if([0,2,4,6,7].includes(saved.pad?.gas)&&[1,3,5,6,7].includes(saved.pad?.brake)&&saved.pad.gas!==saved.pad.brake&&[0,2].includes(saved.pad.axis))this.pad=saved.pad;
  }}catch{}
  this.render();
 }
 private save(){try{storage.setItem("trackhania:controls:v1",JSON.stringify({keys:this.keys,deadzone:this.deadzone,pad:this.pad}));}catch{}}
 cancel(){if(this.pending){this.pending=undefined;this.render();}}
 capture(e:KeyboardEvent){if(!this.pending)return false;e.preventDefault();e.stopImmediatePropagation();if(e.code==="Escape"){this.cancel();return true;}const status=this.root.querySelector<HTMLElement>(".bind-status")!;
  if(!valid(e.code)){status.textContent="Diese Taste ist nicht verfügbar.";return true;}
  if(actions.some(a=>a!==this.pending&&this.keys[a].includes(e.code))){status.textContent="Taste bereits belegt.";return true;}
  this.keys[this.pending]=[e.code];this.pending=undefined;this.save();this.render();return true;
 }
 matches(a:Action,code:string){return this.keys[a].includes(code);}
 accepts(code:string){return actions.some(a=>this.matches(a,code));}
 down(a:Action,held:Set<string>){return this.keys[a].some(k=>held.has(k));}
 input(held:Set<string>,pad:Gamepad|null|undefined){const a=pad?.axes[this.pad.axis]??0;const axis=Math.abs(a)>this.deadzone?Math.sign(a)*(Math.abs(a)-this.deadzone)/(1-this.deadzone):0;return {gas:Math.max(Number(this.down("gas",held)),pad?.buttons[this.pad.gas]?.value??0),brake:Math.max(Number(this.down("brake",held)),pad?.buttons[this.pad.brake]?.value??0),steer:Math.max(-1,Math.min(1,Number(this.down("left",held))-Number(this.down("right",held))-axis))};}
 private render(){
  this.root.replaceChildren();
  for(const a of actions){const row=document.createElement("div");row.className="bind-row";const title=document.createElement("span");title.textContent=labels[a];const b=document.createElement("button");b.type="button";b.textContent=this.pending===a?"Taste drücken…":this.keys[a].map(label).join(" / ");b.addEventListener("click",()=>{this.pending=a;this.render();});row.append(title,b);this.root.append(row);}
  const status=document.createElement("p");status.className="bind-status";status.setAttribute("role","status");status.textContent=this.pending?"ESC bricht die Belegung ab.":"ESC bleibt für das Menü reserviert.";this.root.append(status);
  const row=document.createElement("label");row.className="setting";const text=document.createElement("span");text.textContent="Gamepad-Totzone";const range=document.createElement("input");range.type="range";range.min="0";range.max=".4";range.step=".01";range.value=String(this.deadzone);range.addEventListener("input",()=>{this.deadzone=Number(range.value);this.save();});row.append(text,range);this.root.append(row);
  const options={gas:[7,0,2,4,6],brake:[6,1,3,5,7],axis:[0,2]};
  for(const key of ["gas","brake","axis"] as const){const row=document.createElement("label");row.className="setting";row.textContent=key==="gas"?"Gamepad Gas":key==="brake"?"Gamepad Bremse":"Gamepad Lenkstick";const select=document.createElement("select");for(const v of options[key])select.add(new Option(key==="axis"?(v===0?"Links":"Rechts"):"Taste "+v,String(v)));select.value=String(this.pad[key]);select.addEventListener("change",()=>{const v=Number(select.value);if((key==="gas"&&v===this.pad.brake)||(key==="brake"&&v===this.pad.gas)){select.value=String(this.pad[key]);status.textContent="Gamepad-Taste bereits belegt.";return;}this.pad[key]=v;this.save();});row.append(select);this.root.append(row);}
  const reset=document.createElement("button");reset.type="button";reset.textContent="Standardbelegung wiederherstellen";reset.addEventListener("click",()=>{this.keys=structuredClone(defaults);this.pad={gas:7,brake:6,axis:0};this.deadzone=.12;this.pending=undefined;this.save();this.render();});this.root.append(reset);
 }
}
