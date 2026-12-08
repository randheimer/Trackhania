import {storage} from "./storage";
export const liveries=[
 {name:"Factory",body:[.12,.19,.29],stripe:[.78,.09,.075]},
 {name:"Rosso",body:[.72,.035,.035],stripe:[.94,.92,.84]},
 {name:"Silver Arrow",body:[.61,.66,.70],stripe:[.04,.36,.33]},
 {name:"British Green",body:[.045,.30,.15],stripe:[.84,.70,.19]},
 {name:"Papaya",body:[.94,.32,.035],stripe:[.09,.12,.17]},
 {name:"Arctic",body:[.83,.87,.91],stripe:[.10,.37,.74]},
 {name:"Midnight",body:[.035,.04,.055],stripe:[.65,.53,.26]}
] as const;
export function setupLiveries(root:HTMLElement,apply:(i:number)=>void){
 let selected=0;try{const n=Number(storage.getItem("trackhania:livery"));if(Number.isInteger(n)&&liveries[n])selected=n;}catch{}
 const render=()=>{root.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",String(i===selected)));};
 liveries.forEach((v,i)=>{const b=document.createElement("button");b.type="button";b.textContent=v.name;b.className="livery livery-"+i;b.addEventListener("click",()=>{selected=i;apply(i);try{storage.setItem("trackhania:livery",String(i));}catch{}render();});root.append(b);});
 apply(selected);render();
}
