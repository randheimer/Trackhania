//! Shared 3D road ribbon + real Rapier rigid body and four raycast wheel contacts.
//! World conventions match WebGPU: x right, y up, z forward; SI units.
use super::{course,height,gap,rail,surface,N,DT,WIDTH,GATES,CUSTOM};
use rapier3d::prelude::*;
use rapier3d::parry::{query::ShapeCastOptions,shape::Cuboid};
use rapier3d::na::{Matrix3,Rotation3,Translation3,UnitQuaternion,Unit};
const MASS:f32=720.;
const CENTER:f32=0.50;
const WHEELS:[(f32,f32,f32);4]=[(-0.99,1.28,0.35),(-0.99,-1.34,0.38),(0.99,1.28,0.35),(0.99,-1.34,0.38)];
const REST:f32=0.42;
const WHEEL_TRAVEL:f32=0.24;
const SPRING_RATE:f32=55000.;
const SPRING_DAMP:f32=6500.;
const MAX_LAUNCH_Y:f32=8.5;
const AIR_GRAVITY_SCALE:f32=1.6;
const ROAD_TAG:u128=10;
const GRASS_TAG:u128=20;
const RAIL_TAG:u128=30;
const RAIL_IN:f32=8.65;
const RAIL_OUT:f32=9.0;
const RAIL_BOTTOM:f32=-0.20;
const RAIL_TOP:f32=1.45;
fn hull_half()->Vector<Real>{vector![1.16,0.22,1.98]}
const REVERSE_MAX:f32=11.11;
#[derive(Clone,Copy,Debug)]
pub struct Node{pub p:Point<Real>,pub bank:f32,pub surface:u32,pub gap:bool,pub rail:bool}
impl Default for Node{fn default()->Self{Self{p:point![0.,0.,0.],bank:0.,surface:0,gap:false,rail:false}}}
impl Node{pub fn custom(x:f32,y:f32,z:f32,bank:f32,surface:u32)->Self{Self{p:point![x,y,z],bank,surface,gap:false,rail:true}}}
#[derive(Clone,Copy)]
pub struct Frame{pub forward:Vector<Real>,pub right:Vector<Real>,pub up:Vector<Real>}
impl Frame{
 fn rotation(&self)->UnitQuaternion<Real>{UnitQuaternion::from_rotation_matrix(&Rotation3::from_matrix_unchecked(Matrix3::from_columns(&[self.right,self.up,self.forward])))}
}
#[derive(Clone)]
pub struct Route{pub map:u32,pub nodes:[Node;N],pub frames:[Frame;N],pub closed:bool}
fn smooth(t:f32)->f32{let t=t.clamp(0.,1.);t*t*(3.-2.*t)}
#[derive(Clone,Copy)]
struct StuntGuide{forward:Vector<Real>,right:Vector<Real>,up:Vector<Real>,offset:f32,height:f32,look:Vector<Real>,looping:bool}
impl Route{
 fn build(map:u32,nodes:[Node;N],closed:bool,looping:bool)->Self{
  let frames:[Frame;N]=std::array::from_fn(|i|{
   let a=nodes[if closed{(i+N-1)%N}else{i.saturating_sub(1)}].p;
   let b=nodes[if closed{(i+1)%N}else{(i+1).min(N-1)}].p;
   let forward=(b-a).normalize();
   let nominal=if looping&&i<=47{vector![1.,0.,0.]}else{vector![0.,1.,0.].cross(&forward)};
   let base=nominal-forward*nominal.dot(&forward);
   let right=if base.norm_squared()>1e-8{base.normalize()}else{vector![1.,0.,0.]};
   let turn=UnitQuaternion::from_axis_angle(&Unit::new_normalize(forward),nodes[i].bank);
   let right=turn.transform_vector(&right);let up=forward.cross(&right).normalize();
   Frame{forward,right,up}
  });
  Self{map,nodes,frames,closed}
 }
 pub fn campaign(map:u32)->Self{
  let p=course(map);
  let mut nodes:[Node;N]=std::array::from_fn(|i|Node{p:point![p[i].x,height(map,i as f32),p[i].z],bank:0.,surface:surface(map,i),gap:gap(map,i),rail:rail(map,i)});
  // Three authored advanced courses replace the corresponding final-series profiles.
  // A laterally offset full loop keeps entry and exit physically separated.
  if map==49{
   let radius=19.;let shift=29.;
   for i in 0..N{
    let (x,y,z)=if i<=20{(-35.,0.,-180.+i as f32*6.25)}
    else if i<=47{let t=(i-20) as f32/27.;let a=t*std::f32::consts::TAU;(-35.+shift*smooth(t),radius*(1.-a.cos()),-55.+radius*a.sin())}
    else{let t=(i-47) as f32/80.;(-6.+70.*smooth((t-0.35)/0.65),0.,-55.+225.*t)};
    nodes[i]=Node{p:point![x,y,z],bank:0.,surface:if (5..18).contains(&i){3}else{0},gap:false,rail:i>=2&&i<125};
   }
   return Self::build(map,nodes,false,true)
  }
  if map==47||map==48{
   for i in 0..N{
    let t=i as f32/(N-1) as f32;
    // Large radius constant-curvature turn; transitions ramp smoothly into banking.
    let a=-1.05+2.10*t;let radius=128.;
    let angle=if map==47{1.40}else{0.70};
    let bank=angle*smooth((t-0.15)/0.20)*smooth((0.86-t)/0.20);
    nodes[i]=Node{p:point![radius*(1.-a.cos())-42.,8.9*bank.sin()+if map==47{4.*smooth((t-0.10)/0.20)*smooth((0.90-t)/0.20)}else{0.},radius*a.sin()],bank:-bank,surface:if i<15{3}else{0},gap:false,rail:i>=2&&i<125};
   }
  }
  Self::build(map,nodes,false,false)
 }
 pub fn custom(nodes:[Node;N])->Option<Self>{
  for i in 0..N{let d=(nodes[(i+1)%N].p-nodes[i].p).norm();if !(0.5..=15.).contains(&d){return None}}
  let mut arc=[0.;N+1];for i in 0..N{arc[i+1]=arc[i]+(nodes[(i+1)%N].p-nodes[i].p).norm();}
  for i in 0..N{for j in i+1..N{let along=arc[j]-arc[i];if along.min(arc[N]-along)<28.{continue}let d=nodes[i].p-nodes[j].p;if d.x*d.x+d.z*d.z<18.*18.&&d.y.abs()<19.{return None}}}
  Some(Self::build(CUSTOM,nodes,true,false))
 }
 fn edge(&self,i:usize,x:f32,y:f32)->Point<Real>{self.nodes[i].p+self.frames[i].right*x+self.frames[i].up*y}
 fn nearest(&self,p:Point<Real>)->(f32,f32){
  let mut best=f32::INFINITY;let mut pos=0.;
  for i in 0..if self.closed{N}else{N-1}{
   let a=self.nodes[i].p;let d=self.nodes[(i+1)%N].p-a;let t=((p-a).dot(&d)/d.norm_squared().max(0.000001)).clamp(0.,1.);
   let q=(p-(a+d*t)).norm_squared();if q<best{best=q;pos=i as f32+t;}
  }(pos,best.sqrt())
 }
 // Authored stunt courses get a bounded tire assist. The ribbon itself is
 // authoritative, including its rotated up vector in the loop. Never guide a
 // custom track, a true gap, a car outside the road, or one facing backwards.
 fn stunt_guide(&self,p:Point<Real>,forward:Vector<Real>,up:Vector<Real>,speed:f32)->Option<StuntGuide>{
  if !matches!(self.map,47..=49){return None}
  let (param,_)=self.nearest(p);
  let i=(param as usize).min(N-2);if self.nodes[i].gap{return None}
  let t=(param-i as f32).clamp(0.,1.);let j=i+1;
  let a=self.nodes[i].p;let delta=self.nodes[j].p-a;let pos=a+delta*t;
  let fi=self.frames[i];let fj=self.frames[j];
  let track_forward=(fi.forward*(1.-t)+fj.forward*t).try_normalize(0.001)?;
  let raw_right=fi.right*(1.-t)+fj.right*t;
  let right=(raw_right-track_forward*raw_right.dot(&track_forward)).try_normalize(0.001)?;
  let normal=track_forward.cross(&right);
  let shift=p-pos;let offset=shift.dot(&right);let h=shift.dot(&normal);
  if offset.abs()>8.25||!(-0.33..=1.38).contains(&h)||forward.dot(&track_forward)<0.06||up.dot(&normal)<0.32{return None}
  let mut remaining=(3.0+speed*0.15).min(10.);
  let mut ahead=pos;
  for node in self.nodes[j..].iter(){
   if node.gap{break}
   let segment=node.p-ahead;let length=segment.norm();
   if length>=remaining{ahead+=segment*(remaining/length);break}
   remaining-=length;ahead=node.p;
  }
  let ahead=ahead-p;
  let look=(ahead-normal*ahead.dot(&normal)).try_normalize(0.001).unwrap_or(track_forward);
  Some(StuntGuide{forward:track_forward,right,up:normal,offset,height:h,look,looping:self.map==49&&(10.0..51.0).contains(&param)})
 }
 pub fn gate(&self,checkpoint:usize)->usize{if self.closed{checkpoint*32%N}else if checkpoint==4{N-1}else if self.map==49&&checkpoint==1{34}else{GATES[checkpoint]}}
 fn crossed(&self,gate:usize,old:Point<Real>,new:Point<Real>)->bool{
  let p=self.nodes[gate].p;let f=self.frames[gate];let a=(old-p).dot(&f.forward);let b=(new-p).dot(&f.forward);
  if a>0.||b<0.||b-a<0.000001{return false}
  let hit=old+(new-old)*(-a/(b-a));let d=hit-p;
  d.dot(&f.right).abs()<=WIDTH&&d.dot(&f.up).abs()<=3.0
 }
}
#[derive(Default)]
struct Triangles{vertices:Vec<Point<Real>>,indices:Vec<[u32;3]>,lookup:std::collections::BTreeMap<(u32,u32,u32),u32>}
impl Triangles{
 fn index(&mut self,p:Point<Real>)->u32{let key=(p.x.to_bits(),p.y.to_bits(),p.z.to_bits());if let Some(&i)=self.lookup.get(&key){return i}let i=self.vertices.len() as u32;self.vertices.push(p);self.lookup.insert(key,i);i}
 fn quad(&mut self,a:Point<Real>,b:Point<Real>,c:Point<Real>,d:Point<Real>){let a=self.index(a);let b=self.index(b);let c=self.index(c);let d=self.index(d);self.indices.extend([[a,b,c],[a,c,d]]);}
 fn insert(self,colliders:&mut ColliderSet,tag:u128,friction:f32){if !self.indices.is_empty(){colliders.insert(ColliderBuilder::trimesh(self.vertices,self.indices).friction(friction).restitution(0.03).user_data(tag).build());}}
}
struct World{
 pipeline:PhysicsPipeline,islands:IslandManager,broad:BroadPhaseMultiSap,narrow:NarrowPhase,
 bodies:RigidBodySet,colliders:ColliderSet,impulse:ImpulseJointSet,multibody:MultibodyJointSet,ccd:CCDSolver,query:QueryPipeline,params:IntegrationParameters,body:RigidBodyHandle,chassis:ColliderHandle
}
impl World{
 fn new(route:&Route)->Self{
  let mut bodies=RigidBodySet::new();let mut colliders=ColliderSet::new();
  let mut meshes:[Triangles;4]=std::array::from_fn(|_|Triangles::default());let mut rails=Triangles::default();
  for i in 0..if route.closed{N}else{N-1}{
   let j=(i+1)%N;if route.nodes[i].gap{continue}
   meshes[route.nodes[i].surface.min(3) as usize].quad(route.edge(i,-8.,0.),route.edge(j,-8.,0.),route.edge(j,8.,0.),route.edge(i,8.,0.));
   if route.nodes[i].rail{for s in [-1.,1.]{
    // Closed, thick rail ribbon; no opening underneath a low formula chassis.
    let a=route.edge(i,s*RAIL_IN,RAIL_BOTTOM);let b=route.edge(j,s*RAIL_IN,RAIL_BOTTOM);
    let c=route.edge(j,s*RAIL_IN,RAIL_TOP);let d=route.edge(i,s*RAIL_IN,RAIL_TOP);
    let e=route.edge(i,s*RAIL_OUT,RAIL_BOTTOM);let f=route.edge(j,s*RAIL_OUT,RAIL_BOTTOM);
    let g=route.edge(j,s*RAIL_OUT,RAIL_TOP);let h=route.edge(i,s*RAIL_OUT,RAIL_TOP);
    rails.quad(a,b,c,d);rails.quad(e,h,g,f);rails.quad(d,c,g,h);rails.quad(a,e,f,b);
    let prev=(i+N-1)%N;let next=j;
    if (!route.closed&&i==0)||!route.nodes[prev].rail||route.nodes[prev].gap{rails.quad(a,d,h,e);}
    if (!route.closed&&j==N-1)||!route.nodes[next].rail||route.nodes[next].gap{rails.quad(b,f,g,c);}
   }}
  }
  if !route.closed{let i=N-1;let a=route.edge(i,-8.,0.);let b=route.edge(i,8.,0.);let d=route.frames[i].forward*12.;meshes[0].quad(a,a+d,b+d,b);}
  for (i,m) in meshes.into_iter().enumerate(){m.insert(&mut colliders,ROAD_TAG+i as u128,[0.95,0.68,0.18,1.0][i]);}
  rails.insert(&mut colliders,RAIL_TAG,0.08);
  colliders.insert(ColliderBuilder::cuboid(310.,0.20,310.).translation(vector![0.,-0.35,0.]).friction(0.55).user_data(GRASS_TAG).build());
  let f=route.frames[0];let p=route.nodes[0].p+f.up*(CENTER+0.07)+f.forward*2.5;
  let body=bodies.insert(RigidBodyBuilder::dynamic().position(Isometry::from_parts(Translation3::from(p.coords),f.rotation())).ccd_enabled(true).can_sleep(false).linear_damping(0.035).angular_damping(0.8).build());
  // Compact chassis collider, lower than wheel hubs and inside the visible body.
  let chassis=colliders.insert_with_parent(ColliderBuilder::cuboid(1.16,0.22,1.98).mass(MASS).friction(0.12).restitution(0.0).build(),body,&mut bodies);
  let mut query=QueryPipeline::new();query.update(&colliders);
  let mut params=IntegrationParameters::default();params.dt=DT;params.max_ccd_substeps=8;
  Self{pipeline:PhysicsPipeline::new(),islands:IslandManager::new(),broad:BroadPhaseMultiSap::new(),narrow:NarrowPhase::new(),bodies,colliders,impulse:ImpulseJointSet::new(),multibody:MultibodyJointSet::new(),ccd:CCDSolver::new(),query,params,body,chassis}
 }
 // A landing, brake event or ground strike is not a guardrail collision.
 fn rail_impulse(&self)->f32{
  self.narrow.contact_pairs_with(self.chassis).filter_map(|pair|{
   let other=if pair.collider1==self.chassis{pair.collider2}else{pair.collider1};
   if pair.has_any_active_contact&&self.colliders[other].user_data==RAIL_TAG{Some(pair.total_impulse_magnitude())}else{None}
  }).fold(0.,f32::max)
 }
 // Secondary translational sweep uses the actual static rail mesh, not a centerline.
 // Keep separating motion available when the car is already touching a barrier.
 fn prevent_rail_tunnel(&mut self,old:Isometry<Real>)->bool{
  let now=*self.bodies[self.body].position();let delta=now.translation.vector-old.translation.vector;
  if delta.norm_squared()<0.000001{return false}
  let rails=|_:ColliderHandle,c:&Collider|c.user_data==RAIL_TAG;
  let filter=QueryFilter::default().predicate(&rails);
  let shape=Cuboid::new(hull_half());
  let opts=ShapeCastOptions{max_time_of_impact:1.,target_distance:0.005,stop_at_penetration:false,compute_impact_geometry_on_penetration:true};
  let Some((_,hit))=self.query.cast_shape(&self.bodies,&self.colliders,&old,&delta,&shape,opts,filter)else{return false};
  let n=*hit.normal1;let approach=delta.dot(&n);
  if approach>= -0.00001||hit.time_of_impact>=1.||!n.iter().all(|v|v.is_finite()){return false}
  let mut safe=now;let t=(hit.time_of_impact-0.012/delta.norm()).clamp(0.,1.);
  safe.translation.vector=old.translation.vector+delta*t;
  let b=&mut self.bodies[self.body];let v=*b.linvel();b.set_position(safe,true);
  b.set_linvel(v-n*v.dot(&n).min(0.),true);true
 }
 fn step(&mut self){self.pipeline.step(&vector![0.,-9.81,0.],&self.params,&mut self.islands,&mut self.broad,&mut self.narrow,&mut self.bodies,&mut self.colliders,&mut self.impulse,&mut self.multibody,&mut self.ccd,Some(&mut self.query),&(),&());}
}
// On dry/boost, reserve tire grip for steering, but keep a share for throttle and braking.
// Loose, icy and grass surfaces still saturate both axes together.
fn grip_forces(long:f32,side:f32,cap:f32,steering_priority:bool)->(f32,f32){
 if steering_priority{
  let side=side.clamp(-cap*0.94,cap*0.94);
  let remaining=(cap*cap-side*side).max(0.).sqrt();
  (long.clamp(-remaining,remaining),side)
 }else{
  let total=long.hypot(side);
  let fraction=if total>cap{cap/total}else{1.};
  (long*fraction,side*fraction)
 }
}
pub struct Race{
 pub route:Route,world:World,ticks:u32,checkpoint:usize,started:bool,finished:bool,progress:f32,surface:u32,offroad:bool,airborne:bool,steer:f32,boost:u32,impact:f32,suspension:[f32;4],supported:bool,support_up:Vector<Real>,rail_hold:u32,reverse:bool
}
impl Race{
 pub fn new(route:Route)->Self{let world=World::new(&route);Self{route,world,ticks:0,checkpoint:0,started:false,finished:false,progress:0.,surface:0,offroad:false,airborne:false,steer:0.,boost:0,impact:0.,suspension:[0.;4],supported:false,support_up:vector![0.,1.,0.],rail_hold:0,reverse:false}}
 fn body(&self)->&RigidBody{&self.world.bodies[self.world.body]}
 fn origin(&self)->Point<Real>{self.body().position()*point![0.,-CENTER,0.]}
 pub fn respawn(&mut self){
  if self.finished{return}
  let mut i=self.route.gate(self.checkpoint.min(3));while self.checkpoint>0&&self.route.frames[i].up.y<0.85{self.checkpoint-=1;i=self.route.gate(self.checkpoint);}
  let f=self.route.frames[i];let p=self.route.nodes[i].p+f.up*(CENTER+0.12)+f.forward*2.5;
  let b=&mut self.world.bodies[self.world.body];b.set_position(Isometry::from_parts(Translation3::from(p.coords),f.rotation()),true);b.set_linvel(vector![0.,0.,0.],true);b.set_angvel(vector![0.,0.,0.],true);b.reset_forces(true);b.reset_torques(true);
  self.progress=i as f32;self.surface=self.route.nodes[i].surface;self.steer=0.;self.boost=0;self.impact=0.;self.suspension=[0.;4];self.airborne=false;self.offroad=false;self.supported=false;self.support_up=f.up;self.rail_hold=0;self.reverse=false;
 }
 pub fn step(&mut self,gas:f32,brake:f32,steer:f32){
  if self.finished{return}
  if gas>0.||brake>0.{self.started=true}if self.started{self.ticks=self.ticks.saturating_add(1);}
  let old=self.origin();let pos=*self.body().position();let velocity=*self.body().linvel();let speed=velocity.norm();
  let up=pos.rotation*vector![0.,1.,0.];let forward=pos.rotation*vector![0.,0.,1.];
  self.steer+=(steer-self.steer)*(DT*14.).min(1.);self.impact=(self.impact-12.*DT).max(0.);
  let longitudinal=velocity.dot(&forward);
  // Brake to a near stop, then hold S/down (or configured brake) to reverse.
  if gas>0.05&&longitudinal>=-0.65{self.reverse=false;}
  else if brake>0.05&&gas<0.05&&longitudinal<=0.65{self.reverse=true;}
  let guide=if self.reverse{None}else{self.route.stunt_guide(old,forward,up,speed)};
  let steer_angle=self.steer*0.52/(1.+speed*0.025+speed*speed*0.00085);
  let mut contacts=0;let mut road_contacts=0;let mut near_road=0;let mut normal_sum=vector![0.,0.,0.];let mut near_normal=vector![0.,0.,0.];let mut forces=[None;4];
  let was_supported=self.supported;let old_support=self.support_up;
  self.surface=4;
  for (i,(x,z,radius)) in WHEELS.iter().copied().enumerate(){
   let attach=pos*point![x,0.14,z];let ray=Ray::new(attach,-up);
   let ground=|_:ColliderHandle,c:&Collider|c.user_data!=RAIL_TAG;
   let hit=self.world.query.cast_ray_and_get_normal(&self.world.bodies,&self.world.colliders,&ray,REST+radius+WHEEL_TRAVEL,true,QueryFilter::default().exclude_rigid_body(self.world.body).predicate(&ground));
   let mut target=-0.12;
   if let Some((handle,hit))=hit{
    let tag=self.world.colliders[handle].user_data;
    let n=hit.normal;let toi=hit.time_of_impact;
    if n.dot(&up)>0.12&&tag!=RAIL_TAG{
     let compression=REST-(toi-radius);target=compression.clamp(-0.12,0.15);
     let at=ray.point_at(toi);let v=self.body().velocity_at_point(&at);
     let is_road=(ROAD_TAG..ROAD_TAG+4).contains(&tag);
     if is_road{near_road+=1;near_normal+=n;}
     // Suspension is unilateral: it supports/pushes, but cannot pull the wheel across a gap.
     let load=if compression> -0.035{(compression*SPRING_RATE-v.dot(&n)*SPRING_DAMP).clamp(0.,32000.)}else{0.};
     if load>0.{
      contacts+=1;normal_sum+=n;
      let s=if (ROAD_TAG..ROAD_TAG+4).contains(&tag){road_contacts+=1;(tag-ROAD_TAG) as u32}else{4};
      if self.surface==4||s==3{self.surface=s;}
      let wheel_forward=if z>0.{UnitQuaternion::from_axis_angle(&Unit::new_normalize(up),steer_angle)*forward}else{forward};
      let tangent=wheel_forward-n*wheel_forward.dot(&n);let t=tangent.try_normalize(0.0001).unwrap_or(forward);let lateral=n.cross(&t).normalize();
      let vf=v.dot(&t);let vl=v.dot(&lateral);
      let mu=[1.92,1.12,0.32,2.03,0.70][s as usize];
      let engine=if self.reverse{if z<0.{-brake*3500.*(1.-(-longitudinal/REVERSE_MAX).clamp(0.,1.))}else{0.}}else{gas*if z<0.{if self.boost>0||s==3{10000.}else{6500.}}else{0.}};
      let service=if self.reverse{gas}else{brake};
      let brake_force=-vf.clamp(-1.,1.)*service*6500.;
      let long=engine+brake_force-vf*24.;
      let lateral_force=-vl*MASS*[3.2,2.4,1.8,3.2,2.0][s as usize];
      let (long,side)=grip_forces(long,lateral_force,load*mu,s==0||s==3);
      let tire=t*long+lateral*side;
      forces[i]=Some((n*load,tire,at));
     }
    }
   }
   self.suspension[i]+=(target-self.suspension[i])*(DT*28.).min(1.);
  }
  let guide=guide.filter(|g|near_road>0||(was_supported&&g.height<1.10));
  self.supported=road_contacts>=2||near_road>=2||guide.is_some();
  if let Some(n)=guide.map(|g|g.up).or_else(||near_normal.try_normalize(0.001)){
   self.support_up=if was_supported&&old_support.dot(&n)>0.25{(old_support*0.68+n*0.32).normalize()}else{n};
  }
  self.airborne=contacts==0&&!self.supported;self.offroad=road_contacts==0&&near_road==0;
  if self.surface==3&&speed>3.{self.boost=90;}else{self.boost=self.boost.saturating_sub(1);}
  {
   let b=&mut self.world.bodies[self.world.body];b.reset_forces(true);b.reset_torques(true);
   for (spring,tire,point) in forces.into_iter().flatten(){
    // Suspension still transfers loads at each wheel. Arcade tire forces act at
    // the COM; preserve their yaw moment but remove the artificial roll lever.
    b.add_force_at_point(spring,point,true);b.add_force(tire,true);
    let normal=if self.supported{self.support_up}else{up};
    let yaw=(point-Point::from(pos.translation.vector)).cross(&tire).dot(&normal);
    b.add_torque(normal*yaw*if guide.is_some(){0.3}else{1.},true);
   }
   let drag=velocity*(0.8+speed*0.45);b.add_force(-drag,true);
   if self.supported||contacts>0{
    // Follow the local surface normal, including banked and inverted road. Do not steer or
    // teleport the chassis onto a centerline; true gaps remain ballistic.
    let n=if self.supported{self.support_up}else{normal_sum.try_normalize(0.001).unwrap_or(up)};
    let coverage=if self.supported{(near_road as f32/4.).clamp(0.5,1.)}else{0.25};
    let angular=*b.angvel();
    let pitch_roll=angular-n*angular.dot(&n);
    let align=up.cross(&n)*(12500.+speed*100.);
    b.add_torque(align-pitch_roll*(5500.+speed*45.),true);
    // Strong road-relative grip at speed, including short unloading at a crest.
    b.add_force(-n*((1200.+4.4*speed*speed).min(24000.)*coverage),true);
    if let Some(g)=guide{
     // Apply forces, never warp position or yaw. Keep a safe fraction of the
     // road available to deliberate steering, and do not fight braking.
     let input=steer.abs().clamp(0.,1.);
     let steer_weight=1.-0.42*input;
     let side_velocity=velocity.dot(&g.right);
     let gravity_side=-9.81*g.right.y;
     let follow=(-g.offset*2.15-side_velocity*3.1+steer*3.0).clamp(-13.,13.)*steer_weight;
     b.add_force(g.right*(MASS*(follow-gravity_side)),true);
     let projected=(forward-g.up*forward.dot(&g.up)).try_normalize(0.001).unwrap_or(g.forward);
     let yaw_error=g.up.dot(&projected.cross(&g.look)).atan2(projected.dot(&g.look));
     let turn=((yaw_error+steer*0.095)*33000.-angular.dot(&g.up)*6600.).clamp(-14500.,14500.)*steer_weight;
     b.add_torque(g.up*turn,true);
     let steep=(1.-g.up.y).clamp(0.,1.5);
     b.add_force(-g.up*(MASS*9.81*steep*0.95+MASS*(g.height-0.18).max(0.)*14.),true);
     if g.looping&&gas>0.05&&brake<0.05{
      // Sustain drive on the rising section even while a wheel unloads at
      // the transition. Cut the assist above a safe stunt speed.
      let along=velocity.dot(&g.forward);
      let climb=(g.forward.y.max(0.)*10.0+(29.-along).max(0.)*1.1).min(16.);
      let overspeed=((along-29.)*3.1).clamp(0.,25.);
      b.add_force(g.forward*(MASS*(gas*climb*(1.-along.max(0.)/47.).clamp(0.,1.)-overspeed)),true);
     }
    }
   }else{
    // Free flight: keep angular motion controlled and shorten arcade jumps without a
    // hidden road tether. The launch cap only applies when departing an upright road.
    if was_supported&&old_support.y>0.65&&velocity.y>MAX_LAUNCH_Y{
     let mut v=velocity;v.y=MAX_LAUNCH_Y;b.set_linvel(v,true);
    }
    b.add_force(vector![0.,-MASS*9.81*(AIR_GRAVITY_SCALE-1.),0.],true);
    let angular=*b.angvel();b.add_torque(-angular*950.,true);
   }
  }
  self.world.step();
  let swept=self.world.prevent_rail_tunnel(pos);
  if self.supported{
   // Road-relative anti-roll constraint, independent of world Y. It also works
   // on banked roads and loops. Preserve heading, do not snap to track center.
   let n=self.support_up;let b=&mut self.world.bodies[self.world.body];let mut pose=*b.position();
   let f=pose.rotation*vector![0.,0.,1.];let u=pose.rotation*vector![0.,1.,0.];
   if let Some(t)=(f-n*f.dot(&n)).try_normalize(0.001){
    let right=n.cross(&t).normalize();let target=UnitQuaternion::from_rotation_matrix(&Rotation3::from_matrix_unchecked(Matrix3::from_columns(&[right,n,t])));
    let tilt=u.dot(&n).clamp(-1.,1.).acos();let max_tilt=0.12;
    if tilt>max_tilt{pose.rotation=target.slerp(&pose.rotation,max_tilt/tilt);b.set_position(pose,true);}
    let w=*b.angvel();let yaw_limit=(18./speed.max(8.)).clamp(0.20,2.25);let yaw=w.dot(&n).clamp(-yaw_limit,yaw_limit);
    let other=w-n*w.dot(&n);b.set_angvel(n*yaw+other*0.25,true);
   }
  }
  let new=self.origin();let actual=*self.body().linvel();let (p,d)=self.route.nearest(new);self.progress=p;
  let rail_impulse=self.world.rail_impulse();
  if rail_impulse>25.||swept{self.rail_hold=45;}else{self.rail_hold=self.rail_hold.saturating_sub(1);}
  // State 15 is a short HUD latch backed only by the actual rail contact pair.
  self.impact=if self.rail_hold>0{4.}else{0.};
  if !new.coords.iter().all(|v|v.is_finite())||d>42.||new.y< -6.||actual.norm()>180.{self.respawn();return;}
  if self.started&&self.route.crossed(self.route.gate(self.checkpoint+1),old,new){
   self.checkpoint+=1;if self.checkpoint==4{self.finished=true;}
  }
 }
 pub fn state(&self,i:u32)->f32{
  let b=self.body();let p=self.origin();let f=b.rotation()*vector![0.,0.,1.];let q=b.rotation().quaternion();
  match i{0=>p.x,1=>p.z,2=>f.x.atan2(f.z),3=>b.linvel().norm()*3.6,4=>self.ticks as f32,5=>self.checkpoint as f32,6=>self.finished as u8 as f32,7=>self.offroad as u8 as f32,8=>self.surface as f32,9=>self.boost as f32,10=>p.y,11=>f.y.clamp(-1.,1.).asin(),12=>self.airborne as u8 as f32,13=>self.progress,14=>self.steer,15=>self.impact,16=>b.linvel().dot(&f),17..=20=>self.suspension[(i-17) as usize],21=>q.i,22=>q.j,23=>q.k,24=>q.w,_=>0.}
 }
}


#[cfg(test)]
mod handling_tests {
 use super::*;

 #[test]
 fn authored_wallrides_and_loop_finish_with_normal_input(){
  for map in 47..=49{
   let mut race=Race::new(Route::campaign(map));
   let mut inverted=false;
   for tick in 0..3600{
    // Test ordinary imperfect steering, not a centerline autopilot.
    let steer=(tick as f32*0.015).sin()*0.10;
    race.step(1.,0.,steer);
    let at=race.state(13);
    if map==49&&(32.0..36.0).contains(&at){
     let up=race.body().rotation()*vector![0.,1.,0.];
     inverted|=up.y< -0.8&&race.state(10)>34.&&race.state(12)==0.;
    }
    if race.finished{break}
   }
   assert!(race.finished&&race.checkpoint==4,"stunt map {map} stalled at {}",race.state(13));
   if map==49{assert!(inverted,"the Looping must be crossed inverted on the road");}
  }
 }

 #[test]
 fn stunt_support_is_never_available_outside_the_ribbon_or_on_ordinary_roads(){
  for map in [0,46,47,49]{
   let route=Route::campaign(map);
   let i=if map==49{34}else{56};
   let f=route.frames[i];let p=route.nodes[i].p;
   assert_eq!(route.stunt_guide(p,f.forward,f.up,24.).is_some(),map>=47);
   assert!(route.stunt_guide(p+f.up*3.,f.forward,f.up,24.).is_none());
   assert!(route.stunt_guide(p,-f.forward,f.up,24.).is_none());
  }
 }

 #[test]
 fn road_prioritizes_steering_without_exceeding_the_friction_circle(){
  let (drive,side)=grip_forces(9_000.,5_000.,4_000.,true);
  let (slippery_drive,slippery_side)=grip_forces(9_000.,5_000.,4_000.,false);
  assert!(drive>0. && side>slippery_side && drive<slippery_drive);
  assert!(drive.hypot(side)<=4_000.01);
  assert_eq!(grip_forces(100.,300.,4_000.,true),(100.,300.));
  assert_eq!(grip_forces(10.,10.,0.,false),(0.,0.));
 }

 fn controlled_slip(surface:u32)->f32{
  let nodes=std::array::from_fn(|i|Node{p:point![0.,0.,-180.+i as f32*3.],bank:0.,surface,gap:false,rail:false});
  let mut race=Race::new(Route::build(CUSTOM,nodes,false,false));
  for _ in 0..60{race.step(0.,0.,0.);}
  let b=&mut race.world.bodies[race.world.body];
  b.set_linvel(vector![5.,0.,20.],true);
  let before=race.origin().x;
  for _ in 0..48{race.step(0.7,0.,0.);}
  race.origin().x-before
 }

 #[test]
 fn braking_and_ground_landing_do_not_report_rail_contact(){
  let nodes=std::array::from_fn(|i|Node{p:point![0.,0.,-180.+i as f32*3.],bank:0.,surface:0,gap:false,rail:false});
  let mut race=Race::new(Route::build(CUSTOM,nodes,false,false));
  {
   let b=&mut race.world.bodies[race.world.body];
   let mut position=*b.position();position.translation.vector.y+=1.2;
   b.set_position(position,true);b.set_linvel(vector![0.,-5.,55.56],true);
  }
  for _ in 0..180{race.step(0.,0.6,0.);assert_eq!(race.state(15),0.);}
 }

 #[test]
 fn actual_rail_impact_sets_hud_latch(){
  let nodes=std::array::from_fn(|i|Node{p:point![0.,0.,-180.+i as f32*3.],bank:0.,surface:0,gap:false,rail:true});
  let mut race=Race::new(Route::build(CUSTOM,nodes,false,false));
  let b=&mut race.world.bodies[race.world.body];
  let mut p=*b.position();p.translation.vector.x=7.5;p.translation.vector.z+=30.;
  b.set_position(p,true);b.set_linvel(vector![9.,0.,0.],true);
  let mut hit=false;for _ in 0..40{race.step(0.,0.,0.);hit|=race.state(15)>3.;}
  assert!(hit,"expected actual rail collision");
 }

 #[test]
 fn reverse_from_rest_and_switch_back_to_forward(){
  let nodes=std::array::from_fn(|i|Node{p:point![0.,0.,-180.+i as f32*3.],bank:0.,surface:0,gap:false,rail:false});
  let mut race=Race::new(Route::build(CUSTOM,nodes,false,false));
  let b=&mut race.world.bodies[race.world.body];let mut p=*b.position();p.translation.vector.z+=60.;b.set_position(p,true);
  for _ in 0..60{race.step(0.,0.,0.);}
  let z=race.origin().z;
  for _ in 0..120{race.step(0.,1.,0.);}
  assert!(race.state(16)< -0.5&&race.origin().z<z-0.5);
  for _ in 0..240{race.step(1.,0.,0.);}
  assert!(race.state(16)>0.5);
 }

 #[test]
 fn fast_full_steering_stays_upright_and_rails_contain_car(){
  let nodes=std::array::from_fn(|i|Node{p:point![0.,0.,-180.+i as f32*3.],bank:0.,surface:0,gap:false,rail:true});
  for steer in [-1.,1.]{
   let mut race=Race::new(Route::build(CUSTOM,nodes,false,false));
   let b=&mut race.world.bodies[race.world.body];let mut p=*b.position();p.translation.vector.z+=40.;b.set_position(p,true);
   for _ in 0..60{race.step(0.,0.,0.);}
   race.world.bodies[race.world.body].set_linvel(vector![0.,0.,55.56],true);
   for _ in 0..180{race.step(1.,0.,steer);let up=race.body().rotation()*vector![0.,1.,0.];
    assert!(up.y>0.85,"car rolled over");assert!(race.origin().x.abs()<8.7,"car crossed rail");
   }
  }
 }

 #[test]
 fn tarmac_catches_a_slide_faster_than_ice(){
  let dry=controlled_slip(0).abs();
  let ice=controlled_slip(2).abs();
  assert!(dry>0. && dry<ice*0.65,"dry={dry}, ice={ice}");
 }
}
