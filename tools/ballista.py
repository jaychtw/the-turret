"""Fixed-sight Post I mechanism. 24 poses at 410 ms per cycle.
blender -b --factory-startup --python tools/ballista.py -- 0 23 16
The native Blender 5.3 scene uses a horizontally aligned perspective camera.
The full game has a 1672 x 941 field. Render only the moving assembly.
"""
import bpy, sys, math, os
from mathutils import Vector
from math import sin, cos, pi, sqrt
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
first,last,samples=(int(i) for i in (args+['0','23','16'][len(args):]))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.device='CPU'
sc.cycles.samples=samples
sc.cycles.use_denoising=True
sc.cycles.max_bounces=3
sc.cycles.diffuse_bounces=2
sc.cycles.glossy_bounces=2
sc.cycles.seed=431
sc.render.film_transparent=True
sc.render.resolution_x=960
sc.render.resolution_y=512
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_mode='RGBA'
sc.render.use_persistent_data=True
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.view_settings.exposure=-.48
sc.world=bpy.data.worlds.new('Courtyard bounce')
sc.world.color=(.24,.202,.218)
S=.01
def p(pos):return Vector(pos)*S
def link(name,data=None,parent=None,at=(0,0,0)):
    o=bpy.data.objects.new(name,data);sc.collection.objects.link(o)
    o.parent=parent;o.location=p(at);return o
cam=link('Fixed POV',bpy.data.cameras.new('Lens'),at=(0,-1300,620))
sc.camera=cam;cam.rotation_euler.x=pi*.5
cam.data.lens=1300*36/960;cam.data.shift_y=(200-685)/960
def lamp(name,pos,color,size,watts,target=(0,275,10),height=None):
    light=bpy.data.lights.new(name,'AREA')
    light.energy=watts;light.color=color
    light.shape='RECTANGLE';light.size=size*S;light.size_y=(height or size)*S
    o=link(name,light,at=pos);o.rotation_euler=(p(target)-o.location).to_track_quat('-Z','Y').to_euler()
lamp('Western sun',(-650,1180,710),(1,.52,.21),240,3620)
lamp('Horizon',(-310,1000,350),(1,.65,.38),930,950,height=250)
lamp('Open sky',(280,-130,910),(.63,.72,1),790,940)
lamp('Torch right',(1090,-290,480),(1,.58,.31),220,1640)
lamp('Torch left',(-1070,-246,430),(1,.63,.32),240,2040)
lamp('Stone bounce',(110,-1060,178),(.82,.76,.78),780,470)
def material(name,dark,bright,metal,rough,scale=(1,1,1),grain=14,bump=.18):
    m=bpy.data.materials.new(name);m.use_nodes=True
    nodes=m.node_tree.nodes;wire=m.node_tree.links.new
    bs=nodes.get('Principled BSDF')
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    coord=nodes.new('ShaderNodeTexCoord');v=nodes.new('ShaderNodeVectorMath')
    v.operation='MULTIPLY';v.inputs[1].default_value=scale;wire(coord.outputs['Object'],v.inputs[0])
    noise=nodes.new('ShaderNodeTexNoise')
    for key,val in [('Scale',grain),('Roughness',.67),('Detail',4),('Distortion',.36)]:noise.inputs[key].default_value=val
    wire(v.outputs[0],noise.inputs['Vector'])
    ramp=nodes.new('ShaderNodeValToRGB')
    for e,t,c in zip(ramp.color_ramp.elements,[.29,.71],[dark,bright]):
        e.position=t;e.color=(*c,1)
    wire(noise.outputs['Fac'],ramp.inputs[0]);wire(ramp.outputs[0],bs.inputs['Base Color'])
    b=nodes.new('ShaderNodeBump');b.inputs['Strength'].default_value=bump;b.inputs['Distance'].default_value=.006
    wire(noise.outputs['Fac'],b.inputs['Height']);wire(b.outputs['Normal'],bs.inputs['Normal'])
    return m
oak=material('Quarter sawn oak',(.021,.005,.002),(.255,.094,.023),0,.57,(.28,7,5),8,.39)
shaft=material('Waxed ash',(.077,.02,.002),(.35,.132,.032),0,.54,(6,.29,5),5,.33)
front=material('Stained oak',(.019,.005,.002),(.256,.076,.02),0,.48,(7,6,.44),5,.24)
rope=material('Twisted flax',(.143,.042,.011),(.438,.208,.085),0,.7,(2,2,2),19,.22)
iron=material('Forged iron',(.011,.009,.009),(.092,.083,.087),.71,.37)
polished=material('Worn edges',(.039,.033,.029),(.23,.184,.157),.85,.365,(3,3,3),10,.36)
gold=material('Old bronze',(.09,.027,.003),(.55,.232,.056),.74,.39)
red=material('Dyed vane',(.12,.012,.001),(.59,.098,.006),.06,.53,(.4,7,5),9)
black=material('Oiled recess',(.004,.002,.001),(.03,.018,.01),.34,.66)
def mesh(name,verts,faces,mat,par=None,at=(0,0,0),bevel=0):
    data=bpy.data.meshes.new(name);data.from_pydata([p(v) for v in verts],[],faces);data.update()
    data.materials.append(mat);o=link(name,data,par,at)
    if bevel:
        b=o.modifiers.new('Rounded working edges','BEVEL');b.width=bevel*S;b.segments=3;b.harden_normals=True
        o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o
def box(pos,dims,mat,b=1,par=None,name='Joinery'):
    x,y,z=[v*.5 for v in dims]
    verts=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    return mesh(name,verts,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,par,pos,b)
def cyl(pos,r,length,mat,axis='Y',par=None,b=.6,n=24,r2=None):
    verts=[];faces=[]
    for k,rad in enumerate([r,r if r2 is None else r2]):
        for i in range(n):
            t=2*pi*i/n;verts.append((rad*cos(t),rad*sin(t),length*(k-.5)))
    for i in range(n):faces.append((i,(i+1)%n,(i+1)%n+n,i+n))
    faces.extend([tuple(reversed(range(n))),tuple(range(n,2*n))])
    o=mesh('Turning',verts,faces,mat,par,pos,b)
    o.rotation_euler={'Y':(-pi/2,0,0),'X':(0,pi/2,0),'Z':(0,0,0)}[axis];return o
def bar(a,b,w,h,m,bvl=1,par=None):
    a,b=Vector(a),Vector(b);d=b-a
    ob=box((a+b)*.5,(d.length,w,h),m,bvl,par)
    ob.rotation_euler=d.to_track_quat('X','Z').to_euler();return ob
# The fixed braces run under the active string. Their inlay and two
# compression bands make them read as a rigid, laminated part of the stock.
def project_back(px,py,z):
    q=(620-z)/(py-200)
    return Vector(((px-835)*q,1300*(q-1),z))
drums=[]
for s in [-1,1]:
    a=project_back(835+s*27,775,-38);b=project_back(835+s*431,686,-38)
    bar(a,b,42,24,oak,3)
    for h in [-12,12]:bar(a+Vector((0,h,12)),b+Vector((0,h,12)),2,1.8,gold,.4)
    for t in [.17,.48,.85,.98]:
        pt=a.lerp(b,t);d=(b-a).normalized()
        bar(pt-d*10,pt+d*10,47,29,iron,2)
        cyl(pt+Vector((0,0,15)),5,4,gold,'Z',b=1,n=8)
    for t in [.22,.76]:
        pt=a.lerp(b,t);cyl(pt+Vector((0,0,13)),4,3,polished,'Z',b=1,n=8)
    # Rotating sheaves keep the tension line under the flanges.
    x=s*535;y=375
    cyl((x,y,-10),18,74,iron,'Z')
    cyl((x,y,-31),25,14,gold,'Z')
    box((x,374,-17),(61,60,23),iron,5)
    cyl((x,y,0),27,9,gold,'Z')
    for f in [-1,1]:
        cyl((x+f*19,y-32,-16),6,5,polished,'Y',n=8)
    wheel=link('String drum',at=(x,y,20));drums.append((wheel,s))
    cyl((0,0,0),22,27,front,'Z',wheel)
    for z in [-14,14]:
        cyl((0,0,z),29,7,iron,'Z',wheel,1.8)
        cyl((0,0,z+3.4),21,2,gold,'Z',wheel)
    cyl((0,0,21),13,8,polished,'Z',wheel,1,n=8)
    for u in range(5):cyl((15*cos(u*1.2566),15*sin(u*1.2566),19),2.5,3,iron,'Z',wheel,n=8)
# Center track runs into a raised iron sight bridge. Its front lip hides
# the tip of the old painted stock with the magazine empty.
box((0,368,-23),(110,1040,44),iron,5)
box((0,405,0),(51,1064,9),black,3)
box((0,342,-88),(126,1010,48),front,5)
box((0,322,-42),(148,790,35),front,6)
for s in [-1,1]:
    box((s*46,366,-1),(20,1032,32),iron,3)
    box((s*47,361,15),(4,996,2),polished,.45)
    box((s*31,389,1),(12,1016,15),iron,2)
    box((s*20,402,4),(5,1020,8),gold,1)
    for j in range(7):
        y=-92+147*j
        cyl((s*47,y,16),5,3,iron,'Z',b=.8,n=12)
        cyl((s*47,y,18),2.4,2,polished,'Z',b=.4,n=6)
box((0,918,-4),(116,66,40),iron,5)
box((0,946,4),(107,14,15),polished,3)
for s in [-1,1]:
    box((s*44,923,25),(23,61,31),iron,3)
    box((s*44,923,42),(17,54,5),gold,1)
# Gear teeth are part of the same animated object as each windlass.
winches=[]
for s in [-1,1]:
    axle=link('Windlass',at=(s*184,-10,-31));winches.append((axle,s))
    cyl((0,0,0),79,35,iron,'X',axle,3,n=48)
    for x in [-15,15]:cyl((x,0,0),75,8,polished,'X',axle,1.3,n=48)
    for i in range(22):
        a=i*pi/11
        tooth=box((0,83*cos(a),83*sin(a)),(38,15,15),iron,2.6,axle);tooth.rotation_euler.x=a
        if i%11==0:
            box((0,91*cos(a),91*sin(a)),(19,2,8),gold,1,axle).rotation_euler.x=a
    cyl((0,0,0),48,51,gold,'X',axle,3)
# The bolt magazine is a spring follower with a side transfer shoe.
mag=link('Magazine',at=(-169,220,0))
box((0,51,228),(83,42,215),black,3,mag)
for s in [-1,1]:
    box((s*36,18,222),(14,65,233),front,2,mag)
    box((s*36,-16,220),(8,5,227),iron,1,mag)
    for z in [146,303]:
        cyl((s*36,-19,z),3.8,6,gold,'Y',mag,n=8)
box((0,9,323),(107,74,19),iron,2,mag)
box((0,-30,323),(62,3,3),gold,.5,mag)
for s in [-1,1]:
    box((s*42,20,214),(21,61,213),front,2,mag)
    for z in [123,323]:
        box((s*43,-10,z),(25,39,25),iron,3,mag)
        cyl((s*43,-32,z),6.5,7,polished,'Y',mag,b=1,n=8)
    cyl((s*37,9,334),6.3,4,polished,'Z',mag,n=8)
box((0,7,112),(96,61,24),iron,3,mag)
stack=[]
for i in range(8):
    shell=link('Quarrel reserve',parent=mag);stack.append(shell)
    cyl((0,37,0),12.3,84,shaft,'Y',shell,b=1)
    cyl((0,-5,0),10.6,8,iron,'Y',shell)
    cyl((0,-10,0),6.8,3,gold,'Y',shell)
    cyl((0,-12,0),3,3,black,'Y',shell)
    for s in [-1,1]:box((s*16,12,0),(14,32,7),red,1,shell)
# Bolt geometry, including three separate vanes and a faceted, socketed head.
bolt=link('Bolt in flight / on loader')
cyl((0,456,0),11,898,shaft,'Y',bolt,1)
for y,r,l,m in [(6,14,12,polished),(18,13,12,gold),(31,12,14,iron),(206,12,11,gold),(884,12,28,iron),(904,14,9,gold)]:
    cyl((0,y,0),r,l,m,'Y',bolt)
for a in [0,pi*.5,pi]:
    o=link('Copper fletching',parent=bolt);o.rotation_euler.y=-a
    v=[(8,40,0),(32,26,0),(29,106,0),(9,204,0)]
    for side in [-1,1]:
        u=[(x,y,side*1.6) for x,y,z in v]
        mesh('Quarrel vanes',u,[(0,1,2,3)],red,o)
        for j in range(7):bar((10,38+j*20,side*1.8),(29,26+j*15,side*1.8),2.2,2.1,gold,.25,o)
cyl((0,965,0),34,118,gold,'Y',bolt,b=.8,n=4,r2=.4)
cyl((0,921,0),26,33,gold,'Y',bolt,b=.7,n=4,r2=22)
# Sliding carrier attached to the inside of the magazine. Two guided
# pistons stay below the shaft; the fork retracts as the latch captures it.
sled=link('Transfer fork')
for y in (290,600):
    box((0,y,123),(36,31,17),iron,3,sled)
    for x in [-13,13]:
        box((x,y,136),(8,24,20),polished,2,sled)
        cyl((x,y-13,130),3.5,4,gold,'Y',sled,n=8)
    cyl((-143,y,121),12,87,iron,'X',b=1.5)
    cyl((-99,y,121),14,11,gold,'X',b=1)
bars=[]
for y in (290,600):
    bars.append(cyl((0,y,121),8,100,polished,'X',b=0))
# The two catch dogs follow the moving cord and separate when released.
dog=link('Sliding nut')
box((0,0,-3),(51,36,20),iron,3,dog)
for s in [-1,1]:
    box((s*17,-6,10),(11,23,36),iron,2,dog)
    cyl((s*17,-19,14),4,4,gold,'Y',dog,n=8)
    box((s*17,-6,28),(10,27,4),polished,.8,dog)
cyl((0,-22,0),7,10,gold,'Y',dog)
# One helical curve per strand. Reuse the curves for all poses.
def string(s):
    ropeData=bpy.data.curves.new('Triple lay hemp','CURVE')
    ropeData.dimensions='3D';ropeData.bevel_depth=.031;ropeData.bevel_resolution=2
    ropeData.materials.append(rope)
    for i in range(3):
        l=ropeData.splines.new('POLY');l.points.add(389)
    link('Cord',ropeData)
    def update(y):
        p0=Vector((0,y-5,21));p1=Vector((535*s,349,21))
        axis=(p1-p0).normalized();normal=Vector((-axis.y,axis.x,0))
        for i,l in enumerate(ropeData.splines):
            for j,point in enumerate(l.points):
                t=j/389;phase=2*pi*(i/3+t*17)
                v=p0.lerp(p1,t)+normal*(cos(phase)*3.52)+Vector((0,0,sin(phase)*3.52))
                point.co=(*p(v),1)
    return update
strings=[string(-1),string(1)]
def ease(x):
    x=max(0,min(1,x));return x*x*(3-2*x)
def setpose(i):
    f=i/24
    # A fast launch, a slight return oscillation, windlass take-up,
    # ratchet catch, lateral transfer, then the drop onto the track.
    stroke=385*(sin(pi*.5*min(1,f/.117))**2)
    stroke+=12*sin((f-.117)*59)*math.exp(-19*max(0,f-.117)) if f>.117 else 0
    draw=ease((f-.17)/.505)
    stroke*=1-draw
    dog.location.y=(stroke-17)*S
    for update in strings:update(stroke)
    for o,s in drums:o.rotation_euler.z=s*stroke*.0078
    for o,s in winches:o.rotation_euler.x=-draw*pi
    transfer=ease((f-.585)/.226)
    drop=ease((f-.79)/.127)
    travel=ease((f-.585)/.226)*(1-ease((f-.785)/.099))
    sled.location.x=(-132+125*travel)*S
    for barOb in bars:
        length=max(.02,132*travel)
        barOb.scale.z=length/100
        barOb.location.x=(-139+length/2)*S
    if f<.119:bolt.location=p((0,stroke*1.035,21))
    else:bolt.location=p((-169*(1-transfer),215*(1-transfer),145-124*drop))
    if .119<=f<.585:bolt.location.x=50
    for j,o in enumerate(stack):
        advance=ease((f-.695)/.17)
        o.location.z=(145+25*(j-advance))*S
        if (j==0 and f>=.585) or (j==7 and advance<.50):o.location.x=50
        else:o.location.x=0
dirpath=os.path.join(os.path.dirname(os.path.realpath(__file__)),'../dist/rig')
os.makedirs(dirpath,exist_ok=True)
for i in range(first,last+1):
    setpose(i)
    sc.render.filepath=os.path.join(dirpath,'pose%02d.png'%i)
    bpy.ops.render.render(write_still=True)
