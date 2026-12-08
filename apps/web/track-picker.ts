export function trackPicker(select:HTMLSelectElement){
 const root=document.createElement("div");root.className="track-picker";
 const trigger=document.createElement("button");trigger.type="button";trigger.className="track-picker-trigger";
 const value=document.createElement("span");value.id=select.id+"-value";
 const caret=document.createElement("span");caret.className="track-picker-caret";caret.setAttribute("aria-hidden","true");trigger.append(value,caret);
 const list=document.createElement("div");list.id=select.id+"-list";list.className="track-picker-list";list.setAttribute("role","listbox");list.hidden=true;
 const label=select.getAttribute("aria-labelledby")!;
 trigger.setAttribute("role","combobox");trigger.setAttribute("aria-labelledby",label+" "+value.id);trigger.setAttribute("aria-controls",list.id);
 trigger.setAttribute("aria-expanded","false");trigger.setAttribute("aria-haspopup","listbox");list.setAttribute("aria-labelledby",label);
 root.append(trigger,list);select.after(root);
 const options=Array.from(select.options,(o,i)=>{
  const item=document.createElement("div");item.id=list.id+"-"+i;item.className="track-picker-option";
  item.textContent=o.text;item.setAttribute("role","option");item.onclick=()=>choose(i);list.append(item);return item;
 });
 let open=false,index=select.selectedIndex,typed="",typedAt=0;
 function render(){value.textContent=select.selectedOptions[0]?.text??"Strecke wählen";trigger.disabled=select.disabled;options.forEach((v,i)=>{v.setAttribute("aria-selected",String(i===select.selectedIndex));v.toggleAttribute("data-active",open&&i===index);});}
 function close(){open=false;typed="";list.hidden=true;trigger.setAttribute("aria-expanded","false");trigger.removeAttribute("aria-activedescendant");render();}
 function active(i:number){index=Math.max(0,Math.min(options.length-1,i));render();if(i===index&&options[index]){trigger.setAttribute("aria-activedescendant",options[index].id);options[index].scrollIntoView({block:"nearest"});}}
 function show(){if(trigger.disabled||!options.length)return;open=true;list.hidden=false;trigger.setAttribute("aria-expanded","true");active(Math.max(0,select.selectedIndex));}
 function choose(i:number){if(trigger.disabled||!options[i])return;const changed=i!==select.selectedIndex;select.selectedIndex=i;close();if(changed)select.dispatchEvent(new Event("change",{bubbles:true}));trigger.focus({preventScroll:true});}
 trigger.onclick=()=>open?close():show();
 trigger.addEventListener("keydown",event=>{
  const k=event.key;
  if(k==="Tab"){close();return;}
  if(k==="Escape"&&!open)return;
  if(["ArrowDown","ArrowUp","Home","End","Enter"," ","Escape"].includes(k)){
   event.preventDefault();event.stopPropagation();
   if(k==="Escape"){close();return;}
   if(k==="Enter"||k===" "){if(open)choose(index);else show();return;}
   if(!open)show();
   active(k==="Home"?0:k==="End"?options.length-1:Math.max(0,Math.min(options.length-1,index+(k==="ArrowDown"?1:-1))));
  }else if(k.length===1&&!event.ctrlKey&&!event.altKey&&!event.metaKey){
   event.preventDefault();event.stopPropagation();if(!open)show();
   const now=performance.now(),char=k.toLocaleLowerCase();typed=now-typedAt<650?typed+char:char;typedAt=now;
   const letters=options.map(v=>(v.textContent??"").replace(/^\d+\s+[^\p{L}\p{N}]+\s*/u,"").toLocaleLowerCase());
   let found=letters.findIndex(t=>t.startsWith(typed));if(found<0&&typed!==char){typed=char;found=letters.findIndex(t=>t.startsWith(typed));}if(found>=0)active(found);
  }
 });
 root.addEventListener("focusout",event=>{if(event.relatedTarget&&!root.contains(event.relatedTarget as Node))close();});
 document.addEventListener("pointerdown",event=>{if(open&&!root.contains(event.target as Node))close();});
 select.addEventListener("change",render);render();
 return {close,sync(){if(select.disabled&&open)close();else render();}};
}