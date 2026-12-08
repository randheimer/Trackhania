import {storage} from "./storage";
import {trackPicker} from "./track-picker";
import {tracks,medalFor} from "./tracks";
import {loadRecord} from "./replay";
import type {Vec} from "./math";
type Page="home"|"solo"|"online"|"records";
type Hooks={choose:(i:number)=>void;resume:()=>void;editor:()=>void;settings:()=>void;join:(room:string,name:string,map:number,spectator:boolean,existingOnly?:boolean)=>Promise<boolean>;leave:()=>void;ready:()=>void;start:()=>void;setMap:(i:number)=>void;returnLobby:()=>void;watch:(i:number)=>void;preview:(i:number)=>Promise<ImageData>};
type Preview={points:Vec[];gaps:boolean[];gates?:number[]};
const q=<T extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<T>(s)!;
const svgNS="http://www.w3.org/2000/svg";
function preview(p:Preview){
 const svg=document.createElementNS(svgNS,"svg");svg.setAttribute("viewBox","0 0 300 160");svg.setAttribute("aria-hidden","true");
 const minX=Math.min(...p.points.map(v=>v[0])),maxX=Math.max(...p.points.map(v=>v[0])),minZ=Math.min(...p.points.map(v=>v[2])),maxZ=Math.max(...p.points.map(v=>v[2]));
 const scale=Math.min(250/Math.max(1,maxX-minX),125/Math.max(1,maxZ-minZ));
 const pos=(v:Vec)=>[150+(v[0]-(minX+maxX)/2)*scale,80-(v[2]-(minZ+maxZ)/2)*scale];
 const line=(d:string,c:string,w:string,dash="")=>{const el=document.createElementNS(svgNS,"path");el.setAttribute("d",d);el.setAttribute("fill","none");el.setAttribute("stroke",c);el.setAttribute("stroke-width",w);el.setAttribute("stroke-linecap","round");el.setAttribute("stroke-linejoin","round");if(dash)el.setAttribute("stroke-dasharray",dash);svg.append(el);};
 const d=p.points.map((v,i)=>(i?"L":"M")+pos(v).join(",")).join(" ");
 line(d,"#101a23","12");line(d,"#e1e6e9","5");
 for(let i=0;i<p.gaps.length-1;i++)if(p.gaps[i])line("M"+pos(p.points[i]).join(",")+" L"+pos(p.points[i+1]).join(","),"#e4ad43","5","3 4");
 for(const [j,i] of (p.gates??[0,48,64,112,127]).entries()){const c=j===0?"#58ca97":j===4?"#ed6358":"#76bded";const el=document.createElementNS(svgNS,"circle");const [x,y]=pos(p.points[i]);el.setAttribute("cx",String(x));el.setAttribute("cy",String(y));el.setAttribute("r","4");el.setAttribute("fill",c);svg.append(el);}
 return svg;
}
function time(t:number){const ms=Math.floor(t*1000/120);return Math.floor(ms/60000).toString().padStart(2,"0")+":"+Math.floor(ms/1000%60).toString().padStart(2,"0")+"."+String(ms%1000).padStart(3,"0");}
export function setupMenu(previews:Preview[],h:Hooks){
 const root=q("#main-menu"),grid=q("#course-grid"),recordGrid=q("#record-grid"),hero=q("#featured-map");
 let page:Page="home",selected=0,tier="Alle",series="all",started=false,online=false,waiting=false;
 const room=q<HTMLInputElement>("#room-code"),name=q<HTMLInputElement>("#player-name"),onlineMap=q<HTMLSelectElement>("#online-track");
 let portalEnabled=false,portalName="";
 const nameLabel=name.closest("label")!;
 const portalLabel=document.createElement("p");portalLabel.hidden=true;nameLabel.after(portalLabel);
 async function loadPortal(){
  try{
   const response=await fetch("/api/portal/identity",{cache:"no-store"});
   const data=await response.json() as {enabled:boolean;name?:string};
   portalEnabled=data.enabled===true;portalName=response.ok&&portalEnabled&&typeof data.name==="string"?data.name:"";
   nameLabel.hidden=portalEnabled;name.disabled=portalEnabled;
   portalLabel.hidden=!portalEnabled;portalLabel.textContent=portalName?"Du spielst als "+portalName:"Portal-Sitzung derzeit nicht erreichbar.";
  }catch{if(portalEnabled){portalName="";portalLabel.textContent="Portal-Sitzung derzeit nicht erreichbar.";}}
 }
 const initialPortal=loadPortal();
 try{name.value=storage.getItem("trackhania:player")??"";}catch{}
 tracks.forEach((t,i)=>onlineMap.add(new Option(String(i+1).padStart(2,"0")+" · "+t.name,String(i))));
 const onlinePicker=trackPicker(onlineMap);
 const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const host=entry.target as HTMLElement;observer.unobserve(host);const i=Number(host.dataset.previewId);void h.preview(i).then(image=>{if(!host.isConnected||host.dataset.previewId!==String(i))return;const c=document.createElement("canvas");c.width=image.width;c.height=image.height;c.className="render-preview";c.setAttribute("aria-label","3D-Streckenvorschau");c.getContext("2d")?.putImageData(image,0,0);host.querySelector("svg")?.replaceWith(c);}).catch(()=>{});}});
 const showPreview=(host:HTMLElement,i:number)=>{host.dataset.previewId=String(i);host.append(preview(previews[i]));observer.observe(host);};
 const lbMap=q<HTMLSelectElement>("#leaderboard-map"),lbGrid=q("#leaderboard-grid");let lbRequest=0;
 tracks.forEach((t,i)=>lbMap.add(new Option(String(i+1).padStart(2,"0")+" · "+t.name,String(i))));
 const leaderboardPicker=trackPicker(lbMap);
 async function loadLeaderboard(){const seq=++lbRequest;lbGrid.textContent="Lade Online-Bestenliste…";try{const res=await fetch("/api/leaderboard?map="+encodeURIComponent(lbMap.value),{cache:"no-store"});if(!res.ok)throw Error("Unavailable");const data=await res.json() as {records:{name:string;ms:number}[]};if(seq!==lbRequest)return;lbGrid.replaceChildren();if(!data.records.length){lbGrid.textContent="Noch keine validierten Online-Zeiten.";return;}data.records.forEach((r,i)=>{const row=document.createElement("div");row.className="record-row";const n=document.createElement("strong"),v=document.createElement("span");n.textContent=String(i+1)+". "+r.name;v.textContent=(r.ms/1000).toFixed(3)+" s";row.append(n,v);lbGrid.append(row);});}catch{if(seq===lbRequest)lbGrid.textContent="Online-Bestenliste nicht erreichbar. Offline-Rekorde bleiben verfügbar.";}}
 lbMap.addEventListener("change",()=>void loadLeaderboard());q("#leaderboard-refresh").addEventListener("click",()=>void loadLeaderboard());
 const refresh=()=>{
  observer.disconnect();
  const t=tracks[selected];hero.replaceChildren();showPreview(hero,selected);
  q("#featured-name").textContent=String(selected+1).padStart(2,"0")+" / "+t.name;
  q("#featured-type").textContent=t.group+" · "+t.difficulty;
  const records=tracks.map((_,i)=>loadRecord(i));
  q("#campaign-count").textContent=records.filter(Boolean).length+" / "+tracks.length+" Strecken";
  q("#resume-tile").hidden=!started||waiting;
  grid.replaceChildren();
  tracks.forEach((track,i)=>{
   if(tier!=="Alle"&&tier!==track.group)return;if(series==="1"&&i>=25||series==="2"&&i<25)return;
   const b=document.createElement("button");b.className="course-card";b.type="button";b.dataset.tier=track.group;
   const top=document.createElement("div");top.className="course-preview";showPreview(top,i);
   const index=document.createElement("span");index.className="course-index";index.textContent=String(i+1).padStart(2,"0");top.append(index);
   const desc=document.createElement("div");desc.className="course-desc";const title=document.createElement("strong");title.textContent=track.name;const meta=document.createElement("small");meta.textContent=track.difficulty;
   const pb=document.createElement("span");pb.className="course-pb";pb.textContent=records[i]?time(records[i]!.ticks)+" · "+medalFor(i,records[i]!.ticks):"Noch keine Zeit";
   desc.append(title,meta,pb);b.append(top,desc);b.addEventListener("click",()=>{selected=i;started=true;h.leave();h.choose(i);hide();});grid.append(b);
  });
  recordGrid.replaceChildren();
  tracks.forEach((t,i)=>{const r=records[i];if(!r)return;const row=document.createElement("div");row.className="record-row";const n=document.createElement("strong"),v=document.createElement("span");n.textContent=String(i+1).padStart(2,"0")+"  "+t.name;v.textContent=time(r.ticks)+"  /  "+medalFor(i,r.ticks);row.append(n,v);if(r.samples.length){const b=document.createElement("button");b.type="button";b.textContent="Replay ansehen";b.onclick=()=>{h.leave();h.watch(i);hide();};row.append(b);}recordGrid.append(row);});
  if(!recordGrid.children.length){const p=document.createElement("p");p.textContent="Noch keine abgeschlossene Strecke.";recordGrid.append(p);}
 };
 const showPage=(p:Page)=>{onlinePicker.close();leaderboardPicker.close();page=p;root.dataset.page=p;root.querySelectorAll<HTMLElement>("[data-menu-page]").forEach(v=>v.hidden=v.dataset.menuPage!==p);root.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach(b=>b.setAttribute("aria-current",String(b.dataset.nav===p)));refresh();if(p==="records")void loadLeaderboard();};
 function show(){root.hidden=false;document.body.classList.add("menu-open");showPage("home");}
 function hide(){observer.disconnect();root.hidden=true;document.body.classList.remove("menu-open");}
 root.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.nav as Page)));
 root.querySelectorAll<HTMLButtonElement>("[data-tier]").forEach(b=>b.addEventListener("click",()=>{tier=b.dataset.tier!;root.querySelectorAll<HTMLButtonElement>(".tier-button").forEach(v=>v.setAttribute("aria-pressed",String(v===b)));refresh();}));
 q<HTMLSelectElement>("#campaign-series").addEventListener("change",()=>{series=q<HTMLSelectElement>("#campaign-series").value;refresh();});
 q("#solo-tile").addEventListener("click",()=>showPage("solo"));
 q("#online-tile").addEventListener("click",()=>showPage("online"));
 q("#record-tile").addEventListener("click",()=>showPage("records"));
 q("#editor-tile").addEventListener("click",h.editor);
 q("#settings-tile").addEventListener("click",h.settings);
 q("#featured-play").addEventListener("click",()=>{started=true;h.leave();h.choose(selected);hide();});
 q("#resume-tile").addEventListener("click",()=>{h.resume();hide();});
 q("#join-room").addEventListener("click",async()=>{const button=q<HTMLButtonElement>("#join-room");if(button.disabled)return;button.disabled=true;try{await initialPortal;await loadPortal();}finally{button.disabled=false;}if(portalEnabled&&!portalName){q("#online-status").textContent="Portal-Sitzung derzeit nicht erreichbar.";return;}const player=portalEnabled?portalName:name.value.trim();if(!player||!/^[A-Za-z0-9_-]{1,16}$/.test(room.value.trim())){q("#online-status").textContent="Name und Raumcode (1–16 Zeichen, A–Z, 0–9, _ oder -) eingeben.";return;}if(!portalEnabled)try{storage.setItem("trackhania:player",player);}catch{}q("#online-status").textContent="Verbinde…";h.join(room.value.trim().toUpperCase(),player,Number(onlineMap.value),q<HTMLInputElement>("#spectator-mode").checked);});
 async function joinInvitation(code:string):Promise<boolean>{
  const target=code.trim().toUpperCase();
  if(!/^[A-Z0-9_-]{1,16}$/.test(target))return false;
  root.hidden=false;document.body.classList.add("menu-open");showPage("online");
  await initialPortal;await loadPortal();
  if(!portalEnabled||!portalName){q("#online-status").textContent="Einladungen benötigen eine erreichbare Portal-Sitzung.";return false;}
  room.value=target;q("#online-status").textContent="Einladung: Verbinde mit "+target+".";
  return h.join(target,portalName,Number(onlineMap.value),false,true);
 }
 q("#leave-room").addEventListener("click",h.leave);
 q("#return-room").addEventListener("click",h.returnLobby);q("#ready-room").addEventListener("click",h.ready);q("#start-room").addEventListener("click",h.start);onlineMap.addEventListener("change",()=>{if(online)h.setMap(Number(onlineMap.value));});
 show();
 return {show,hide,joinInvitation,setReconnecting(active:boolean){waiting=active;q("#resume-tile").hidden=!started||waiting;q<HTMLButtonElement>("#join-room").disabled=active;q("#leave-room").hidden=!active&&!online;if(active){q("#room-actions").hidden=true;q("#return-room").hidden=true;}},showRecords(){root.hidden=false;document.body.classList.add("menu-open");showPage("records");},showOnline(){root.hidden=false;document.body.classList.add("menu-open");showPage("online");},setLobby(s:{connected:boolean;host:boolean;spectator:boolean;ready:boolean;running:boolean;allReady:boolean;map:number;players:string[]}){waiting=!s.connected||!s.running;q("#resume-tile").hidden=!started||waiting;q("#room-actions").hidden=!s.connected||s.running||s.spectator;q("#return-room").hidden=!s.connected||!s.running||!s.host;q<HTMLButtonElement>("#ready-room").textContent=s.ready?"Nicht bereit":"Bereit";q<HTMLButtonElement>("#start-room").hidden=!s.host;q<HTMLButtonElement>("#start-room").disabled=!s.allReady;onlineMap.disabled=s.connected&&(!s.host||s.running);if(s.connected)onlineMap.value=String(s.map);onlinePicker.sync();q("#room-players").replaceChildren(...s.players.map(p=>{const el=document.createElement("li");el.textContent=p;return el;}));q<HTMLButtonElement>("#join-room").disabled=s.connected;},isOpen:()=>!root.hidden,setSelected(i:number){if(tracks[i])selected=i;},markStarted(){started=true;},setOnline(status:string,players:string[],connected:boolean){online=connected;q("#online-status").textContent=status;q("#room-players").replaceChildren(...players.map(p=>{const el=document.createElement("li");el.textContent=p;return el;}));q<HTMLButtonElement>("#leave-room").hidden=!online;if(!online){waiting=false;q("#return-room").hidden=true;q("#room-actions").hidden=true;onlineMap.disabled=false;onlinePicker.sync();q<HTMLButtonElement>("#join-room").disabled=false;}},page:()=>page};
}
