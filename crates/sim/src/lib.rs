mod campaign;
use campaign::{COURSES,COUNT,CUSTOM};
use std::cell::RefCell;
mod rigid;
use rigid::{Race,Route,Node};
const N:usize=128;
const DT:f32=1./120.;
const WIDTH:f32=8.;
const GATES:[usize;4]=[0,48,64,112];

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

thread_local!{
 static SIM:RefCell<Race>=RefCell::new(Race::new(Route::campaign(0)));
 static META:RefCell<Option<Route>>=RefCell::new(None);
 static CUSTOM_POINTS:RefCell<[Node;N]>=RefCell::new([Node::default();N]);
}
#[no_mangle]pub extern "C" fn reset(){SIM.with(|s|{let route=s.borrow().route.clone();*s.borrow_mut()=Race::new(route);});}
#[no_mangle]pub extern "C" fn respawn(){SIM.with(|s|s.borrow_mut().respawn());}
#[no_mangle]pub extern "C" fn step(g:f32,b:f32,t:f32){if g.is_finite()&&b.is_finite()&&t.is_finite(){SIM.with(|s|s.borrow_mut().step(g.clamp(0.,1.),b.clamp(0.,1.),t.clamp(-1.,1.)));}}
#[no_mangle]pub extern "C" fn state(i:u32)->f32{SIM.with(|s|s.borrow().state(i))}
fn with_route<T>(f:impl FnOnce(&Route)->T)->T{META.with(|m|{let meta=m.borrow();if let Some(route)=meta.as_ref(){f(route)}else{SIM.with(|s|f(&s.borrow().route))}})}
#[no_mangle]pub extern "C" fn track_x(i:u32)->f32{with_route(|r|r.nodes[i as usize%N].p.x)}
#[no_mangle]pub extern "C" fn track_y(i:u32)->f32{with_route(|r|r.nodes[i as usize%N].p.y)}
#[no_mangle]pub extern "C" fn track_z(i:u32)->f32{with_route(|r|r.nodes[i as usize%N].p.z)}
#[no_mangle]pub extern "C" fn track_axis(i:u32,c:u32)->f32{with_route(|r|{let f=r.frames[i as usize%N];match c{0=>f.right.x,1=>f.right.y,2=>f.right.z,3=>f.up.x,4=>f.up.y,5=>f.up.z,_=>0.}})}
#[no_mangle]pub extern "C" fn track_gate(k:u32)->u32{with_route(|r|r.gate(k.min(4) as usize) as u32)}
#[no_mangle]pub extern "C" fn track_rail(i:u32)->u32{with_route(|r|r.nodes[i as usize%N].rail as u32)}
#[no_mangle]pub extern "C" fn track_gap(i:u32)->u32{with_route(|r|r.nodes[i as usize%N].gap as u32)}
#[no_mangle]pub extern "C" fn track_surface(i:u32)->u32{with_route(|r|r.nodes[i as usize%N].surface)}
#[no_mangle]pub extern "C" fn select_track_metadata(map:u32){META.with(|m|*m.borrow_mut()=Some(Route::campaign(map.min(COUNT-1))));}
#[no_mangle]pub extern "C" fn select_track(map:u32){META.with(|m|*m.borrow_mut()=None);SIM.with(|s|*s.borrow_mut()=Race::new(Route::campaign(map.min(COUNT-1))));}
#[no_mangle]pub extern "C" fn custom_point(i:u32,x:f32,z:f32)->u32{custom_point3(i,x,0.,z,0.,0)}
#[no_mangle]pub extern "C" fn custom_point3(i:u32,x:f32,y:f32,z:f32,bank:f32,surface:u32)->u32{
 if i as usize>=N||![x,y,z,bank].iter().all(|n|n.is_finite())||x.abs()>165.||z.abs()>165.||!(0.0..=45.0).contains(&y)||bank.abs()>1.48||surface>3{return 0}
 CUSTOM_POINTS.with(|p|p.borrow_mut()[i as usize]=Node::custom(x,y,z,bank,surface));1
}
#[no_mangle]pub extern "C" fn custom_commit()->u32{
 let nodes=CUSTOM_POINTS.with(|p|*p.borrow());if let Some(route)=Route::custom(nodes){META.with(|m|*m.borrow_mut()=None);SIM.with(|s|*s.borrow_mut()=Race::new(route));1}else{0}
}
