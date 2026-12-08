import bpy, math, sys, os, struct
from mathutils import Vector
from math import sin,cos,pi
OUT=os.path.dirname(os.path.abspath(__file__))
def mat(name,c,rough,metal=0):
    m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
    return m
def gp(p):return (p[0],-p[2],p[1])
def mesh(name,verts,faces,m,smooth=False):
    data=bpy.data.meshes.new(name);data.from_pydata([gp(v) for v in verts],[],faces);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(m)
    for p in data.polygons:p.use_smooth=smooth
    return o
def loft(name,sections,m,n):
    verts=[]
    for z,w,y,h in sections:
        verts.extend([(cos(i*2*pi/n)*w,y+sin(i*2*pi/n)*h,z) for i in range(n)])
    faces=[tuple(range(n-1,-1,-1))]
    for j in range(len(sections)-1):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    faces.append(tuple((len(sections)-1)*n+i for i in range(n)))
    return mesh(name,verts,faces,m,True)
def cube(name,center,dim,m,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=gp(center));o=bpy.context.object;o.name=name;o.dimensions=(dim[0],dim[2],dim[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(m)
    if bevel:
        b=o.modifiers.new('Precision edge radii','BEVEL');b.width=bevel;b.segments=2
    return o
def tube(name,a,b,r,m,n):
    a=Vector(gp(a));b=Vector(gp(b));d=b-a
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=d.length,location=(a+b)*.5)
    o=bpy.context.object;o.name=name;o.rotation_euler=d.to_track_quat('Z','Y').to_euler();o.data.materials.append(m)
    for p in o.data.polygons:p.use_smooth=len(p.vertices)==4
    return o
def wing(name,z,y,width,chord,m,n):
    # extruded cambered airfoil, closed and tapered at tips
    profile=[(-.5,0),(-.42,.032),(-.22,.052),(.02,.045),(.3,.012),(.5,-.009),(.25,-.016),(-.15,-.021),(-.42,-.012)]
    verts=[];sections=[(-width/2,.83),(-width*.45,1),(width*.45,1),(width/2,.83)]
    for x,s in sections:verts.extend([(x,y+v*s,z+u*chord*s) for u,v in profile])
    k=len(profile);faces=[tuple(range(k-1,-1,-1))]
    for j in range(3):
        for i in range(k):faces.append((j*k+i,j*k+(i+1)%k,(j+1)*k+(i+1)%k,(j+1)*k+i))
    faces.append(tuple(3*k+i for i in range(k)));return mesh(name,verts,faces,m,True)
def build(high):
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    for data in list(bpy.data.meshes):
        if data.users==0:bpy.data.meshes.remove(data)
    for m in list(bpy.data.materials):
        if m.users==0:bpy.data.materials.remove(m)
    n=24 if high else 12;wn=40 if high else 20
    paint=mat('Factory midnight blue',(.12,.19,.29),.23,.38)
    stripe=mat('Scarlet racing stripe',(.78,.09,.075),.28,.25)
    carbon=mat('Carbon composite',(.045,.052,.065),.42,.15)
    tire=mat('Slick rubber',(.035,.038,.042),.8)
    metal=mat('Titanium and alloy',(.38,.42,.46),.24,.82)
    helmet=mat('Helmet ceramic',(.86,.87,.82),.25)
    visor=mat('Visor',(.025,.055,.08),.12,.62)
    red=mat('Rain light',(.85,.035,.02),.3)
    loft('Monocoque', [(-2.2,.23,.33,.15),(-1.64,.52,.39,.25),(-.85,.57,.45,.28),(-.27,.46,.50,.30),(.38,.33,.46,.25),(1.05,.25,.36,.19),(1.65,.18,.30,.13),(2.28,.12,.27,.075)],paint,n)
    loft('Engine cowling',[(-1.64,.14,.56,.11),(-1.12,.24,.77,.24),(-.66,.25,.91,.26),(-.32,.19,.82,.16)],paint,n)
    loft('Nose stripe',[(.65,.10,.65,.012),(1.3,.085,.48,.012),(2.23,.052,.35,.01)],stripe,n)
    cube('Carbon floor',(0,.15,-.31),(1.64,.1,2.38),carbon,.025)
    cube('Rear diffuser',(0,.19,-1.89),(1.34,.19,.61),carbon,.025)
    for side in (-1,1):
        tag='L' if side<0 else 'R'
        o=loft('Sidepod '+tag,[(-1.45,.14,.27,.1),(-1.02,.29,.36,.22),(-.48,.34,.38,.24),(.22,.25,.36,.18),(.42,.12,.32,.11)],paint,n);o.location.x=side*.63
        cube('Intake '+tag,(side*.65,.35,.40),(.43,.21,.045),carbon,.02)
        cube('Sidepod accent '+tag,(side*.65,.59,-.18),(.36,.035,.7),stripe,.012)
        for z,r,w in [(1.28,.35,.29),(-1.34,.38,.39)]:
            wh='wheel_'+tag+('_front' if z>0 else '_rear')
            x=side*.99;y=r+.035
            profile=[(-.5,.77),(-.49,.88),(-.44,.97),(-.30,1),(.30,1),(.44,.97),(.49,.88),(.5,.77)]
            vs=[(x+u*w,y+cos(i*2*pi/wn)*r*v,z+sin(i*2*pi/wn)*r*v) for u,v in profile for i in range(wn)]
            faces=[(j*wn+i,j*wn+(i+1)%wn,(j+1)*wn+(i+1)%wn,(j+1)*wn+i) for j in range(len(profile)-1) for i in range(wn)]
            mesh(wh+'_tire',vs,faces,tire,True)
            tube(wh+'_rim',(x-w*.49,y,z),(x+w*.49,y,z),r*.69,carbon,wn)
            for s in (-1,1):
                face=x+s*w*.51
                tube(wh+'_hub',(face,y,z),(face+s*.024,y,z),r*.16,metal,n)
                for k in range(10 if high else 5):
                    a=k*2*pi/(10 if high else 5)
                    tube(wh+'_spoke',(face,y,z),(face,y+cos(a)*r*.60,z+sin(a)*r*.60),.023,metal,8 if high else 5)
            for zz in (-.29,.26):
                tube('Upper wishbone '+wh,(side*.25,.45,z+zz),(side*.84,.40,z),.027,carbon,10 if high else 6)
                tube('Lower wishbone '+wh,(side*.31,.23,z+zz),(side*.84,.30,z),.024,carbon,10 if high else 6)
            tube('Pushrod '+wh,(side*.31,.51,z),(side*.80,.30,z),.024,metal,10 if high else 6)
        cube('Front endplate '+tag,(side*.98,.27,2.03),(.065,.31,.51),carbon,.012)
        cube('Rear endplate '+tag,(side*.75,.87,-1.98),(.07,.53,.58),carbon,.018)
        cube('Mirror '+tag,(side*.47,.82,.15),(.18,.10,.19),paint,.025)
        tube('Mirror stalk '+tag,(side*.33,.67,.10),(side*.47,.82,.15),.017,carbon,8)
    wing('Front mainplane',2.08,.22,1.98,.49,carbon,n)
    wing('Front flap',1.97,.36,1.83,.24,stripe,n)
    wing('Rear mainplane',-1.97,.88,1.5,.47,paint,n)
    wing('Rear flap',-2.03,1.08,1.5,.27,stripe,n)
    for s in (-1,1):cube('Rear wing upright',(s*.32,.65,-1.97),(.065,.44,.17),carbon,.009)
    loft('Cockpit recess',[(-.53,.29,.72,.10),(-.16,.33,.73,.11),(.26,.26,.65,.08)],carbon,n)
    loft('Driver helmet',[(-.42,.09,.94,.13),(-.3,.21,1.0,.22),(-.07,.22,1.0,.21),(.13,.14,.96,.15)],helmet,n)
    loft('Helmet visor',[(.035,.19,1.035,.075),(.145,.13,1.035,.055)],visor,n)
    halo=[(-.37,.75,-.53),(-.39,1.11,-.29),(-.32,1.20,.04),(0,1.18,.34),(.32,1.20,.04),(.39,1.11,-.29),(.37,.75,-.53)]
    for a,b in zip(halo,halo[1:]):tube('Halo',a,b,.035,carbon,12 if high else 8)
    tube('Halo central',(0,.64,.64),(0,1.18,.34),.035,carbon,12 if high else 8)
    cube('Rain light',(0,.43,-2.25),(.19,.12,.035),red,.008)
    bpy.context.scene.unit_settings.system='METRIC'
def write_native(path):
    deps=bpy.context.evaluated_depsgraph_get();objects=[o for o in bpy.context.scene.objects if o.type=='MESH'];raw=bytearray();ranges=[]
    def add(o):
        e=o.evaluated_get(deps);me=e.to_mesh();me.calc_loop_triangles()
        for t in me.loop_triangles:
            c=tuple(o.data.materials[t.material_index].diffuse_color[:3]) if len(o.data.materials) else (.5,.5,.5)
            for index in t.vertices:
                p=e.matrix_world@me.vertices[index].co;raw.extend(struct.pack('<6f',p.x,p.z,-p.y,*c))
        e.to_mesh_clear()
    for o in objects:
        if not o.name.startswith('wheel_'):add(o)
    for side in (-1,1):
        for z,r in [(1.28,.35),(-1.34,.38)]:
            prefix='wheel_'+('L' if side<0 else 'R')+('_front' if z>0 else '_rear')
            start=len(raw)//4
            for o in objects:
                if o.name.startswith(prefix):add(o)
            ranges.append((start,len(raw)//4,side*.99,r+.035,z,r,int(z>0)))
    with open(path,'wb') as f:
        f.write(b'THM1');f.write(struct.pack('<II',len(raw)//24,len(ranges)))
        for row in ranges:f.write(struct.pack('<IIffffI',*row))
        f.write(raw)
def export(name,high):
    build(high);write_native(os.path.join(OUT,name+'.mesh'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,name+'.glb'),export_format='GLB',export_apply=True)
    if high:bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'formula.blend'),compress=True)
export('formula-high',True);export('formula-low',False)
print('TRACKHANIA_ASSETS',[(p,os.path.getsize(os.path.join(OUT,p))) for p in os.listdir(OUT) if p.endswith(('.blend','.glb','.mesh'))])
