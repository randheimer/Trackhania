// Run from the Trackhania worktree after bun run build:
 // bun scripts/test-portal.ts <absolute-path-to-portal-preview>
import assert from "node:assert/strict";
import {resolve,join} from "node:path";
import {tmpdir} from "node:os";
import {unlink} from "node:fs/promises";
const portalDir=process.argv[2];if(!portalDir)throw Error("Supply portal-preview directory");
const token=crypto.randomUUID()+crypto.randomUUID();
const db=join(tmpdir(),"trackhania-portal-"+crypto.randomUUID()+".sqlite");
function freePort(){const s=Bun.serve({hostname:"127.0.0.1",port:0,fetch:()=>new Response()});const port=s.port!;s.stop();return port;}
const authPort=freePort(),racePort=freePort(),standalonePort=freePort();
const auth="http://127.0.0.1:"+authPort,race="http://127.0.0.1:"+racePort,standalone="http://127.0.0.1:"+standalonePort;
const processes:ReturnType<typeof Bun.spawn>[]=[];
function start(script:string,cwd:string,env:Record<string,string>){
 processes.push(Bun.spawn([process.execPath,script],{cwd,env:{...process.env,...env},stdout:"inherit",stderr:"inherit"}));
}
async function ready(url:string){
 for(let attempt=0;attempt<80;attempt++){try{await fetch(url);return;}catch{await Bun.sleep(125);}}
 throw Error("Not reachable: "+url);
}
async function browserSmoke(executable:string,url:string){
 const cdpPort=freePort(),profile=join(tmpdir(),"trackhania-browser-"+crypto.randomUUID());
 const child=Bun.spawn([executable,"--headless=new","--no-first-run","--disable-background-networking","--allow-pre-commit-input","--remote-debugging-port="+cdpPort,"--user-data-dir="+profile,"--enable-unsafe-webgpu","--ignore-gpu-blocklist","about:blank"],{stdout:"ignore",stderr:"ignore"});
 try{
  const cdp="http://127.0.0.1:"+cdpPort+"/json/list";
  await ready(cdp);
  const tabs=await (await fetch(cdp)).json() as {type:string;webSocketDebuggerUrl:string}[];
  const ws=new WebSocket(tabs.find(v=>v.type==="page")!.webSocketDebuggerUrl);
  await new Promise<void>((pass,fail)=>{ws.onopen=()=>pass();ws.onerror=fail;});
  let id=0;const waiting=new Map<number,(reply:any)=>void>();
  ws.onmessage=e=>{const message=JSON.parse(String(e.data));waiting.get(message.id)?.(message);};
  function cdpCall(method:string,params:unknown):Promise<any>{
   return new Promise((pass,fail)=>{
    const seq=++id;
    const timer=setTimeout(()=>{waiting.delete(seq);fail(Error("CDP timed out: "+method));},4000);
    waiting.set(seq,message=>{waiting.delete(seq);clearTimeout(timer);message.error?fail(Error(JSON.stringify(message.error))):pass(message.result);});
    ws.send(JSON.stringify({id:seq,method,params}));
   });
  }
  await cdpCall("Emulation.setFocusEmulationEnabled",{enabled:true});await cdpCall("Page.navigate",{url});
  let state:any;
  for(let i=0;i<60;i++){
   state=(await cdpCall("Runtime.evaluate",{expression:'({room:window.gridGame?.currentRoom(),game:window.gridGame?.game,search:location.search,status:document.querySelector("#online-status")?.textContent,error:document.querySelector("#message")?.textContent})',returnByValue:true})).result.value;
   if(state?.room==="SMOKE1")break;
   await Bun.sleep(200);
  }

  assert.equal(state?.game,"trackhania",JSON.stringify(state));
  assert.equal(state?.room,"SMOKE1",JSON.stringify(state));
  assert.equal(state?.search,"",JSON.stringify(state));
  console.log("OK (Chromium): query consumed, bridge registered, and browser joined existing Trackhania lobby.");
 const evaluate=async(expression:string)=>(await cdpCall("Runtime.evaluate",{expression,returnByValue:true})).result.value;
 const key=async(code:string,key:string,type:string)=>cdpCall("Input.dispatchKeyEvent",{type,code,key});
 const press=async(code:string,keyName=code)=>{await key(code,keyName,"rawKeyDown");await key(code,keyName,"keyUp");};
 async function rect(selector:string){return evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);}
 assert.equal(await evaluate('document.querySelectorAll("#online-track-list [role=option]").length'),50);
 assert.equal(await evaluate('document.querySelector("#online-track").getClientRects().length'),0);
 await evaluate('document.querySelector("#leave-room").click();document.querySelector("#online-track + div button").focus()');
 await press("ArrowDown");await press("End");await press("Enter");
 assert.equal(await evaluate('document.querySelector("#online-track").value'),"49");
 const cb=await rect("#spectator-mode"),label=await rect(".spectator-toggle span");
 assert.ok(cb.x<label.x&&Math.abs(cb.y-label.y)<2);
 await cdpCall("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:cb.x,y:cb.y}]});
 await cdpCall("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 assert.equal(await evaluate('document.querySelector("#spectator-mode").checked'),true);
 await evaluate('document.querySelector("[data-nav=records]").click();document.querySelector("#leaderboard-map + div button").focus()');
 assert.equal(await evaluate('document.querySelectorAll("#leaderboard-map-list [role=option]").length'),50);
 await press("Enter");await press("End");await press("Home");await press("ArrowDown");await press("Enter");
 assert.equal(await evaluate('document.querySelector("#leaderboard-map").value'),"1");
 await evaluate('document.querySelector("#leaderboard-map + div button").click()');
 const opt=await rect("#leaderboard-map-list-2");
 await cdpCall("Input.dispatchMouseEvent",{type:"mousePressed",x:opt.x,y:opt.y,button:"left",clickCount:1});
 await cdpCall("Input.dispatchMouseEvent",{type:"mouseReleased",x:opt.x,y:opt.y,button:"left",clickCount:1});
 assert.equal(await evaluate('document.querySelector("#leaderboard-map").value'),"2");
 await evaluate('document.querySelector("[data-nav=home]").click();document.querySelector("#featured-play").click()');
 await cdpCall("Emulation.setDeviceMetricsOverride",{width:360,height:260,deviceScaleFactor:1,mobile:false});await Bun.sleep(800);await key("ArrowUp","ArrowUp","rawKeyDown");for(let i=0;i<20;i++){await Bun.sleep(130);await key("ArrowUp","ArrowUp","rawKeyDown");}await key("KeyD","d","rawKeyDown");await Bun.sleep(350);
 await key("KeyD","d","keyUp");await key("ArrowUp","ArrowUp","keyUp");
 const speed=await evaluate('Number(document.querySelector("#speed").textContent)');
 const time=await evaluate('document.querySelector("#time").textContent');
 assert.ok(speed>10&&time!=="00:00.000",JSON.stringify({speed,time,state:await evaluate('({visibility:document.visibilityState,focus:document.activeElement?.id,menu:document.querySelector("#main-menu").hidden,status:document.querySelector("#message").textContent})')}));
 ws.close();
 console.log("OK (Chromium): both 50-track pickers, keyboard + pointer, touch spectator alignment and real driving input.",{speed,time});

 }finally{child.kill();await child.exited;}
}
const version=new Bun.CryptoHasher("sha256").update(new Uint8Array(await Bun.file("dist/sim.wasm").arrayBuffer())).digest("hex");
function socket(base:string,cookie?:string,resume?:string,suppliedName?:string,room="SMOKE1",existingOnly=false){
 const headers:Record<string,string>={Origin:base};if(cookie)headers.Cookie=cookie;
 let ws:WebSocket;
 const response=new Promise<any>((pass,fail)=>{
  const timer=setTimeout(()=>{ws.close();fail(Error("WebSocket smoke test timed out"));},5000);
  ws=new WebSocket(base.replace("http:","ws:")+"/race",{headers} as any);
  ws.onopen=()=>ws.send(JSON.stringify({type:"join",room,existingOnly,map:0,protocol:4,version,token:resume,name:suppliedName,guest:crypto.randomUUID()}));
  ws.onmessage=e=>{const message=JSON.parse(String(e.data));if(!["error","joined"].includes(message.type))return;clearTimeout(timer);pass(message);};
  ws.onerror=()=>{clearTimeout(timer);pass({type:"upgrade-rejected"});};
 });
 return {response,stop:()=>ws.close()};
}
try{
 start("server.ts",resolve(portalDir),{HOST:"127.0.0.1",PORT:String(authPort),PORTAL_ORIGIN:auth,PORTAL_DB:db,PORTAL_INTERNAL_TOKEN:token});
 start("apps/server/server.ts",process.cwd(),{HOST:"127.0.0.1",PORT:String(racePort),PORTAL_ORIGIN:auth,PORTAL_INTERNAL_TOKEN:token});
 start("apps/server/server.ts",process.cwd(),{HOST:"127.0.0.1",PORT:String(standalonePort),PORTAL_INTERNAL_TOKEN:""});
 await Promise.all([ready(auth),ready(race),ready(standalone)]);
 const portalRoute=race+"/api/portal/identity";
 assert.deepEqual(await (await fetch(standalone+"/api/portal/identity")).json(),{enabled:false});
 const local=socket(standalone,undefined,undefined,"Lokaler Fahrer");
 assert.equal((await local.response).peers[0].name,"Lokaler Fahrer");local.stop();
 const noCookie=socket(race,undefined,undefined,"Fake");assert.equal((await noCookie.response).type,"upgrade-rejected");
 const mint=await fetch(portalRoute);
 assert.equal(mint.status,200);
 const guestCookie=mint.headers.getSetCookie()[0].split(";",1)[0];
 const guest=await mint.json() as {name:string;kind:string};
 assert.equal(guest.kind,"guest");
 assert.deepEqual(await (await fetch(portalRoute,{headers:{Cookie:guestCookie}})).json(),guest);
 const first=socket(race,guestCookie,undefined,"Gefälschter Name");
 const joined=await first.response;assert.equal(joined.type,"joined");
 assert.equal(joined.peers[0].name,guest.name);
 first.stop();await Bun.sleep(150);
 const register=await fetch(auth+"/api/auth/register",{method:"POST",headers:{Origin:auth,"Content-Type":"application/json"},body:JSON.stringify({username:"Rennkonto",password:crypto.randomUUID()})});
 assert.ok(register.ok,await register.text());
 const accountCookie=register.headers.getSetCookie()[0].split(";",1)[0];
 const impostor=socket(race,accountCookie,joined.token);
 assert.equal((await impostor.response).type,"error");impostor.stop();
 const retry=socket(race,guestCookie,joined.token);
 const resumed=await retry.response;assert.equal(resumed.resumed,true);assert.equal(resumed.id,joined.id);retry.stop();
 const missing=socket(race,accountCookie,undefined,undefined,"MISSING",true);
 const rejected=await missing.response;assert.equal(rejected.type,"error");assert.match(rejected.message,/nicht mehr/);missing.stop();
 const account=socket(race,accountCookie,undefined,undefined,"SMOKE1",true);const authenticated=await account.response;
 assert.equal(authenticated.type,"joined");
 assert.equal(authenticated.peers.find((p:any)=>p.id===authenticated.id).name,"Rennkonto");
 if(process.argv[3])await browserSmoke(process.argv[3],race+"/?portalRoom=SMOKE1"); account.stop();
 console.log("OK: standalone, rejection without cookie, direct guest bootstrap, stable display name, spoof blocked, reconnect identity binding, account entry without supplied name, accepted invitation into an existing lobby, and nonexistent invitation rejection.");
}finally{
 for(const child of processes)child.kill();
 await Promise.all(processes.map(child=>child.exited));
 for(const suffix of ["","-wal","-shm"])await unlink(db+suffix).catch(()=>{});
}