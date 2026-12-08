export const tracks=[
 {name:"Launch Pad",difficulty:"Einsteiger · Gerade und weite Kurve",group:"Weiß",medals:[49,39,29,25]},
 {name:"Rookie Ring",difficulty:"Einsteiger · Stadionkurven",group:"Weiß",medals:[65,51,38,32]},
 {name:"Coastal Sprint",difficulty:"Einsteiger · S-Kurve",group:"Weiß",medals:[60,47,35,30]},
 {name:"Redline",difficulty:"Einsteiger · Schnelle Geraden",group:"Weiß",medals:[63,50,37,31]},
 {name:"Chicane School",difficulty:"Einsteiger · Bremszonen",group:"Weiß",medals:[68,54,40,34]},
 {name:"Dust Run",difficulty:"Erde · Drift",group:"Grün",medals:[71,57,42,36]},
 {name:"Apex Alley",difficulty:"Technik · Enge Kurven",group:"Grün",medals:[77,61,45,38]},
 {name:"Turbo Mile",difficulty:"Turbo · Vollgas",group:"Grün",medals:[65,51,38,32]},
 {name:"Crest Rider",difficulty:"Hügel · Schnelle Kuppen",group:"Grün",medals:[73,58,43,37]},
 {name:"Switchback",difficulty:"Technik · Kehren",group:"Grün",medals:[83,66,49,42]},
 {name:"Ice Breaker",difficulty:"Eis · Geringe Haftung",group:"Blau",medals:[83,66,49,42]},
 {name:"Skyline",difficulty:"Hochstrecke · Anstieg und Abfahrt",group:"Blau",medals:[78,62,46,39]},
 {name:"Launch Control",difficulty:"Sprung · Turbo-Rampe",group:"Blau",medals:[73,58,43,37]},
 {name:"Dirt Devil",difficulty:"Erde · Doppelkehre",group:"Blau",medals:[92,73,54,46]},
 {name:"Night Shift",difficulty:"Technik · Schnelle Wechsel",group:"Blau",medals:[85,68,50,43]},
 {name:"Airborne",difficulty:"Sprung · Flugphase",group:"Rot",medals:[83,66,49,42]},
 {name:"Glacier Pass",difficulty:"Eis · Höhenwechsel",group:"Rot",medals:[95,76,56,48]},
 {name:"Double Take",difficulty:"Sprünge · Zwei Rampen",group:"Rot",medals:[95,76,56,48]},
 {name:"Precision",difficulty:"Technik · Schikanen",group:"Rot",medals:[99,78,58,49]},
 {name:"High Voltage",difficulty:"Turbo · Kuppen",group:"Rot",medals:[82,65,48,41]},
 {name:"Black Diamond",difficulty:"Experte · Eis und Erde",group:"Schwarz",medals:[114,90,67,57]},
 {name:"Overdrive",difficulty:"Experte · Doppelsprung",group:"Schwarz",medals:[94,74,55,47]},
 {name:"Altitude",difficulty:"Experte · Hochstrecke",group:"Schwarz",medals:[111,88,65,55]},
 {name:"Gravity Rush",difficulty:"Experte · Rampe und Eis",group:"Schwarz",medals:[102,81,60,51]},
 {name:"Grand Finale",difficulty:"Experte · Alles kombiniert",group:"Schwarz",medals:[122,97,72,61]},
] as const;
export const CUSTOM=255;
export const medalNames=["Bronze","Silber","Gold","Autor"] as const;
export function medalFor(map:number,ticks:number):string{
 if(!ticks||!tracks[map])return "–";
 const times=tracks[map].medals;
 for(let i=3;i>=0;i--)if(ticks<=times[i]*120)return medalNames[i];
 return "–";
}
