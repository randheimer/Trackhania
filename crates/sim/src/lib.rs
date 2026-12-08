use std::cell::RefCell;
use std::f32::consts::TAU;
const N: usize = 128;
const DT: f32 = 1.0 / 120.0;
const WIDTH: f32 = 8.0;
#[derive(Clone, Copy, Default)]
struct V { x:f32, z:f32 }
impl V {
    fn new(x:f32,z:f32)->Self { Self{x,z} }
    fn add(self,b:Self)->Self { Self::new(self.x+b.x,self.z+b.z) }
    fn sub(self,b:Self)->Self { Self::new(self.x-b.x,self.z-b.z) }
    fn mul(self,k:f32)->Self { Self::new(self.x*k,self.z*k) }
    fn dot(self,b:Self)->f32 { self.x*b.x+self.z*b.z }
    fn len(self)->f32 { self.dot(self).sqrt() }
    fn unit(self)->Self { self.mul(1.0/self.len().max(0.00001)) }
}
fn surface(map:u32,i:usize)->u32 {
    let i=i%N;
    match map {
        1 if (40..64).contains(&i)=>1,
        2 if (25..48).contains(&i)||(90..112).contains(&i)=>2,
        3 if (8..24).contains(&i)||(72..88).contains(&i)=>3,
        4 if (8..18).contains(&i)||(70..80).contains(&i)=>3,
        4 if (42..60).contains(&i)=>1,
        4 if (94..108).contains(&i)=>2,
        _=>0
    }
}
fn map_point(map:u32,i:usize)->V {
    let a=(i%N) as f32 * TAU / N as f32;
    let (rx,rz,r)=match map {
        1=>(98.,65.,1.+0.16*(3.*a).sin()),
        2=>(90.,76.,1.+0.18*(4.*a).sin()),
        3=>(130.,80.,1.+0.07*(2.*a).cos()),
        4=>(120.,100.,1.+0.17*(5.*a).sin()),
        _=>(77.,54.,1.+0.10*(3.*a).sin())
    };
    V::new(rx*r*a.cos(),rz*r*a.sin())
}
#[cfg(test)]
fn point(i:usize)->V { map_point(0,i) }
/* legacy shape replaced by map_point */
#[allow(dead_code)]
fn original_point(i:usize)->V {
    let a=(i%N) as f32 * TAU / N as f32;
    let r=1.0+0.10*(3.0*a).sin();
    V::new(77.0*r*a.cos(), 54.0*r*a.sin())
}
fn nearest(p:V, points:&[V;N])->(f32,f32) {
    let mut best=f32::INFINITY; let mut progress=0.0;
    for i in 0..N {
        let a=points[i]; let d=points[(i+1)%N].sub(a);
        let t=p.sub(a).dot(d)/d.dot(d);
        let t=t.clamp(0.0,1.0);
        let dist=p.sub(a.add(d.mul(t))).dot(p.sub(a.add(d.mul(t))));
        if dist<best { best=dist; progress=i as f32+t; }
    }
    (progress,best.sqrt())
}
struct Sim {
    map:u32, surface:u32, boost_ticks:u32,
    points:[V;N], p:V, v:V, yaw:f32, ticks:u32, checkpoint:usize,
    progress:f32, started:bool, finished:bool, offroad:bool, steer:f32,
}
impl Sim {
    fn new()->Self {
        Self::for_map(0)
    }
    fn for_map(map:u32)->Self {
        let map=map.min(4);
        let points=std::array::from_fn(|i|map_point(map,i));
        Self::with_points(map,points)
    }
    fn with_points(map:u32,points:[V;N])->Self {
        let d=points[1].sub(points[0]);
        Self{map,surface:0,boost_ticks:0,points,p:points[0],v:V::default(),yaw:d.x.atan2(d.z),ticks:0,checkpoint:0,
          progress:0.0,started:false,finished:false,offroad:false,steer:0.0}
    }
    fn respawn(&mut self) {
        let i=self.checkpoint*32 % N;
        self.p=self.points[i]; self.v=V::default();
        let d=self.points[(i+1)%N].sub(self.p);
        self.yaw=d.x.atan2(d.z); self.progress=i as f32; self.steer=0.0; self.offroad=false; self.surface=surface(self.map,i); self.boost_ticks=0;
    }
    fn step(&mut self, gas:f32, brake:f32, steer:f32) {
        if self.finished { return }
        let gas=gas.clamp(0.0,1.0); let brake=brake.clamp(0.0,1.0);
        if gas>0.0 || brake>0.0 { self.started=true; }
        if self.started { self.ticks=self.ticks.saturating_add(1); }
        let speed=self.v.len();
        self.steer+=(steer.clamp(-1.0,1.0)-self.steer)*(DT*12.0).min(1.0);
        let old_f=V::new(self.yaw.sin(), self.yaw.cos());
        let signed=self.v.dot(old_f);
        self.yaw=(self.yaw+self.steer*(signed/5.0).clamp(-1.0,1.0)
          * (1.85/(1.0+speed*0.035))*DT).rem_euclid(TAU);
        let f=V::new(self.yaw.sin(),self.yaw.cos());
        let side=V::new(f.z,-f.x);
        let (p,distance)=nearest(self.p,&self.points);
        self.offroad=distance>WIDTH;
        self.surface=if self.offroad {4} else {surface(self.map,p.floor() as usize)};
        if self.surface==3 && speed>5.0 {self.boost_ticks=90;} else {self.boost_ticks=self.boost_ticks.saturating_sub(1);}
        let grip=match self.surface {1=>3.2,2=>0.9,4=>2.1,_=>5.4};
        let accel=match self.surface {1=>17.0,2=>12.0,4=>6.0,_=>23.0};
        let boost=if self.boost_ticks>0 && gas>0.0 {32.0} else {0.0};
        let forward=self.v.dot(f); let lateral=self.v.dot(side);
        let braking=if forward>0.5 { -brake*35.0 } else { -brake*8.0 };
        let drag=forward*(if self.offroad {1.25} else {0.12}) + forward*forward.abs()*0.0016;
        let next=(forward+(gas*accel+boost+braking-drag)*DT).clamp(-12.0,if self.boost_ticks>0 {130.0} else {95.0_f32.max(speed-0.8)});
        self.v=f.mul(next).add(side.mul(lateral*(-grip*DT).exp()));
        self.p=self.p.add(self.v.mul(DT));
        let (progress,distance)=nearest(self.p,&self.points);
        self.offroad=distance>WIDTH;
        if distance>30.0 { self.respawn(); return; }
        let delta=(progress-self.progress+64.0).rem_euclid(128.0)-64.0;
        if self.started && delta>0.0 && delta<3.0 && distance<=WIDTH {
            let target=((self.checkpoint+1)*32 % N) as f32;
            let gap=(target-self.progress).rem_euclid(N as f32);
            if gap>0.0 && gap<=delta+0.0001 {
                self.checkpoint+=1;
                if self.checkpoint==4 { self.finished=true; }
            }
        }
        self.progress=progress.rem_euclid(N as f32);
    }
}
thread_local! { static SIM:RefCell<Sim>=RefCell::new(Sim::new()); }
#[no_mangle] pub extern "C" fn reset(){ SIM.with(|s| {let (map,points)={let current=s.borrow();(current.map,current.points)}; *s.borrow_mut()=Sim::with_points(map,points);}); }
#[no_mangle] pub extern "C" fn respawn(){ SIM.with(|s| {let mut s=s.borrow_mut();if !s.finished{s.respawn();}}); }
#[no_mangle] pub extern "C" fn step(g:f32,b:f32,t:f32){
    if g.is_finite()&&b.is_finite()&&t.is_finite(){ SIM.with(|s|s.borrow_mut().step(g,b,t)); }
}
#[no_mangle] pub extern "C" fn state(i:u32)->f32{
    SIM.with(|s|{let s=s.borrow();match i {
        0=>s.p.x,1=>s.p.z,2=>s.yaw,3=>s.v.len()*3.6,4=>s.ticks as f32,
        5=>s.checkpoint as f32,6=>s.finished as u8 as f32,7=>s.offroad as u8 as f32,8=>s.surface as f32,9=>s.boost_ticks as f32,
        _=>0.0
    }})
}
#[no_mangle] pub extern "C" fn track_x(i:u32)->f32{SIM.with(|s|s.borrow().points[i as usize%N].x)}
#[no_mangle] pub extern "C" fn track_z(i:u32)->f32{SIM.with(|s|s.borrow().points[i as usize%N].z)}
#[no_mangle] pub extern "C" fn select_track(map:u32){SIM.with(|s|*s.borrow_mut()=Sim::for_map(map));}
#[no_mangle] pub extern "C" fn track_surface(i:u32)->u32{SIM.with(|s|surface(s.borrow().map,i as usize))}
thread_local! { static CUSTOM:RefCell<[V;N]>=RefCell::new([V::default();N]); }
#[no_mangle] pub extern "C" fn custom_point(i:u32,x:f32,z:f32)->u32 {
    if i as usize>=N || !x.is_finite() || !z.is_finite() || x.abs()>165. || z.abs()>165. {return 0}
    CUSTOM.with(|p|p.borrow_mut()[i as usize]=V::new(x,z));1
}
#[no_mangle] pub extern "C" fn custom_commit()->u32 {
    let points=CUSTOM.with(|p|*p.borrow());
    for i in 0..N { let d=points[i].sub(points[(i+1)%N]).len();if !(0.5..=15.0).contains(&d){return 0} }
    SIM.with(|s|*s.borrow_mut()=Sim::with_points(5,points));1
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn accelerates_and_reset(){let mut s=Sim::new();for _ in 0..120{s.step(1.,0.,0.);}
        assert!(s.v.len()>10.);assert_eq!(s.ticks,120);assert_eq!(s.checkpoint,0);
        s.respawn();assert_eq!(s.v.len(),0.);assert_eq!(s.ticks,120);}
    #[test] fn idle_timer(){let mut s=Sim::new();s.step(0.,0.,0.);assert_eq!(s.ticks,0);}
    #[test] fn track_closed(){assert!(point(0).sub(point(N)).len()<0.001);}
    #[test] fn deterministic(){let mut a=Sim::new();let mut b=Sim::new();for i in 0..240 {
        let turn=if i<100{0.2}else{-0.4};a.step(1.,0.,turn);b.step(1.,0.,turn);}
        assert_eq!(a.p.x.to_bits(),b.p.x.to_bits());assert_eq!(a.p.z.to_bits(),b.p.z.to_bits());}
}
