"""Small modelling kit on top of Blender's Python API: every Impano demo image is modelled and lit here."""
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector, Matrix

def hexc(h):
    h = h.lstrip('#'); h = ''.join(x*2 for x in h) if len(h) == 3 else h; c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple((x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4) for x in c) + (1,)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear(); IMGS.clear()
MATS, IMGS = {}, {}

def mat(color='#ffffff', rough=.5, metal=0, trans=0, coat=0, sheen=0, bump=0, bscale=200, emit=0, img=None, ior=1.45, wood=False):
    key = (color, rough, metal, trans, coat, sheen, bump, bscale, emit, img, wood)
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new('m'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hexc(color)
    for k, v in (('Roughness', rough), ('Metallic', metal), ('Transmission Weight', trans), ('Coat Weight', coat), ('Sheen Weight', sheen), ('IOR', ior)):
        b.inputs[k].default_value = v
    if emit:
        b.inputs['Emission Color'].default_value = hexc(color); b.inputs['Emission Strength'].default_value = emit
    if img:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = IMGS[img]; nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if wood:
        co = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.2, 14, 14)
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 2.2; n.inputs['Detail'].default_value = 8; n.inputs['Distortion'].default_value = .6
        r = nt.nodes.new('ShaderNodeValToRGB'); c = hexc(color)
        r.color_ramp.elements[0].position = .3; r.color_ramp.elements[1].position = .72
        r.color_ramp.elements[0].color = tuple(x*.62 for x in c[:3])+(1,); r.color_ramp.elements[1].color = c
        nt.links.new(co.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs['Vector'])
        nt.links.new(n.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color'])
    if bump:
        co = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = bscale; n.inputs['Detail'].default_value = 3
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .02
        nt.links.new(co.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])
    MATS[key] = m; return m

def image(name, arr):
    """arr: HxWx3 sRGB 0..1, row 0 at the bottom."""
    h, w, _ = arr.shape; im = bpy.data.images.new(name, w, h)
    px = np.ones((h, w, 4), np.float32); px[..., :3] = arr; im.pixels.foreach_set(px.ravel()); im.pack(); IMGS[name] = im

def rgb(h): h = h.lstrip('#'); return np.array([int(h[i:i+2], 16)/255 for i in (0, 2, 4)])

def obj(mesh, m, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True):
    o = bpy.data.objects.new('o', mesh); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = rot
    if m: mesh.materials.append(m)
    if smooth:
        for p in mesh.polygons: p.use_smooth = True
    return o

def box(w, d, h, loc=(0, 0, 0), m=None, bevel=.02, rot=(0, 0, 0), seg=4):
    """Box whose base sits at loc.z."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 0, h/2), verts=bm.verts)
    b = min(bevel, w*.49, d*.49, h*.49)
    if b > 0: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=seg, profile=.5, affect='EDGES')
    me = bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free()
    o = obj(me, m, loc, rot); o.modifiers.new('wn', 'WEIGHTED_NORMAL').keep_sharp = True
    return o

def lathe(pts, m, loc=(0, 0, 0), seg=96, sub=1, rot=(0, 0, 0), ripple=None):
    """Revolve (r, z) points; u is angle and v is path length so woven textures wrap."""
    me = bpy.data.meshes.new('l'); n = len(pts); L = [0]
    for i in range(1, n): L.append(L[-1]+math.dist(pts[i], pts[i-1]))
    v = []
    for i, (r, z) in enumerate(pts):
        for s in range(seg):
            a = 2*math.pi*s/seg; rr = r*(1+(ripple(a, i/(n-1)) if ripple else 0)); v.append((rr*math.cos(a), rr*math.sin(a), z))
    f, uv = [], []
    for i in range(n-1):
        for s in range(seg):
            t = (s+1) % seg; f.append((i*seg+s, i*seg+t, (i+1)*seg+t, (i+1)*seg+s))
            uv += [(s/seg, L[i]/L[-1]), ((s+1)/seg, L[i]/L[-1]), ((s+1)/seg, L[i+1]/L[-1]), (s/seg, L[i+1]/L[-1])]
    me.from_pydata(v, [], f); lay = me.uv_layers.new()
    for i, c in enumerate(uv): lay.data[i].uv = c
    o = obj(me, m, loc, rot)
    if sub: mod = o.modifiers.new('s', 'SUBSURF'); mod.levels = mod.render_levels = sub
    return o

def cyl(r, h, loc, m, rot=(0, 0, 0), bev=.01, r2=None):
    r2 = r if r2 is None else r2; b = min(bev, h*.4, r*.4)
    return lathe([(0, 0), (r-b, 0), (r-b*.3, b*.3), (r, b), (r2, h-b), (r2-b*.3, h-b*.3), (r2-b, h), (0, h)], m, loc, sub=0, rot=rot)

def sphere(r, loc, m, scale=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=r); me = bpy.data.meshes.new('s'); bm.to_mesh(me); bm.free()
    o = obj(me, m, loc); o.scale = scale; return o

def tube(pts, r, m, loc=(0, 0, 0), cyclic=False, res=16, rot=(0, 0, 0), flat=None):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.resolution_u = res; cu.use_fill_caps = True
    if flat: cu.extrude = flat; cu.bevel_depth = r
    else: cu.bevel_depth = r
    cu.bevel_resolution = 6
    s = cu.splines.new('BEZIER'); s.bezier_points.add(len(pts)-1); s.use_cyclic_u = cyclic
    for p, c in zip(s.bezier_points, pts): p.co = c; p.handle_left_type = p.handle_right_type = 'AUTO'
    o = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = rot; cu.materials.append(m); return o

def torus(R, r, loc, m, rot=(0, 0, 0)):
    k = [(R*math.cos(a), R*math.sin(a), 0) for a in [i*math.pi/6 for i in range(12)]]
    return tube(k, r, m, loc, True, 12, rot)

def soft(w, d, h, loc, m, puff=.35, wob=.02, seed=0, rot=(0, 0, 0), cuts=5, uvtop=False):
    """Pillow / folded-cloth block: a cube smoothed by subdivision with slight hand-made wobble."""
    rnd = random.Random(seed); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co
        edge = max(abs(x), abs(y))*2
        v.co.z = z*(1-puff*edge**4); v.co.x += rnd.uniform(-1, 1)*wob; v.co.y += rnd.uniform(-1, 1)*wob; v.co.z += rnd.uniform(-1, 1)*wob
        v.co = Vector((v.co.x*w, v.co.y*d, (v.co.z+.5)*h))
    me = bpy.data.meshes.new('p'); uvl = bm.loops.layers.uv.new()
    for f in bm.faces:
        for l in f.loops: l[uvl].uv = (l.vert.co.x/w+.5, l.vert.co.y/d+.5)
    bm.to_mesh(me); bm.free(); o = obj(me, m, loc, rot); s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 2; return o

def plane(w, d, loc, m, rot=(0, 0, 0), thick=0, wave=0, nx=60, ny=40):
    v, f, uv = [], [], []
    for j in range(ny+1):
        for i in range(nx+1):
            x, y = i/nx, j/ny; v.append(((x-.5)*w, (y-.5)*d, wave*math.sin(x*9+y*4)*math.sin(y*5)))
    for j in range(ny):
        for i in range(nx):
            a = j*(nx+1)+i; f.append((a, a+1, a+nx+2, a+nx+1)); uv += [(i/nx, j/ny), ((i+1)/nx, j/ny), ((i+1)/nx, (j+1)/ny), (i/nx, (j+1)/ny)]
    me = bpy.data.meshes.new('pl'); me.from_pydata(v, [], f); lay = me.uv_layers.new()
    for i, c in enumerate(uv): lay.data[i].uv = c
    o = obj(me, m, loc, rot)
    if thick: s = o.modifiers.new('t', 'SOLIDIFY'); s.thickness = thick; s.offset = 1
    return o

class group:
    """Collect everything created inside the block so it can be moved as one piece."""
    def __init__(s, loc=(0, 0, 0), rz=0, scale=1): s.t = Matrix.Translation(loc) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Scale(scale, 4)
    def __enter__(s): s.before = set(bpy.data.objects)
    def __exit__(s, *a):
        bpy.context.view_layer.update()
        for o in set(bpy.data.objects)-s.before:
            if not o.parent: o.matrix_world = s.t @ o.matrix_world

def bounds():
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); P = []
    for o in bpy.data.objects:
        if o.type in ('MESH', 'CURVE') and not o.get('set'):
            e = o.evaluated_get(dg); me = e.to_mesh()
            if me and me.vertices:
                co = [v.co for v in me.vertices]; lo = [min(c[i] for c in co) for i in range(3)]; hi = [max(c[i] for c in co) for i in range(3)]
                P += [e.matrix_world @ Vector((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
            e.to_mesh_clear()
    return P

def studio(bg, px=(900, 900), yaw=-22, pitch=12, margin=1.22, samples=40, out='o.jpg', shift=(0, 0), gobo=False, frame=None, fov=24, key=1.0, look=None, wall=None):
    sc = bpy.context.scene; P = frame or bounds()
    lo = Vector([min(p[i] for p in P) for i in range(3)]); hi = Vector([max(p[i] for p in P) for i in range(3)])
    c = (lo+hi)/2; R = (hi-lo).length/2
    if look: c = Vector(look)
    y, p = math.radians(yaw), math.radians(pitch); d = Vector((math.sin(y)*math.cos(p), -math.cos(y)*math.cos(p), math.sin(p)))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.angle = math.radians(fov); q = (-d).to_track_quat('-Z', 'Y'); cam.rotation_euler = q.to_euler()
    asp = px[0]/px[1]; right = q @ Vector((1, 0, 0)); up = q @ Vector((0, 1, 0)); th = math.tan(math.radians(fov)/2); tx, ty = (th, th/asp) if asp >= 1 else (th*asp, th)
    D = 0
    for pt in P:
        v = pt-c; D = max(D, abs(v.dot(right))/tx+v.dot(d), abs(v.dot(up))/ty+v.dot(d))
    cam.location = c+d*D*margin; cam.data.shift_x, cam.data.shift_y = shift; cam.data.clip_end = 500
    # seamless sweep
    S = R*30; back = R*2.2; r = R*1.6; prof = [(-S, 0)]+[(back+r*math.sin(a), r-r*math.cos(a)) for a in [i*math.pi/2/14 for i in range(15)]]+[(back+r, S)]
    v = [(x, yy, z+lo.z) for yy, z in prof for x in (-S, S)]; f = [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(prof)-1)]
    me = bpy.data.meshes.new('bg'); me.from_pydata(v, [], f); o = obj(me, mat(bg, .95), (c.x, c.y, 0), (0, 0, y*.6)); o['set'] = 1
    def area(loc, size, power, col):
        l = bpy.data.lights.new('a', 'AREA'); l.size = size*R; l.energy = power*R*R*key; l.color = col; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o)
        o.location = c+Vector(loc)*R; o.rotation_euler = (c-o.location).to_track_quat('-Z', 'Y').to_euler()
    if gobo:
        l = bpy.data.lights.new('s', 'SUN'); l.energy = 3.6*key; l.angle = .018; l.color = (1, .87, .7); s = bpy.data.objects.new('s', l); sc.collection.objects.link(s); s.rotation_euler = (math.radians(50), 0, math.radians(-48))
        area((-2.4, -2.6, 2.6), 3, 38, (1, .95, .88))
    else:
        area((-2.6, -2.2, 3.0), 2.2, 150, (1, .96, .9)); area((3, -2.4, 1.2), 3, 26, (.95, .97, 1)); area((1.6, 2.0, 3.0), 1.6, 50, (1, .93, .85))
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bgN = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bgN.inputs[0].default_value = (1, .97, .93, 1); bgN.inputs[1].default_value = .42 if gobo else .5
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.max_bounces = 8
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .35
    sc.render.resolution_x, sc.render.resolution_y = px; sc.render.threads_mode = 'FIXED'; sc.render.threads = 4
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90; sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
