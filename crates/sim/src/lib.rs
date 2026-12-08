mod campaign;
use campaign::{COURSES,COUNT,CUSTOM};
use std::cell::RefCell;
const N:usize=128;
const DT:f32=1./120.;
const WIDTH:f32=8.;
const GATES:[usize;4]=[0,48,64,112];
const RAIL_OFFSET:f32=8.65;
const CAR_RADIUS:f32=1.28;
const WHEEL_XZ:[(f32,f32);4]=[(-.99,1.28),(-.99,-1.34),(.99,1.28),(.99,-1.34)];
#[derive(Clone,Copy,Default)]
struct V{x:f32,z:f32}
impl V {
 fn new(x:f32,z:f32)->Self{Self{x,z}}
 fn add(self,b:Self)->Self{Self::new(self.x+b.x,self.z+b.z)}
 fn sub(self,b:Self)->Self{Self::new(self.x-b.x,self.z-b.z)}
 fn mul(self,k:f32)->Self{Self::new(self.x*k,self.z*k)}
 fn dot(self,b:Self)->f32{self.x*b.x+self.z*b.z}
 fn len(self)->f32{self.dot(self).sqrt()}
 fn unit(self)->Self{self.mul(1./self.len().max(0.00001))}
}
fn course(map:u32)->[V;N]{
 let p=COURSES[map.min(COUNT-1) as usize].points;
 let get=|i:usize|V::new(p[i].0,p[i].1);
 let mut dense=Vec::with_capacity(p.len()*32);
 // Catmull-Rom with repeated endpoint; resample by distance for consistent checkpoint placement.
 for i in 0..p.len()-1 {
  let a=get(i.saturating_sub(1));let b=get(i);let c=get(i+1);let d=get((i+2).min(p.len()-1));
  for j in 0..32 {
   let t=j as f32/32.;let t2=t*t;let t3=t2*t;
   dense.push(b.mul(2.).add(c.sub(a).mul(t)).add(a.mul(2.).sub(b.mul(5.)).add(c.mul(4.)).sub(d).mul(t2)).add(b.mul(3.).sub(a).sub(c.mul(3.)).add(d).mul(t3)).mul(0.5));
  }
 }
 dense.push(get(p.len()-1));
 let mut lengths=vec![0.];for i in 1..dense.len(){lengths.push(lengths[i-1]+dense[i].sub(dense[i-1]).len());}
 let len=*lengths.last().unwrap();let mut j=0;
 std::array::from_fn(|i|{let s=len*i as f32/(N-1) as f32;while j+2<lengths.len()&&lengths[j+1]<s{j+=1}
  let t=(s-lengths[j])/(lengths[j+1]-lengths[j]).max(0.0001);
  dense[j].add(dense[j+1].sub(dense[j]).mul(t.clamp(0.,1.)))
 })
}
fn surface(map:u32,i:usize)->u32 {
 if map>=COUNT{return 0}
 match COURSES[map as usize].surface {
  1 if (23..58).contains(&i)||(83..108).contains(&i)=>1,
  2 if (25..57).contains(&i)||(76..108).contains(&i)=>2,
  3 if (10..26).contains(&i)||(64..80).contains(&i)=>3,
  4 if (12..26).contains(&i)||(64..76).contains(&i)=>3,
  4 if (40..57).contains(&i)=>1,
  4 if (92..108).contains(&i)=>2,
  _=>0
 }
}
fn lerp_profile(p:f32,keys:&[(f32,f32)])->f32{
 for w in keys.windows(2){if p<=w[1].0 {let t=((p-w[0].0)/(w[1].0-w[0].0)).clamp(0.,1.);return w[0].1+(w[1].1-w[0].1)*t;}}
 0.
}
fn height(map:u32,p:f32)->f32{
 if map>=COUNT{return 0.}
 match COURSES[map as usize].elevation {
  1=>lerp_profile(p,&[(0.,0.),(18.,0.),(34.,7.),(48.,11.),(63.,11.),(82.,3.),(101.,0.),(127.,0.)]),
  2=>lerp_profile(p,&[(0.,0.),(17.,0.),(31.,7.),(35.,7.),(39.,4.),(52.,4.),(69.,0.),(127.,0.)]),
  3=>lerp_profile(p,&[(0.,0.),(16.,0.),(31.,8.),(35.,8.),(39.,5.),(50.,5.),(62.,0.),(70.,0.),(82.,7.),(86.,7.),(90.,4.),(101.,4.),(114.,0.),(127.,0.)]),
  _=>0.
 }
}
fn gap(map:u32,i:usize)->bool{
 if map>=COUNT{return false}
 match COURSES[map as usize].elevation{2=>(31..35).contains(&i),3=>(31..35).contains(&i)||(82..86).contains(&i),_=>false}
}
fn rail(map:u32,i:usize)->bool{
 map<COUNT && i>=2 && i<125 && !gap(map,i)
}
fn road_edge(points:&[V;N],i:usize,side:f32)->V{
 let d=points[(i+1).min(N-1)].sub(points[i.saturating_sub(1)]).unit();
 points[i].add(V::new(d.z,-d.x).mul(RAIL_OFFSET*side))
}
fn capsule_hit(origin:V,move_by:V,a:V,b:V,r:f32)->Option<(f32,V)>{
 let d=b.sub(a);let len=d.len();if len<0.00001{return None}
 let axis=d.mul(1./len);let normal=V::new(axis.z,-axis.x);
 let local=origin.sub(a);let mut best=1.00001;let mut norm=V::default();
 let along=local.dot(axis).clamp(0.,len);let offset=local.sub(axis.mul(along));
 if offset.len()<r-0.001 && offset.len()>0.0001 && move_by.dot(offset)<0.{return Some((0.,offset.unit()));}
 let v=move_by.dot(normal);let p=local.dot(normal);
 if v.abs()>0.00001{for side in [-1.,1.]{
  let t=(side*r-p)/v;let s=local.add(move_by.mul(t)).dot(axis);
  if t>=0.&&t<=1.&&s>=0.&&s<=len&&v*side<0.&&t<best{best=t;norm=normal.mul(side);}
 }}
 let aa=move_by.dot(move_by);
 if aa>0.000001{for c in [a,b]{
  let q=origin.sub(c);let bb=q.dot(move_by);let cc=q.dot(q)-r*r;let disc=bb*bb-aa*cc;
  if disc>=0.{let t=(-bb-disc.sqrt())/aa;if t>=0.&&t<=1.&&t<best{
   let n=q.add(move_by.mul(t)).unit();if move_by.dot(n)<0.{best=t;norm=n;}
  }}
 }}
 if best<=1.{Some((best,norm))}else{None}
}
fn cross_gate(points:&[V;N],i:usize,old:V,new:V,closed:bool)->Option<f32>{
 let before=if closed{(i+N-1)%N}else{i.saturating_sub(1)};
 let after=if closed{(i+1)%N}else{(i+1).min(N-1)};
 let tangent=points[after].sub(points[before]).unit();
 let a=old.sub(points[i]).dot(tangent);let b=new.sub(points[i]).dot(tangent);
 if a>0.||b<0.||b-a<0.00001{return None}
 let t=(-a/(b-a)).clamp(0.,1.);let hit=old.add(new.sub(old).mul(t));
 let side=V::new(tangent.z,-tangent.x);
 if hit.sub(points[i]).dot(side).abs()>WIDTH{return None}
 Some(t)
}
fn nearest(p:V,points:&[V;N],closed:bool)->(f32,f32){
 let mut best=f32::INFINITY;let mut progress=0.;
 for i in 0..if closed{N}else{N-1}{
  let a=points[i];let d=points[(i+1)%N].sub(a);
  let t=(p.sub(a).dot(d)/d.dot(d).max(0.000001)).clamp(0.,1.);
  let delta=p.sub(a.add(d.mul(t)));let dist=delta.dot(delta);
  if dist<best{best=dist;progress=i as f32+t;}
 }
 (progress,best.sqrt())
}
struct Sim{
 map:u32,points:[V;N],p:V,v:V,yaw:f32,y:f32,vy:f32,pitch:f32,airborne:bool,
 ticks:u32,checkpoint:usize,progress:f32,started:bool,finished:bool,offroad:bool,steer:f32,surface:u32,boost_ticks:u32,impact:f32, suspension:[f32;4], suspension_v:[f32;4],
}
impl Sim{
 fn new()->Self{Self::for_map(0)}
 fn for_map(map:u32)->Self{let map=map.min(COUNT-1);Self::with_points(map,course(map))}
 fn with_points(map:u32,points:[V;N])->Self{
  let d=points[1].sub(points[0]);
  Self{map,points,p:points[0],v:V::default(),yaw:d.x.atan2(d.z),y:height(map,0.),vy:0.,pitch:0.,airborne:false,ticks:0,checkpoint:0,progress:0.,started:false,finished:false,offroad:false,steer:0.,surface:0,boost_ticks:0,impact:0.,suspension:[0.;4],suspension_v:[0.;4]}
 }
 fn closed(&self)->bool{self.map==CUSTOM}
 fn respawn(&mut self){
  let i=if self.closed(){self.checkpoint.min(3)*32}else{GATES[self.checkpoint.min(3)]};self.p=self.points[i];self.v=V::default();
  let d=self.points[(i+1)%N].sub(self.p);
  self.yaw=d.x.atan2(d.z);self.progress=i as f32;self.steer=0.;self.offroad=false;self.surface=surface(self.map,i);self.boost_ticks=0;
  self.y=height(self.map,i as f32);self.vy=0.;self.pitch=0.;self.airborne=false;self.impact=0.;self.suspension=[0.;4];self.suspension_v=[0.;4];
 }
 // Collision against the same finite straight rail segments used by the renderer.
 // Swept disk approximation, not a full rigid-body chassis or general CCD.
 fn rails(&mut self,old:V){
  if self.closed(){return}
  let mut origin=old;let mut movement=self.p.sub(old);
  for _ in 0..4{
   let mut best=1.00001;let mut normal=V::default();
   for i in 0..N-1{
    if !rail(self.map,i){continue}
    // Broad-phase bound, including all possible movement during this tick.
    if self.points[i].sub(origin).len()>movement.len()+30.{continue}
    for side in [-1.,1.]{
     let a=road_edge(&self.points,i,side);let b=road_edge(&self.points,i+1,side);
     if let Some((t,n))=capsule_hit(origin,movement,a,b,CAR_RADIUS){
      if t>=best{continue}
      let hit=origin.add(movement.mul(t));let d=b.sub(a);let along=hit.sub(a).dot(d)/d.dot(d).max(0.0001);
      let road=height(self.map,i as f32+along.clamp(0.,1.));
      if self.y>road+0.95||self.y+0.75<road{continue}
      best=t;normal=n;
     }
    }
   }
   if best>1.{origin=origin.add(movement);break}
   origin=origin.add(movement.mul(best)).add(normal.mul(0.035));
   let vn=self.v.dot(normal);if vn<0.{self.v=self.v.sub(normal.mul(vn*1.08)).mul(.91);self.impact=self.impact.max(-vn);}
   let remainder=movement.mul(1.-best);movement=remainder.sub(normal.mul(remainder.dot(normal).min(0.))).mul(.91);
   if movement.len()<0.00001{break}
  }
  self.p=origin;
 }
 // Four wheel contacts sampled from the actual route profile; critically damped spring travel.
 // The existing arcade chassis motion is retained; wheel suspension drives visual articulation.
 fn update_suspension(&mut self){
  let f=V::new(self.yaw.sin(),self.yaw.cos());let side=V::new(f.z,-f.x);
  for (i,(x,z)) in WHEEL_XZ.iter().copied().enumerate(){
   let p=self.p.add(side.mul(x)).add(f.mul(z));let (progress,d)=nearest(p,&self.points,self.closed());
   let road=if d<=WIDTH&&!gap(self.map,progress.floor() as usize){height(self.map,progress)}else{0.};
   let wheel_plane=self.y+z*self.pitch.sin();
   let target=if self.airborne{-0.12}else{(road-wheel_plane).clamp(-0.15,0.12)};
   let accel=(target-self.suspension[i])*260.-self.suspension_v[i]*29.;
   self.suspension_v[i]+=accel*DT;
   self.suspension[i]=(self.suspension[i]+self.suspension_v[i]*DT).clamp(-0.15,0.12);
  }
 }
 fn step(&mut self,gas:f32,brake:f32,steer:f32){
  if self.finished{return}
  self.impact=(self.impact-DT*12.).max(0.);
  let gas=gas.clamp(0.,1.);let brake=brake.clamp(0.,1.);
  if gas>0.||brake>0.{self.started=true;}
  if self.started{self.ticks=self.ticks.saturating_add(1);}
  let speed=self.v.len();self.steer+=(steer.clamp(-1.,1.)-self.steer)*(DT*12.).min(1.);
  let old=V::new(self.yaw.sin(),self.yaw.cos());let signed=self.v.dot(old);
  let control=if self.airborne{0.12}else{1.};
  self.yaw=(self.yaw+self.steer*(signed/5.).clamp(-1.,1.)*2.35/(1.+speed*0.026)*DT*control).rem_euclid(std::f32::consts::TAU);
  let f=V::new(self.yaw.sin(),self.yaw.cos());let side=V::new(f.z,-f.x);
  let p=self.progress;let (_,dist)=nearest(self.p,&self.points,self.closed());self.offroad=dist>WIDTH;
  self.surface=if self.offroad{4}else{surface(self.map,p.floor() as usize)};
  if self.surface==3&&speed>5.&&!self.airborne{self.boost_ticks=90;}else{self.boost_ticks=self.boost_ticks.saturating_sub(1);}
  let grip=if self.airborne{0.15}else{match self.surface{1=>3.2,2=>0.9,4=>2.1,_=>5.9}};
  let accel=if self.airborne{0.}else{match self.surface{1=>17.,2=>12.,4=>6.,_=>24.}};
  let boost=if self.boost_ticks>0&&gas>0.&&!self.airborne{32.}else{0.};
  let forward=self.v.dot(f);let lateral=self.v.dot(side);
  let braking=if self.airborne{0.}else if forward>0.5{-brake*35.}else{-brake*8.};
  let drag=forward*(if self.offroad&&!self.airborne{1.25}else{0.12})+forward*forward.abs()*0.0016;
  let next=(forward+(gas*accel+boost+braking-drag)*DT).clamp(-12.,if self.boost_ticks>0{130.}else{95.0_f32.max(speed-0.8)});
  self.v=f.mul(next).add(side.mul(lateral*(-grip*DT).exp()));
  let old_pos=self.p;let old_y=self.y;
  self.p=self.p.add(self.v.mul(DT));self.rails(old_pos);
  let (progress,distance)=nearest(self.p,&self.points,self.closed());self.offroad=distance>WIDTH;
  let road=height(self.map,progress);let has_road=!self.offroad&&!gap(self.map,progress.floor() as usize);
  let ground=if has_road{road}else{0.};
  let predicted=self.y+self.vy*DT-4.905*DT*DT;
  if !self.airborne {
   if has_road && predicted<=ground+0.04 {
    self.vy=(ground-self.y)/DT;self.y=ground;
   }else if !has_road&&self.y<0.08&&!gap(self.map,progress.floor() as usize){
    self.y=0.;self.vy=0.;
   }else{self.airborne=true;self.y=predicted;self.vy-=9.81*DT;}
  }else{
   self.y=predicted;self.vy-=9.81*DT;
   if has_road&&self.y<=ground&&self.vy<=0.{
    if self.y<ground-1.6{self.respawn();return;}
    self.y=ground;self.vy=0.;self.airborne=false;
   }else if !has_road&&!gap(self.map,progress.floor() as usize)&&self.y<=0.&&self.vy<0.{self.y=0.;self.vy=0.;self.airborne=false;}
  }
  let wanted=(self.vy/(speed.max(5.))).atan().clamp(-0.65,0.65);
  self.pitch+=(wanted-self.pitch)*(DT*9.).min(1.);
  if distance>30.||self.y< -4.{self.respawn();return;}
  if self.started{
   let gate=if self.closed(){(self.checkpoint+1)*32%N}else if self.checkpoint==3{N-1}else{GATES[self.checkpoint+1]};
   if let Some(t)=cross_gate(&self.points,gate,old_pos,self.p,self.closed()){
    let y=old_y+(self.y-old_y)*t;
    if (y-height(self.map,gate as f32)).abs()<3. {
     self.checkpoint+=1;if self.checkpoint==4{self.finished=true;}
    }
   }
  }
  self.update_suspension();
  self.progress=if self.closed(){progress.rem_euclid(N as f32)}else{progress};
 }
}
thread_local!{static SIM:RefCell<Sim>=RefCell::new(Sim::new());static CUSTOM_POINTS:RefCell<[V;N]>=RefCell::new([V::default();N]);}
#[no_mangle]pub extern "C" fn reset(){SIM.with(|s|{let(map,points)={let q=s.borrow();(q.map,q.points)};*s.borrow_mut()=Sim::with_points(map,points);});}
#[no_mangle]pub extern "C" fn respawn(){SIM.with(|s|{let mut s=s.borrow_mut();if !s.finished{s.respawn();}});}
#[no_mangle]pub extern "C" fn step(g:f32,b:f32,t:f32){if g.is_finite()&&b.is_finite()&&t.is_finite(){SIM.with(|s|s.borrow_mut().step(g,b,t));}}
#[no_mangle]pub extern "C" fn state(i:u32)->f32{SIM.with(|s|{let s=s.borrow();match i{0=>s.p.x,1=>s.p.z,2=>s.yaw,3=>s.v.len()*3.6,4=>s.ticks as f32,5=>s.checkpoint as f32,6=>s.finished as u8 as f32,7=>s.offroad as u8 as f32,8=>s.surface as f32,9=>s.boost_ticks as f32,10=>s.y,11=>s.pitch,12=>s.airborne as u8 as f32,13=>s.progress,14=>s.steer,15=>s.impact,16=>s.v.dot(V::new(s.yaw.sin(),s.yaw.cos())),17..=20=>s.suspension[(i-17) as usize],_=>0.}})}
#[no_mangle]pub extern "C" fn track_x(i:u32)->f32{SIM.with(|s|s.borrow().points[i as usize%N].x)}
#[no_mangle]pub extern "C" fn track_z(i:u32)->f32{SIM.with(|s|s.borrow().points[i as usize%N].z)}
#[no_mangle]pub extern "C" fn track_y(i:u32)->f32{SIM.with(|s|height(s.borrow().map,(i as usize%N) as f32))}
#[no_mangle]pub extern "C" fn track_rail(i:u32)->u32{SIM.with(|s|rail(s.borrow().map,i as usize%N) as u32)}
#[no_mangle]pub extern "C" fn track_gap(i:u32)->u32{SIM.with(|s|gap(s.borrow().map,i as usize%N) as u32)}
#[no_mangle]pub extern "C" fn select_track(map:u32){SIM.with(|s|*s.borrow_mut()=Sim::for_map(map));}
#[no_mangle]pub extern "C" fn track_surface(i:u32)->u32{SIM.with(|s|surface(s.borrow().map,i as usize))}
#[no_mangle]pub extern "C" fn custom_point(i:u32,x:f32,z:f32)->u32{if i as usize>=N||!x.is_finite()||!z.is_finite()||x.abs()>165.||z.abs()>165.{return 0}CUSTOM_POINTS.with(|p|p.borrow_mut()[i as usize]=V::new(x,z));1}
#[no_mangle]pub extern "C" fn custom_commit()->u32{let points=CUSTOM_POINTS.with(|p|*p.borrow());for i in 0..N{let d=points[i].sub(points[(i+1)%N]).len();if !(0.5..=15.).contains(&d){return 0}}SIM.with(|s|*s.borrow_mut()=Sim::with_points(CUSTOM,points));1}
#[cfg(test)]
mod tests{
 use super::*;
 #[test]fn idle_timer(){let mut s=Sim::new();s.step(0.,0.,0.);assert_eq!(s.ticks,0);}
 #[test]fn accelerates(){let mut s=Sim::new();for _ in 0..120{s.step(1.,0.,0.);}assert!(s.v.len()>10.);}
 #[test]fn authored_campaign(){for i in 0..COUNT{let p=course(i);assert!(p[0].sub(p[N-1]).len()>30.);}}
}
