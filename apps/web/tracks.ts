export const tracks=[
 {name:"First Gear",difficulty:"Einfach",medals:[52,40,32,27]},
 {name:"Apex Run",difficulty:"Mittel · Erde",medals:[65,50,42,35]},
 {name:"Ice Circuit",difficulty:"Schwer · Eis",medals:[80,65,52,44]},
 {name:"Full Throttle",difficulty:"Mittel · Turbo",medals:[65,50,40,32]},
 {name:"Mixed Mayhem",difficulty:"Experte · Mix",medals:[100,80,65,55]},
] as const;
export const medalNames=["Bronze","Silber","Gold","Autor"] as const;
export function medalFor(map:number,ticks:number):string{
 if(!ticks)return "–";
 const times=tracks[map].medals;
 for(let i=3;i>=0;i--)if(ticks<=times[i]*120)return medalNames[i];
 return "–";
}
