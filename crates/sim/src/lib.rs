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
fn point(i:usize)->V {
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
    points:[V;N], p:V, v:V, yaw:f32, ticks:u32, checkpoint:usize,
    progress:f32, started:bool, finished:bool, offroad:bool, steer:f32,
}
impl Sim {
    fn new()->Self {
        let points=std::array::from_fn(point);
        let d=points[1].sub(points[0]);
        Self{points,p:points[0],v:V::default(),yaw:d.x.atan2(d.z),ticks:0,checkpoint:0,
          progress:0.0,started:false,finished:false,offroad:false,steer:0.0}
    }
    fn respawn(&mut self) {
        let i=self.checkpoint*32 % N;
        self.p=self.points[i]; self.v=V::default();
        let d=self.points[(i+1)%N].sub(self.p);
        self.yaw=d.x.atan2(d.z); self.progress=i as f32; self.steer=0.0; self.offroad=false;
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
        let (_,distance)=nearest(self.p,&self.points);
        self.offroad=distance>WIDTH;
        let grip=if self.offroad {2.1} else {5.4};
        let accel=if self.offroad {6.0} else {23.0};
        let forward=self.v.dot(f); let lateral=self.v.dot(side);
        let braking=if forward>0.5 { -brake*35.0 } else { -brake*8.0 };
        let drag=forward*(if self.offroad {1.25} else {0.12}) + forward*forward.abs()*0.0016;
        let next=(forward+(gas*accel+braking-drag)*DT).clamp(-12.0,95.0);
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
#[no_mangle] pub extern "C" fn reset(){ SIM.with(|s| *s.borrow_mut()=Sim::new()); }
#[no_mangle] pub extern "C" fn respawn(){ SIM.with(|s| {let mut s=s.borrow_mut();if !s.finished{s.respawn();}}); }
#[no_mangle] pub extern "C" fn step(g:f32,b:f32,t:f32){
    if g.is_finite()&&b.is_finite()&&t.is_finite(){ SIM.with(|s|s.borrow_mut().step(g,b,t)); }
}
#[no_mangle] pub extern "C" fn state(i:u32)->f32{
    SIM.with(|s|{let s=s.borrow();match i {
        0=>s.p.x,1=>s.p.z,2=>s.yaw,3=>s.v.len()*3.6,4=>s.ticks as f32,
        5=>s.checkpoint as f32,6=>s.finished as u8 as f32,7=>s.offroad as u8 as f32,
        _=>0.0
    }})
}
#[no_mangle] pub extern "C" fn track_x(i:u32)->f32{point(i as usize).x}
#[no_mangle] pub extern "C" fn track_z(i:u32)->f32{point(i as usize).z}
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
