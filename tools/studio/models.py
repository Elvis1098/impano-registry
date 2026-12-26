"""The demo catalogue, modelled at roughly real size (metres)."""
from kit import *
import numpy as np, math, random
STEEL = dict(color='#c9c8c4', rough=.28, metal=1); BLACK = dict(color='#1b1a19', rough=.35); BRASS = dict(color='#c79a4b', rough=.25, metal=1)
OAK = dict(color='#c89a68', rough=.5, wood=True); WALNUT = dict(color='#7a4d30', rough=.45, wood=True); WHITE = dict(color='#f1eee8', rough=.35)
def M(d, **k): return mat(**{**d, **k})

# ---- woven patterns -------------------------------------------------------
def pat(name, base, bands, h=512, w=1024, coil=70, noise=.05):
    """Zigzag bands on coiled fibre. bands: (v0, v1, repeats, colour, thickness)."""
    v, u = np.mgrid[0:h, 0:w]; v = v/h; u = u/w; a = np.ones((h, w, 3))*rgb(base)
    for v0, v1, n, c, th in bands:
        t = np.abs(((u*n) % 1)*2-1); z = v0+(v1-v0)*t
        a[np.abs(v-z) < th] = rgb(c)
    if coil: a *= (1-.13*(np.sin(v*coil*2*np.pi) < -.5))[..., None]
    a *= 1+noise*(np.random.default_rng(3).random((h, w, 1))-.5)*2
    image(name, np.clip(a, 0, 1))
def imigongo(name, cols=('#1f1a17', '#f2ece1', '#7d2f2a', '#b9a48c'), h=700, w=900, k=6):
    y, x = np.mgrid[0:h, 0:w]; x = x/w; y = y/h
    d = np.abs(((x*3) % 1)*2-1)+np.abs(((y*2) % 1)*2-1); idx = (np.floor(d*k)).astype(int) % len(cols)
    image(name, np.array([rgb(c) for c in cols])[idx])
def stripes(name, base, c, n=9, th=.12, h=256, w=512):
    y = np.mgrid[0:h, 0:w][0]/h; a = np.ones((h, w, 3))*rgb(base); a[((y*n) % 1) < th] = rgb(c); image(name, a)

def basket(s=1, base='#ead9b8', c='#5c1f28', c2='#1f1a17', loc=(0, 0, 0), lid=True):
    k = f'bk{base}{c}'
    if k not in IMGS: pat(k, base, [(.42, .62, 12, c, .035), (.52, .72, 12, c, .018), (.36, .52, 12, c2, .012)], coil=34); pat(k+'l', base, [(.12, .45, 9, c, .035), (.3, .62, 9, c2, .014)], coil=30)
    with group(loc, 0, s):
        lathe([(0, 0), (.09, 0), (.125, .02), (.15, .07), (.158, .12), (.148, .17), (.125, .2), (.118, .2), (.11, .19)], mat(rough=.8, img=k, bump=.5, bscale=90), sub=2)
        if lid:
            lathe([(.13, .198), (.142, .205), (.138, .225), (.105, .29), (.062, .36), (.028, .42), (.012, .455), (.014, .47), (.009, .485), (0, .488)], mat(rough=.8, img=k+'l', bump=.5, bscale=90), sub=2)

def gift(w, d, h, paper, ribbon, loc=(0, 0, 0), rz=0, bow=True):
    P = mat(paper, .55, bump=.05, bscale=30); R = mat(ribbon, .32, sheen=.5)
    with group(loc, rz):
        box(w, d, h*.8, (0, 0, 0), P, .004); box(w*1.03, d*1.03, h*.24, (0, 0, h*.78), P, .004)
        t = min(w, d)*.11; e = .003; H = h*1.02
        for a, b in ((t, d*1.03+2*e), (w*1.03+2*e, t)): box(a, b, H+e, (0, 0, 0), R, .001)
        if bow:
            z = H+.004; s = min(w, d)*.34
            for a in (.5, .5+math.pi, 2.3, 2.3+math.pi):
                c, n = math.cos(a), math.sin(a)
                tube([(0, 0, z), (c*s*.6, n*s*.6, z+s*.5), (c*s*1.05, n*s*1.05, z+s*.35), (c*s*.7, n*s*.7, z+s*.04), (0, 0, z+.004)], .0015, R, flat=t*.42)
            sphere(t*.5, (0, 0, z+t*.35), R, (1, 1, .8))

def plant(loc=(0, 0, 0), s=1, pot='#b5654a', n=16, seed=4):
    r = random.Random(seed); g = mat('#2f5a3a', .4, coat=.3)
    with group(loc, 0, s):
        lathe([(0, 0), (.1, 0), (.115, .02), (.145, .24), (.15, .25), (.14, .25), (.13, .22), (0, .22)], mat(pot, .8, bump=.15, bscale=60), sub=1)
        for i in range(n):
            a = i*2.4; L = r.uniform(.3, .62); lean = r.uniform(.12, .5); x, y = math.cos(a), math.sin(a); H = .22+L
            tube([(0, 0, .2), (x*lean*.3, y*lean*.3, .2+L*.6), (x*lean*.6, y*lean*.6, H)], .005, g)
            me = bpy.data.meshes.new('leaf'); V, F = [], []; N = 10; W = r.uniform(.05, .085); LL = r.uniform(.2, .3)
            for j in range(N+1):
                t = j/N; ww = W*math.sin(math.pi*min(1, t*.96+.03))**.7
                for k2 in (-1, 0, 1): V.append((LL*t, k2*ww, .06*math.sin(t*2.6)-abs(k2)*-.018))
            for j in range(N):
                for k2 in (0, 1): q = j*3+k2; F.append((q, q+1, q+4, q+3))
            me.from_pydata(V, [], F); o = obj(me, g, (x*lean*.6, y*lean*.6, H), (0, r.uniform(-.7, .15), a)); q = o.modifiers.new('s', 'SUBSURF'); q.levels = q.render_levels = 2

# ---- catalogue ------------------------------------------------------------
def fridge():
    B = M(STEEL, color='#b9b9b6', rough=.33); D = M(BLACK, rough=.6)
    box(.7, .62, 1.78, (0, .03, .03), D, .01); box(.7, .06, 1.1, (0, -.31, .05), B, .014); box(.7, .06, .62, (0, -.31, 1.165), B, .014)
    for z, h in ((.72, .4), (1.2, .32)):
        box(.024, .03, h, (-.29, -.385, z), M(STEEL, rough=.18), .008)
        for q in (z+.03, z+h-.05): box(.02, .04, .02, (-.29, -.35, q), M(STEEL), .003)
    box(.12, .004, .05, (.2, -.342, 1.62), mat('#101010', .1, coat=1), .002)
def washer():
    W = M(WHITE); box(.6, .58, .85, (0, 0, .015), W, .018); box(.585, .01, .12, (0, -.29, .73), mat('#e2dfd8', .3), .004)
    h = math.pi/2
    lathe([(.235, 0), (.235, .03), (.215, .045), (.175, .045), (.165, .03)], M(STEEL, rough=.2), (0, -.285, .4), rot=(h, 0, 0)); sphere(.17, (0, -.29, .4), mat('#23282b', .05, coat=1), (1, .28, 1))
    cyl(.032, .025, (.02, -.292, .79), M(STEEL), (h, 0, 0)); box(.13, .006, .045, (.17, -.295, .768), mat('#0d0f10', .1, coat=1), .002); box(.15, .006, .07, (-.2, -.295, .755), mat('#f7f5f0', .4), .004)
def cooker():
    B = M(STEEL, color='#bdbcb8', rough=.35); K = M(BLACK, rough=.3); h = math.pi/2
    box(.6, .58, .85, (0, 0, .03), B, .008); box(.5, .012, .36, (0, -.292, .25), mat('#0f1011', .06, coat=1), .012); tube([(-.24, -.34, .68), (.24, -.34, .68)], .011, M(STEEL, rough=.15))
    for x in (-.22, .22): box(.02, .05, .02, (x, -.315, .67), M(STEEL), .003)
    for i in range(5): cyl(.022, .03, (-.2+i*.1, -.29, .8), K, (h, 0, 0))
    box(.58, .56, .012, (0, 0, .88), K, .004)
    for x in (-.15, .15):
        for y in (-.13, .13):
            cyl(.045, .016, (x, y, .89), M(STEEL, rough=.4)); cyl(.03, .01, (x, y, .905), K)
            for a in range(4): box(.09, .009, .012, (x+.055*math.cos(a*h), y+.055*math.sin(a*h), .92), K, .002, (0, 0, a*h))
    for x in (-.15, .15):
        for q in ((-.12, -.25), (.12, -.25), (-.12, .25), (.12, .25)): box(.01, .01, .04, (x+q[0], q[1], .885), K, .002)
        for y in (-.25, 0, .25): box(.26, .01, .012, (x, y, .92), K, .002)
        for xx in (-.125, .125): box(.01, .51, .012, (x+xx, 0, .92), K, .002)
    box(.6, .02, .3, (0, .28, .885), B, .006)
def tv():
    K = M(BLACK, rough=.4); box(1.24, .035, .71, (0, 0, .09), K, .008)
    h, w = 540, 960; y, x = np.mgrid[0:h, 0:w]; x = x/w; y = y/h; a = np.zeros((h, w, 3)); sky = (1-y)[..., None]; a[:] = rgb('#f3b27a')*sky+rgb('#6d7f9c')*(1-sky)
    for b, amp, f, c in ((.52, .05, 5, '#9a8fa3'), (.42, .06, 7, '#5f7a72'), (.3, .05, 9, '#33594a'), (.17, .05, 6, '#1d3a2d')): a[y < b+amp*np.sin(x*f+b*20)+.025*np.sin(x*f*3.1)] = rgb(c)
    image('hills', a); plane(1.215, .685, (0, -.0185, .445), mat('#ffffff', .12, img='hills', coat=1), (math.pi/2, 0, 0))
    m = MATS[[k for k in MATS if k[9] == 'hills'][0]]; b = m.node_tree.nodes['Principled BSDF']; t = [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'][0]; m.node_tree.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = .5
    for x in (-.42, .42): box(.03, .24, .012, (x, 0, 0), K, .004); box(.03, .02, .1, (x, 0, .005), K, .004)
def microwave():
    B = M(STEEL, color='#c4c3bf', rough=.32); box(.49, .37, .28, (0, 0, .012), M(BLACK, rough=.5), .008); box(.49, .02, .28, (0, -.19, .012), B, .006)
    box(.33, .008, .2, (-.055, -.2, .052), mat('#121314', .05, coat=1), .006); box(.095, .006, .25, (.185, -.2, .027), mat('#181818', .2), .004); box(.07, .004, .032, (.185, -.204, .222), mat('#7fd0b2', .3, emit=.9), .002)
    for i in range(4):
        for j in range(3): box(.018, .004, .014, (.162+j*.023, -.204, .1+i*.026), mat('#4a4a48', .5), .003)
    tube([(.122, -.225, .06), (.122, -.225, .25)], .007, M(STEEL, rough=.15)); [box(.012, .03, .012, (.122, -.213, z), M(STEEL), .002) for z in (.07, .23)]
def blender_():
    G = mat('#ffffff', .02, trans=1); K = mat('#7a2331', .3, coat=.6)
    lathe([(0, 0), (.09, 0), (.095, .01), (.09, .06), (.066, .13), (.058, .15), (0, .15)], K); cyl(.022, .02, (0, -.086, .06), M(STEEL), (math.pi/2-.25, 0, 0))
    lathe([(0, .16), (.052, .16), (.058, .175), (.082, .37), (.085, .38), (.081, .38), (.076, .36), (.052, .18), (0, .18)], G)
    lathe([(0, .185), (.05, .185), (.066, .29), (0, .29)], mat('#e58a3c', .35)); cyl(.086, .028, (0, 0, .378), M(BLACK)); cyl(.03, .025, (0, 0, .404), M(BLACK))
    cyl(.062, .016, (0, 0, .148), M(STEEL)); tube([(.075, 0, .34), (.13, 0, .335), (.135, 0, .25), (.105, 0, .2), (.062, 0, .205)], .011, G)
def kettle():
    S = mat('#2f4a3d', .32, coat=.7); lathe([(0, .02), (.085, .02), (.092, .03), (.09, .08), (.072, .17), (.062, .205), (.058, .21), (0, .213)], S); cyl(.088, .02, (0, 0, 0), M(BLACK)); cyl(.055, .008, (0, 0, .208), M(STEEL)); sphere(.013, (0, 0, .226), M(OAK))
    tube([(-.062, 0, .06), (-.115, 0, .085), (-.12, 0, .15), (-.15, 0, .2), (-.175, 0, .205)], .0095, S)
    tube([(.06, 0, .195), (.12, 0, .205), (.142, 0, .16), (.128, 0, .09), (.112, 0, .07)], .0115, M(OAK))
def pots():
    S = M(STEEL, rough=.2); G = M(STEEL, rough=.12)
    def pot(r, h, loc):
        with group(loc):
            lathe([(0, 0), (r-.01, 0), (r, .008), (r, h), (r+.004, h+.003), (r-.003, h+.002), (r-.004, .01), (0, .008)], S)
            lathe([(r+.003, h+.004), (r, h+.012), (r*.6, h+.026), (r*.15, h+.034), (0, h+.035)], G); cyl(.008, .016, (0, 0, h+.034), M(BLACK)); lathe([(0, 0), (.018, 0), (.02, .006), (.016, .012), (0, .013)], M(BLACK), (0, 0, h+.05))
            for s in (-1, 1): tube([(s*r, -.035, h-.02), (s*(r+.035), -.03, h-.015), (s*(r+.035), .03, h-.015), (s*r, .035, h-.02)], .006, M(BLACK))
    pot(.13, .15, (0, .08, 0)); pot(.1, .1, (.2, -.1, 0)); pot(.08, .07, (-.12, -.16, 0))
def dinner():
    def plate(r, z, c, x=0, y=0): lathe([(0, 0), (r*.6, 0), (r*.62, .003), (r*.8, .008), (r, .02), (r-.001, .0225), (r*.79, .0125), (r*.6, .008), (0, .0075)], mat(c, .28, coat=.4), (x, y, z))
    for i in range(5): plate(.14, i*.009, '#efe7da')
    for i in range(4): plate(.105, .046+i*.0085, '#6f8a76')
    for i in range(3): lathe([(0, 0), (.035, 0), (.04, .004), (.066, .03), (.074, .055), (.0725, .056), (.062, .03), (.036, .009), (0, .008)], mat('#efe7da', .28, coat=.4), (0, 0, .082+i*.014))
    for x, y in ((.21, -.08), (.23, .1)): 
        lathe([(0, 0), (.032, 0), (.038, .006), (.041, .05), (.04, .088), (.038, .089), (.037, .05), (.033, .01), (0, .009)], mat('#6f8a76', .28, coat=.4), (x, y, 0)); tube([(x+.038, y, .07), (x+.068, y, .066), (x+.066, y, .03), (x+.038, y, .024)], .005, mat('#6f8a76', .28, coat=.4))
def glasses():
    G = mat('#ffffff', 0, trans=1, ior=1.45); A = mat('#d98f5c', 0, trans=1)
    for i, (x, y) in enumerate(((-.12, .03), (0, .08), (.12, .03), (-.06, -.08), (.07, -.07))): 
        m = A if i % 2 else G; lathe([(0, 0), (.03, 0), (.033, .004), (.037, .06), (.04, .12), (.0388, .121), (.0355, .06), (.031, .014), (0, .013)], m, (x, y, 0))
def linen():
    c = ['#e9dfd0', '#c98f7c', '#e9dfd0', '#6d2331']; z = 0
    for i, h in enumerate((.09, .07, .07, .045)): soft(.5-i*.012, .36, h, (random.Random(i).uniform(-.008, .008), 0, z), mat(c[i], .9, sheen=.4, bump=.25, bscale=130), .3, .012, i); z += h*.74
    soft(.46, .32, .13, (0, 0, z-.005), mat('#f4efe6', .9, sheen=.4, bump=.2, bscale=100), .72, .012, 9, (0, 0, .06))
def towels():
    z = 0
    for i, (c, h) in enumerate((('#47604f', .065), ('#ede4d5', .065), ('#c98f7c', .065), ('#ede4d5', .06))): soft(.36, .26, h, (0, 0, z), mat(c, 1, sheen=.6, bump=.9, bscale=260), .28, .014, i+2); z += h*.76
    for i, x in enumerate((-.09, .03)): 
        o = soft(.24, .1, .1, (x*0, -.05+x, z), mat(('#47604f', '#c98f7c')[i], 1, sheen=.6, bump=.9, bscale=260), .55, .01, i+20)
def lamp():
    lathe([(0, 0), (.07, 0), (.085, .01), (.105, .06), (.11, .12), (.09, .19), (.045, .235), (.028, .25), (.026, .27), (0, .27)], mat('#a4543c', .7, bump=.25, bscale=40)); cyl(.008, .1, (0, 0, .26), M(BRASS))
    lathe([(.185, .31), (.183, .33), (.13, .52), (.128, .525), (.126, .52), (.18, .33), (.185, .31)], mat('#f3e4c8', .9, emit=.55, bump=.3, bscale=160), sub=1); sphere(.05, (0, 0, .42), mat('#ffd9a0', .5, emit=6))
def rug():
    imigongo('rug', ('#efe6d6', '#6d2331', '#efe6d6', '#c98f7c', '#2b2522')); m = mat('#fff', 1, img='rug', bump=.7, bscale=160, sheen=.3)
    plane(1.7, 1.2, (0, 0, .0), m, (0, 0, 0), .014); f = mat('#efe6d6', 1)
    for i in range(70):
        for s in (-1, 1): tube([(s*.85, -.59+i*.0171, .008), (s*.89, -.59+i*.0171+.004*math.sin(i*5), .006), (s*.915, -.59+i*.0171+.01*math.sin(i*3), .003)], .0028, f, res=4)
    
def imigongo_art():
    imigongo('art', h=900, w=900); box(.62, .03, .62, (0, .02, 0), M(BLACK, rough=.6), .004); o = plane(.57, .57, (0, .001, .31), mat('#fff', .85, img='art', bump=.35, bscale=60), (math.pi/2, 0, 0))
def armchair():
    F = mat('#4a6552', .95, sheen=.5, bump=.5, bscale=140); W = M(WALNUT)
    soft(.62, .62, .17, (0, -.03, .27), F, .22, .004, 1); soft(.64, .2, .56, (0, .27, .33), F, .12, .004, 2, (-.2, 0, 0)); soft(.44, .13, .3, (.02, .1, .45), mat('#d9a08c', .95, sheen=.5, bump=.4, bscale=150), .6, .01, 5, (-.32, 0, .12))
    for s in (-1, 1):
        for y, t in ((-.3, .0), (.3, .06)): tube([(s*.36, y+t, 0), (s*.35, y, .3), (s*.35, y, .56 if y < 0 else .5)], .019, W)
        tube([(s*.35, -.34, .57), (s*.355, 0, .585), (s*.35, .32, .52)], .024, W); tube([(s*.35, -.3, .27), (s*.35, .3, .27)], .017, W)
    for y in (-.3, .3): tube([(-.35, y, .27), (.35, y, .27)], .017, W)
def coffeetable():
    lathe([(0, .36), (.43, .36), (.445, .37), (.445, .39), (.43, .4), (0, .4)], M(OAK), sub=1)
    for a in (.6, .6+2.094, .6+4.189): tube([(.36*math.cos(a), .36*math.sin(a), 0), (.25*math.cos(a), .25*math.sin(a), .37)], .021, M(OAK))
    box(.2, .15, .022, (-.12, .06, .4), mat('#6d2331', .6), .003, (0, 0, .3)); box(.18, .135, .018, (-.12, .06, .422), mat('#ede4d5', .6), .003, (0, 0, .12)); lathe([(0, 0), (.05, 0), (.065, .03), (.06, .09), (.025, .14), (.028, .16), (.024, .16), (.02, .14), (0, .1)], mat('#d9a08c', .6), (.15, -.04, .4))
def cot():
    W = M(OAK, color='#d9b588'); L, D, H = 1.24, .66, .9
    for x in (-L/2, L/2):
        for y in (-D/2, D/2): box(.045, .045, H, (x, y, 0), W, .012)
        for z in (.3, H-.06): box(.03, D, .05, (x, 0, z), W, .008)
        for i in range(7): cyl(.0085, H-.4, (x, -D/2+.09+i*.08, .33), W)
    for y in (-D/2, D/2):
        for z in (.3, H-.06): box(L, .03, .05, (0, y, z), W, .008)
        for i in range(14): cyl(.0085, H-.4, (-L/2+.09+i*.0815, y, .33), W)
    soft(L-.08, D-.08, .13, (0, 0, .33), mat('#f5f1ea', .95, bump=.2, bscale=100), .12, .002, 1); soft(.5, D-.1, .05, (.3, 0, .455), mat('#c98f7c', .95, sheen=.5, bump=.8, bscale=120), .3, .02, 3); soft(.3, .34, .08, (-.42, 0, .455), mat('#f5f1ea', .95), .7, .01, 4)
def rings():
    cyl(.075, .018, (0, 0, 0), M(OAK), bev=.008); cyl(.012, .2, (0, 0, .015), M(OAK)); z = .036
    for r, c in ((.06, '#6d2331'), (.052, '#c96f4a'), (.045, '#dda94b'), (.038, '#6f8a76'), (.031, '#d9a08c')): t = .0165; torus(r-.005, t, (0, 0, z), mat(c, .5)); z += .032
    sphere(.021, (0, 0, .215), M(OAK))
    for x, y, c, r in ((.13, -.06, '#6f8a76', .3), (.16, .03, '#dda94b', -.2), (-.13, -.07, '#c96f4a', .5)): box(.045, .045, .045, (x, y, 0), mat(c, .55), .005, (0, 0, r))
def babyblanket():
    stripes('bb', '#f1e8da', '#d9a08c', 11, .3); m = mat('#fff', 1, img='bb', sheen=.5, bump=.8, bscale=120)
    soft(.4, .3, .05, (0, 0, 0), m, .25, .012, 1); soft(.395, .295, .05, (.004, 0, .038), m, .2, .006, 1)
    # a small bear
    F = mat('#b98a5e', 1, sheen=.8, bump=.9, bscale=170); z = .083
    with group((0, .0, z)):
        sphere(.052, (0, 0, .045), F, (1, .85, 1)); sphere(.042, (0, -.004, .115), F)
        for s in (-1, 1): sphere(.016, (s*.03, 0, .15), F); sphere(.02, (s*.052, -.02, .06), F, (1, 1, 1.6)); sphere(.024, (s*.035, -.052, .018), F, (1, 1.5, 1)); sphere(.0042, (s*.014, -.042, .125), M(BLACK, rough=.1))
        sphere(.017, (0, -.038, .108), mat('#e3c9a2', 1), (1, .8, .8)); sphere(.005, (0, -.053, .112), M(BLACK, rough=.2))
def headphones():
    C = mat('#ede4d5', .5); L = mat('#8a5a3c', .7, bump=.2, bscale=120); pts = [(.085*math.cos(a), 0, .1+.1*math.sin(a)) for a in [i*math.pi/8 for i in range(9)]]
    with group((0, 0, .055)):
        tube(pts, .0045, L, flat=.012); tube([(p[0]*.97, p[1], .1+(p[2]-.1)*.965) for p in pts[1:-1]], .006, mat('#8a5a3c', .9), flat=.013)
        for s in (-1, 1):
            tube([(s*.086, 0, .1), (s*.093, 0, .06), (s*.093, 0, .02)], .004, M(BRASS)); r = (0, s*math.pi/2, 0)
            lathe([(0, .022), (.03, .022), (.038, .014), (.04, 0), (0, 0)], C, (s*.078, 0, .015), rot=r); torus(.029, .0115, (s*.07, 0, .015), L, r); cyl(.013, .003, (s*.099, 0, .015), M(BRASS), r)
    
def coffee():
    K = mat('#2b2522', .8); 
    for x, c, l in ((-.14, '#6d2331', '#f1e8da'), (-.02, '#e6d8c2', '#6d2331')):
        soft(.1, .065, .19, (x, .05, 0), mat(c, .65, bump=.15, bscale=25), .12, .02, 3); box(.1, .02, .03, (x, .05, .18), mat(c, .65), .006); box(.062, .001, .07, (x, .0155, .06), mat(l, .7), .0004); 
        for i in range(4): box(.04, .0006, .003, (x, .0148, .075+i*.012), mat(c, .7), 0)
    G = mat('#ffffff', 0, trans=1); lathe([(0, 0), (.05, 0), (.056, .006), (.058, .03), (.02, .1), (.021, .11), (.055, .18), (.0535, .18), (.018, .11), (.017, .1), (.055, .03), (.05, .004), (0, .004)], G, (.13, .02, 0)); lathe([(0, .005), (.05, .005), (.0545, .03), (.045, .05), (0, .05)], mat('#2a120a', .1), (.13, .02, 0))
    lathe([(.024, .088), (.034, .1), (.034, .125), (.024, .135), (.021, .135), (.021, .088)], M(OAK), (.13, .02, 0)); lathe([(0, 0), (.022, 0), (.03, .012), (.036, .045), (.0345, .046), (.028, .014), (0, .008)], mat('#a4543c', .6), (.05, -.08, 0)); cyl(.033, .001, (.05, -.08, .037), mat('#2a120a', .1))
def suitcase():
    C = mat('#5c1f28', .38, coat=.3); K = M(BLACK, rough=.5); box(.42, .25, .62, (0, 0, .06), C, .05, seg=8)
    for i in range(7): box(.012, .258, .54, (-.15+i*.05, 0, .1), C, .006)
    box(.426, .008, .626, (0, 0, .057), M(STEEL), .045, seg=8)
    for x in (-.16, .16):
        for y in (-.09, .09): torus(.016, .012, (x, y, .028), K, (0, math.pi/2, 0)); box(.03, .03, .03, (x, y, .045), K, .006)
    for x in (-.08, .08): cyl(.007, .28, (x, .07, .67), M(STEEL))
    box(.2, .03, .028, (0, .07, .94), K, .012); tube([(-.07, 0, .68), (-.05, 0, .705), (.05, 0, .705), (.07, 0, .68)], .009, K)
def vase():
    lathe([(0, 0), (.045, 0), (.06, .02), (.085, .09), (.08, .15), (.045, .21), (.03, .25), (.036, .28), (.033, .28), (.026, .25), (0, .2)], mat('#e9ddca', .75, bump=.35, bscale=45)); lathe([(0, 0), (.04, 0), (.06, .03), (.062, .07), (.04, .105), (.045, .12), (.041, .12), (.036, .105), (0, .09)], mat('#47604f', .5, coat=.3), (.15, -.05, 0))
    r = random.Random(2); g = mat('#c8a874', .9)
    for i in range(13):
        a = r.uniform(0, 6.3); l = r.uniform(.03, .14); h = r.uniform(.42, .58); x, y = math.cos(a)*l, math.sin(a)*l*.6
        tube([(0, 0, .22), (x*.3, y*.3, .34), (x, y, h)], .0016, g); sphere(.012, (x*1.05, y*1.05, h+.02), mat('#d8b98a', 1, bump=1, bscale=200), (.8, .8, 3))
def laptop():
    A = mat('#b9b7b2', .35, metal=.9); box(.31, .215, .011, (0, 0, 0), A, .005); K = mat('#1c1b1a', .5); box(.27, .1, .001, (0, .03, .0108), K, .0003)
    for r in range(5):
        for c in range(13): box(.0175, .0155, .0016, (-.122+c*.0203, -.009+r*.0193, .0112), mat('#2d2b2a', .6), .0012)
    box(.1, .06, .0008, (0, -.065, .0108), mat('#a9a7a2', .3, metal=.8), .0003)
    h, w = 400, 640; y, x = np.mgrid[0:h, 0:w]; x = x/w; y = y/h; a = np.ones((h, w, 3))*rgb('#f0ddd0')
    for cx, cy, R, c in ((.75, .4, .46, '#c98f7c'), (.35, .1, .38, '#6d2331'), (.18, .85, .2, '#dda94b'), (.6, -.05, .3, '#24483a')): a[((x-cx)*1.6)**2+(y-cy)**2 < R*R] = rgb(c)
    image('scr', a); g = math.radians(18)
    with group((0, .107, .011)):
        b = box(.31, .007, .212, (0, 0, 0), A, .003, (-g, 0, 0)); plane(.296, .19, (0, -.0042+.106*math.sin(g), .106*math.cos(g)), mat('#fff', .15, img='scr', emit=0, coat=1), (math.pi/2-g, 0, 0))
def mirror():
    h = math.pi/2; torus(.3, .012, (0, 0, .312), M(BRASS), (h, 0, 0)); cyl(.298, .008, (0, .004, .312), mat('#ffffff', .02, metal=1), (h, 0, 0))
def airfryer():
    B = mat('#2b2a29', .4, coat=.3); lathe([(0, 0), (.115, 0), (.13, .015), (.14, .1), (.135, .2), (.115, .27), (.08, .295), (0, .3)], B); 
    box(.19, .05, .14, (0, -.118, .035), B, .03, seg=6); box(.035, .075, .032, (0, -.17, .1), M(BLACK, rough=.3), .012); box(.03, .004, .02, (0, -.21, .106), M(BRASS), .002); lathe([(.1385, .165), (.1405, .168), (.1385, .171)], M(BRASS), sub=0)
    box(.09, .012, .045, (0, -.122, .215), mat('#0b0c0c', .08, coat=1), .006, (-.28, 0, 0))
def highchair():
    W = M(OAK, color='#d9b588'); C = mat('#c98f7c', .9, sheen=.4)
    for s in (-1, 1):
        tube([(s*.24, -.26, 0), (s*.19, -.12, .5)], .016, W); tube([(s*.24, .28, 0), (s*.19, .15, .5), (s*.18, .21, .88)], .016, W); tube([(s*.225, -.2, .22), (s*.225, .22, .22)], .011, W); tube([(s*.195, -.2, .67), (s*.19, .17, .67)], .013, W)
    tube([(-.225, -.2, .22), (.225, -.2, .22)], .013, W); box(.38, .34, .022, (0, .02, .49), W, .009); soft(.34, .3, .05, (0, .03, .51), C, .4, .004, 1); soft(.33, .05, .32, (0, .165, .55), C, .4, .004, 2, (-.16, 0, 0)); box(.46, .26, .02, (0, -.19, .68), mat('#f1eee8', .35), .009, seg=5)
def football():
    """A truncated icosahedron, each panel puffed up between its seams."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1); bmesh.ops.bevel(bm, geom=list(bm.verts), offset=33.333, offset_type='PERCENT', segments=1, affect='VERTICES')
    faces = [[v.co.normalized() for v in f.verts] for f in bm.faces]; bm.free(); R = .11; N = 9
    turn = Matrix.Rotation(.35, 3, 'X') @ Matrix.Rotation(.5, 3, 'Z')
    for f in faces:
        c = sum(f, Vector()).normalized(); V, F = [], []
        for k in range(len(f)):
            a, b = f[k], f[(k+1) % len(f)]; o = len(V); at = {}
            for i in range(N+1):
                for j in range(N+1-i):
                    u, w = i/N, j/N; p = (c*(1-u-w)+a*u+b*w).normalized(); e = u+w; at[i, j] = len(V); V.append(turn @ (p*R*(1-.045*max(0, (e-.82)/.18)**2)))
            for i in range(N):
                for j in range(N-i):
                    F.append((at[i, j], at[i+1, j], at[i, j+1]))
                    if i+j < N-1: F.append((at[i+1, j], at[i+1, j+1], at[i, j+1]))
        me = bpy.data.meshes.new('p'); me.from_pydata([v+Vector((0, 0, R)) for v in V], [], F); obj(me, mat('#5c1f28' if len(f) == 5 else '#f4eee4', .42, coat=.25, bump=.08, bscale=900))
def igisoro():
    """The four-row board game, carved from one piece, with its seeds."""
    b = box(.62, .33, .07, (0, 0, .004), mat('#8a5230', .5, wood=True, coat=.15), .02); cut = []
    for r in range(4):
        for c in range(8):
            x, y = -.259+c*.074, -.114+r*.076; bpy.ops.mesh.primitive_uv_sphere_add(radius=.031, location=(x, y, .078), segments=32, ring_count=16); cut.append(bpy.context.object)
    with bpy.context.temp_override(active_object=cut[0], selected_editable_objects=cut, selected_objects=cut): bpy.ops.object.join()
    k = cut[0]; m = b.modifiers.new('b', 'BOOLEAN'); m.object = k; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; k.hide_render = True; k['set'] = 1
    random.seed(3)
    for r in range(4):
        for c in range(8):
            for n in range(random.choice([0, 2, 2, 3, 4, 1])):
                a = n*2.2+r; q = .0085 if n < 3 else 0; sphere(.0075, (-.259+c*.074+q*math.cos(a), -.114+r*.076+q*math.sin(a), .0545 if n < 3 else .066), mat('#7d8078', .35), (1, .9, .85))
    image('mat', np.stack([np.where((np.add.outer(np.arange(512)//8, np.arange(768)//24) % 2) == 0, a, a*.9)*(np.where((np.arange(768) % 192) < 26, k, 1))[None, :] for a, k in zip(rgb('#e2cfa2'), (.62, .32, .32))], -1)); plane(.95, .62, (0, 0, .001), mat('#ffffff', .9, img='mat', bump=.2, bscale=300), thick=.003)
CAT = dict(fridge=(fridge, 'sage', {}), washer=(washer, 'clay', {}), cooker=(cooker, 'sand', dict(pitch=18)), tv=(tv, 'blush', dict(yaw=-14, pitch=6, margin=1.12)), microwave=(microwave, 'sage', dict(yaw=-26)),
 blender=(blender_, 'blush', {}), kettle=(kettle, 'sand', dict(yaw=8, pitch=10)), pots=(pots, 'clay', dict(pitch=22)), dinner=(dinner, 'sand', dict(pitch=24)), glasses=(glasses, 'blush', dict(pitch=20)),
 linen=(linen, 'sage', dict(yaw=-28, pitch=14)), towels=(towels, 'sand', dict(yaw=-28, pitch=14)), basket=(basket, 'clay', {}), lamp=(lamp, 'sage', dict(pitch=5)), rug=(rug, 'sand', dict(yaw=-28, pitch=38, margin=.98)),
 imigongo=(imigongo_art, 'blush', dict(yaw=-16, pitch=6)), armchair=(armchair, 'clay', dict(yaw=-32)), coffeetable=(coffeetable, 'sage', dict(pitch=18)), cot=(cot, 'blush', dict(yaw=-30, pitch=20)), rings=(rings, 'sage', dict(pitch=16)),
 babyblanket=(babyblanket, 'sand', dict(yaw=-22, pitch=18)), headphones=(headphones, 'clay', dict(yaw=-38, pitch=10)), coffee=(coffee, 'sage', dict(yaw=-10, pitch=14)), suitcase=(suitcase, 'sand', dict(yaw=-32)), vase=(vase, 'blush', dict(yaw=-12, pitch=8)),
 football=(football, 'sage', dict(yaw=0, pitch=16, margin=1.5)), igisoro=(igisoro, 'clay', dict(yaw=-24, pitch=34, margin=1.02)),
 laptop=(laptop, 'sand', dict(yaw=-24, pitch=20)), mirror=(mirror, 'clay', dict(yaw=-18, pitch=5)), airfryer=(airfryer, 'blush', dict(yaw=-24, pitch=12)), highchair=(highchair, 'sage', dict(yaw=-32, pitch=12)))
BG = dict(sage='#c9d1c1', clay='#dcb7a2', sand='#e8dcc6', blush='#edd3c7')
