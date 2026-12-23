import sys, time, traceback
from models import *
BUR, CLAY, GRN, IV, GOLD, BLU = '#6d2331', '#c96f4a', '#24483a', '#efe7da', '#dda94b', '#d9a08c'
def plinth(w, d, h, loc, c): box(w, d, h, loc, mat(c, .9, bump=.05, bscale=60), .008)
def balloon(x, y, z, c, r=.13):
    lathe([(0, -1.18*r), (.09*r, -1.14*r), (.3*r, -.98*r), (.78*r, -.45*r), (r, .15*r), (.86*r, .62*r), (.48*r, .95*r), (0, 1.05*r)], mat(c, .22, coat=.8, trans=.12), (x, y, z), sub=2); tube([(x, y, z-1.15*r), (x*.8+.02, y, z*.6), (x*.45, y, .3)], .0016, mat(IV))
def cake(loc):
    with group(loc):
        lathe([(0, 0), (.07, 0), (.075, .01), (.02, .02), (.018, .07), (.15, .085), (.165, .092), (.165, .098), (0, .098)], mat(IV, .3)); lathe([(0, .098), (.125, .098), (.13, .105), (.13, .19), (.12, .2), (0, .2)], mat('#f3dccf', .6), ripple=lambda a, t: .012*math.sin(a*24)); lathe([(0, .2), (.08, .2), (.085, .206), (.085, .265), (.078, .272), (0, .272)], mat('#f7efe4', .6))
        for i in range(12): sphere(.012, (.1*math.cos(i*.5236), .1*math.sin(i*.5236), .208), mat(BUR, .3, coat=.6))
        for i in range(5): x, y = .045*math.cos(i*1.2566), .045*math.sin(i*1.2566); cyl(.004, .07, (x, y, .27), mat((BUR, GRN, GOLD)[i % 3], .5), bev=.001); sphere(.0065, (x, y, .352), mat('#ffc35a', .5, emit=9), (1, 1, 1.9))
def books(loc, rz=0):
    with group(loc, rz):
        z = 0
        for i, (w, d, h, c) in enumerate(((.3, .22, .045, GRN), (.28, .2, .035, IV), (.27, .2, .04, CLAY), (.24, .18, .03, BUR))): 
            with group((0, 0, z), (.0, .12, -.1, .16)[i]): box(w, d, h, (0, 0, 0), mat(c, .7), .003); box(w-.004, d-.012, h-.01, (.004, 0, .005), mat('#f3ecdf', .9), .001)
            z += h+.0005
def cap(loc, rz=.5):
    K = mat('#232022', .85, sheen=.4)
    with group(loc, rz): lathe([(.092, 0), (.095, .002), (.098, .07), (.08, .075), (0, .075)], K); box(.26, .26, .007, (0, 0, .073), K, .002); cyl(.008, .006, (0, 0, .08), mat(GOLD, .5)); tube([(0, 0, .086), (.07, -.07, .084), (.128, -.128, .078), (.135, -.135, .01)], .0022, mat(GOLD, .6)); cyl(.004, .06, (.135, -.135, -.045), mat(GOLD, .7), r2=.009)
def hero():
    plinth(.62, .5, .42, (-.98, .22, 0), '#b8604a'); plinth(.46, .46, .72, (1.02, .3, 0), '#e6cdb9'); plinth(.5, .44, .2, (.62, -.38, 0), '#6d2331')
    with group((0, .1, 0), -.18): armchair()
    basket(.8, loc=(-1.1, .16, .42)); 
    with group((-.82, .12, .42), .3, 1.0): kettle()
    with group((1.02, .3, .72)): lamp()
    gift(.34, .28, .22, GRN, '#d9a08c', (.02, .0, .435), .3); gift(.22, .2, .13, IV, BUR, (.0, .0, .665), -.25)
    with group((.62, -.38, .2), .2, 1.15): pots()
    gift(.42, .34, .3, BUR, '#e9c9b4', (-.68, -.42, 0), .35); gift(.26, .22, .16, '#dda94b', IV, (-.2, -.66, 0), -.3); basket(.45, c=GRN, loc=(.24, -.62, 0))
    plant((1.42, -.02, 0), 1.0, '#24483a', 18, 6); plant((-1.5, .42, 0), 1.35, '#e6cdb9', 18, 11)
    with group((-1.32, -.3, 0), .5, .95): suitcase()
def wedding():
    plinth(.5, .4, .2, (-.28, .1, 0), '#d9a58f'); basket(1, loc=(-.36, .1, .2)); basket(.72, c=GRN, loc=(.02, -.12, 0)); gift(.32, .26, .18, IV, BUR, (.36, .06, 0), -.3); gift(.2, .17, .11, BUR, IV, (.35, .05, .185), .2)
    with group((-.62, -.12, 0), 0, .85): vase()
    glasses_pair((-.12, -.32, 0))
def glasses_pair(loc):
    G = mat('#ffffff', 0, trans=1)
    with group(loc):
        for x in (-.05, .05): lathe([(0, 0), (.034, 0), (.034, .003), (.005, .008), (.004, .09), (.02, .11), (.03, .15), (.028, .23), (.0268, .23), (.0288, .15), (.018, .112), (0, .1)], G, (x, 0, 0)); lathe([(0, .103), (.017, .113), (.0275, .15), (.0272, .19), (0, .19)], mat('#eebb66', .05, trans=.85), (x, 0, 0))
def birthday():
    cake((.02, -.12, 0)); gift(.3, .26, .24, GRN, '#e9c9b4', (-.36, .06, 0), .3); gift(.24, .22, .14, CLAY, IV, (.36, .02, 0), -.3); gift(.16, .15, .1, GOLD, BUR, (.36, .02, .145), .3); gift(.15, .14, .11, BUR, BLU, (-.2, -.26, 0), -.2)
    for x, y, z, c in ((-.42, .3, .72, BUR), (-.2, .36, .9, BLU), (.05, .4, .74, GOLD), (.3, .34, .92, CLAY), (.48, .3, .68, GRN)): balloon(x, y, z, c)
def baby():
    with group((0, .1, 0), .0): cot()
    with group((-.62, -.62, 0), .2, 1.3): babyblanket()
    with group((.15, -.72, 0), 0, 1.25): rings()
    gift(.3, .26, .2, '#c9d1c1', BUR, (.72, -.55, 0), -.3)
    for x, y, z, c in ((-.78, .35, 1.25, BLU), (-.6, .42, 1.45, IV)): balloon(x, y, z, c, .14)
def home():
    with group((0, 0, 0), .0, 1.35): rug()
    with group((.15, .2, .014), -.25): armchair()
    with group((-.72, -.15, .014)): coffeetable()
    with group((-.72, .02, .414), 0, .85): lamp()
    plant((.95, .32, 0), 1.35, CLAY, 18, 7); gift(.3, .26, .2, BUR, '#e9c9b4', (.72, -.42, .014), .35); basket(.6, loc=(.4, -.62, .014))
    with group((0, .98, 1.0), 0, 1.15): imigongo_art()
def graduation():
    books((-.18, .02, 0), .2); cap((-.18, .02, .152))
    with group((.24, -.03, 0), -.25): laptop()
    gift(.17, .14, .1, BUR, '#e9c9b4', (-.02, -.2, 0), .2)
    with group((.12, .32, 0), .3, .75): suitcase()
    with group((-.42, -.02, 0), .0, .9): vase()
def festive():
    G = mat('#24483a', .85, bump=.3, bscale=40)
    for i, (r, z, h) in enumerate(((.36, .16, .34), (.3, .36, .32), (.23, .56, .3), (.15, .76, .28))): lathe([(r*.25, z+.03), (r*.96, z), (r, z+.012), (r*.52, z+h*.5), (0, z+h)], G, ripple=lambda a, t, i=i: .05*math.sin(a*14+i))
    cyl(.04, .2, (0, 0, 0), M(WALNUT)); sphere(.035, (0, 0, 1.07), mat(GOLD, .25, metal=1)); r = random.Random(3)
    for i in range(22): lv = i % 4; R0, z0 = ((.36, .16), (.3, .36), (.23, .56), (.15, .76))[lv]; a = i*2.4; sphere(.024, (R0*1.0*math.cos(a), R0*1.0*math.sin(a), z0+.0), mat((BUR, GOLD, IV, CLAY)[(i//4) % 4], .25, coat=.7))
    gift(.3, .26, .2, BUR, '#e9c9b4', (-.42, -.2, 0), .3); gift(.22, .2, .13, IV, GRN, (.36, -.26, 0), -.3); gift(.16, .15, .1, GOLD, BUR, (-.08, -.42, 0), .15); basket(.55, loc=(.5, .05, 0))
def groupgift():
    fridge(); R = mat(BUR, .3, sheen=.5); box(.07, .73, 1.79, (.1, -.0, .03), R, .002); box(.74, .73, .07, (0, 0, .92), R, .002)
    for a in (.45, math.pi-.45, -.5, math.pi+.5):
        c, n = math.cos(a), math.sin(a); s = .19; tube([(.1, -.38, .955), (.1+c*s*.6, -.5, .955+n*s*.8), (.1+c*s*1.25, -.44, .955+n*s*1.0), (.1+c*s*.8, -.39, .955+n*s*.25), (.1, -.38, .955)], .002, R, flat=.03, rot=(0, 0, 0))
    sphere(.036, (.1, -.41, .955), R)
    gift(.34, .3, .24, GRN, '#e9c9b4', (-.62, -.2, 0), .3); gift(.24, .2, .14, IV, BUR, (-.62, -.2, .245), -.1); gift(.26, .24, .17, CLAY, IV, (.6, -.3, 0), -.3); basket(.7, loc=(.62, .08, 0)); plant((-.95, .2, 0), 1.2, '#dda94b', 16, 9)
def shelf():
    W = M(OAK)
    for z in (0, .52, 1.0, 1.48): box(1.9, .36, .03, (0, 0, z), W, .004)
    for x in (-.94, -.31, .32, .94): box(.028, .36, 1.48, (x, 0, .01), W, .004)
    P = ((-.63, .03, pots, 1.05), (0, .03, airfryer, 1.2), (.63, .03, dinner, 1.05), (-.63, .55, kettle, 1.4), (0, .55, blender_, .95), (.63, .55, vase, .62), (-.63, 1.03, headphones, 1.2), (0, 1.03, towels, .85), (.63, 1.03, coffee, 1.3))
    for x, z, f, s in P:
        with group((x, 0, z), 0, s): f()
    basket(.8, loc=(-.55, 0, 1.51)); gift(.28, .24, .18, BUR, '#e9c9b4', (.05, 0, 1.51), .2); basket(.6, c=GRN, loc=(.5, 0, 1.51)); 
def paperplane(loc, rz=0, s=1):
    P = mat(IV, .8)
    with group(loc, rz, s):
        me = bpy.data.meshes.new('pp'); me.from_pydata([(0, -.3, 0), (0, .22, 0), (-.17, .22, .045), (.17, .22, .045), (0, .22, -.075)], [], [(0, 2, 1), (0, 1, 3), (0, 1, 4)]); o = obj(me, P, smooth=False); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = .003
def globe(loc, s=1):
    with group(loc, 0, s):
        cyl(.1, .02, (0, 0, 0), M(WALNUT)); cyl(.012, .07, (0, 0, .02), mat(GOLD, .3, metal=1)); torus(.165, .006, (0, 0, .25), mat(GOLD, .3, metal=1), (math.pi/2, .4, 0)); sphere(.15, (0, 0, .25), mat('#7f9c97', .5, coat=.4))
        r = random.Random(5)
        for i in range(15): a, b, k = r.uniform(-3, -.1), r.uniform(-.9, 1.1), r.uniform(.07, .115); d = .153-k; sphere(k, (d*math.cos(a)*math.cos(b), d*math.sin(a)*math.cos(b), .25+d*math.sin(b)), mat('#d9b98a', .7))
def passport(loc, rz=0, c=BUR):
    with group(loc, rz): box(.125, .175, .01, (0, 0, 0), mat(c, .6), .004); cyl(.026, .0012, (0, .015, .0098), mat(GOLD, .4, metal=1), bev=.0004); box(.06, .007, .0012, (0, -.05, .0098), mat(GOLD, .4, metal=1), .0002)
def pencils(loc):
    with group(loc):
        lathe([(0, 0), (.04, 0), (.043, .004), (.045, .1), (.041, .1), (.039, .01), (0, .01)], mat(CLAY, .7)); r = random.Random(2)
        for i, c in enumerate((GRN, GOLD, BUR, IV, BLU)): a = i*1.25; tube([(.018*math.cos(a), .018*math.sin(a), .012), (.034*math.cos(a), .034*math.sin(a), .17+.02*(i % 2))], .0042, mat(c, .5))
def carton(w, d, h, loc, rz=0, open_=False):
    K, T = mat('#c79a68', .92, bump=.08, bscale=90), mat('#e6cfa8', .5)
    with group(loc, rz):
        box(w, d, h, (0, 0, 0), K, .006); box(w*1.003, .055, .002, (0, 0, h-.0006), T, .0005); box(.0025, .055, h*.3, (w/2+.0005, 0, h*.7), T, .0004); box(.0025, .055, h*.3, (-w/2-.0005, 0, h*.7), T, .0004)
        box(w*.3, .002, h*.24, (-w*.22, -d/2-.0008, h*.2), mat(IV, .8), .0004)
def sewing(loc, rz=0, s=1):
    C, G = mat(GRN, .25, coat=.8), mat(GOLD, .25, metal=1)
    with group(loc, rz, s):
        box(.44, .19, .035, (0, 0, 0), M(WALNUT), .008); box(.4, .15, .03, (0, 0, .035), C, .012); box(.085, .1, .21, (.145, 0, .06), C, .03); box(.35, .085, .075, (0, 0, .225), C, .03); box(.075, .085, .12, (-.145, 0, .15), C, .025)
        cyl(.0055, .075, (-.145, 0, .08), mat('#d8d8d8', .2, metal=1)); box(.03, .045, .004, (-.145, -.005, .067), mat('#d8d8d8', .2, metal=1), .001); cyl(.062, .02, (.185, 0, .262), G, (0, math.pi/2, 0)); cyl(.02, .02, (.2, 0, .262), C, (0, math.pi/2, 0))
        cyl(.004, .07, (.06, 0, .3), G); spool((.06, 0, .302), BUR); cyl(.014, .008, (-.145, -.043, .2), G, (math.pi/2, 0, 0)); box(.15, .001, .018, (.0, -.043, .25), G, .0003)
def spool(loc, c, s=1):
    with group(loc, 0, s): cyl(.021, .006, (0, 0, 0), M(OAK), bev=.002); cyl(.017, .04, (0, 0, .006), mat(c, .7, sheen=.5), bev=.003); cyl(.021, .006, (0, 0, .046), M(OAK), bev=.002)
def sunhat(loc, s=1, tilt=0):
    W = mat('#e3c791', .9, bump=.5, bscale=120)
    with group(loc, 0, s): lathe([(.0, .1), (.05, .1), (.085, .085), (.098, .05), (.103, .008), (.15, .004), (.205, -.004), (.206, .0), (.15, .009), (.107, .014)], W, ripple=lambda a, t: .02*math.sin(a*3)*t); lathe([(.1045, .012), (.1025, .035), (.101, .035), (.1, .012)], mat(BUR, .6))
def journey():
    plinth(1.0, .56, .1, (.0, .04, 0), '#c98b6c')
    with group((-.24, .12, .1), .22, 1.15): suitcase()
    books((.26, .06, .1), -.2); globe((.26, .07, .2525), .95); passport((-.02, -.36, 0), .35); passport((.13, -.34, 0), -.2, GRN); paperplane((.56, .1, .66), .9, 1.0); basket(.55, loc=(-.68, -.05, 0)); gift(.17, .15, .11, IV, BUR, (.66, -.12, 0), -.3)
def study():
    plinth(1.0, .5, .08, (0, .05, 0), '#c78468'); books((-.3, .05, .08), .15); books((-.3, .05, .2325), -.12); cap((-.3, .05, .385))
    with group((.12, -.02, .08), -.18, 1.15): laptop()
    with group((.46, .16, .08), 0, .85): lamp()
    pencils((-.02, -.13, .08)); gift(.16, .14, .1, GRN, '#e9c9b4', (-.6, -.16, 0), .3); basket(.45, loc=(.62, -.14, 0))
def business():
    plinth(.86, .46, .1, (0, .05, 0), '#cf9a77'); sewing((-.05, .05, .1), .25, 1.15)
    for i, c in enumerate((BUR, CLAY, IV, GRN)): soft(.27-.01*i, .19, .035, (.36, .1, .1+.031*i), mat(c, .9, sheen=.4), .3, .006, i)
    for x, y, c in ((-.34, -.1, GOLD), (-.28, -.14, CLAY), (-.38, -.16, BLU)): spool((x, y, .1), c, 1.25)
    spool((.36, .1, .23), GOLD, 1.3); basket(.6, c=GRN, loc=(-.58, .05, 0)); gift(.17, .15, .11, BUR, IV, (.6, -.12, 0), -.3)
    tube([(.05, -.12, .102), (.14, -.15, .102), (.2, -.1, .102), (.27, -.14, .102), (.33, -.2, .06), (.34, -.23, .004), (.42, -.28, .003)], .0012, mat(GOLD, .6), flat=.008)
def moving():
    carton(.46, .38, .34, (-.3, .06, 0), .12); carton(.36, .3, .26, (-.33, .06, .34), -.12); carton(.34, .3, .25, (.22, -.02, 0), -.2)
    with group((.22, -.02, .25), .1, .8): lamp()
    plant((.62, .16, 0), 1.0, GRN, 18, 6); gift(.2, .17, .13, BUR, '#e9c9b4', (-.02, -.34, 0), .3)
    with group((-.72, -.02, 0), 0, .95): vase()
    basket(.5, loc=(-.35, .06, .6)); 
def honeymoon():
    plinth(1.0, .56, .08, (0, .06, 0), '#d6a184')
    with group((-.22, .14, .08), .2, 1.15): suitcase()
    with group((.14, .1, .08), -.25, .9): suitcase()
    sunhat((-.05, -.36, .012), .95); glasses_pair((.38, -.08, .08)); plant((.66, .24, 0), 1.0, CLAY, 16, 9); basket(.55, c=GRN, loc=(-.6, .02, 0))
SC = dict(hero=(hero, '#dcab96', (1800, 1200), dict(yaw=-4, pitch=9, margin=.8)), wedding=(wedding, '#e9d6c5', (1600, 1000), dict(yaw=-6, pitch=10, margin=1.1)), birthday=(birthday, '#edc9b9', (1600, 1000), dict(yaw=0, pitch=8, margin=1.02)),
 baby=(baby, '#c9d1c1', (1600, 1000), dict(yaw=-8, pitch=12, margin=1.02)), home=(home, '#d9b09b', (1600, 1000), dict(yaw=-6, pitch=11, margin=.9)), graduation=(graduation, '#e8dcc6', (1600, 1000), dict(yaw=-4, pitch=13, margin=1.05)),
 festive=(festive, '#dcab96', (1600, 1000), dict(yaw=0, pitch=9, margin=1.05)), groupgift=(groupgift, '#c9d1c1', (1200, 1400), dict(yaw=-14, pitch=8, margin=1.0)), journey=(journey, '#dfc3a6', (1600, 1000), dict(yaw=-5, pitch=10, margin=1.0)), study=(study, '#c9d1c1', (1600, 1000), dict(yaw=-4, pitch=11, margin=1.0)), business=(business, '#e8dcc6', (1600, 1000), dict(yaw=-6, pitch=13, margin=1.0)),
 moving=(moving, '#edc9b9', (1600, 1000), dict(yaw=-6, pitch=10, margin=1.05)), honeymoon=(honeymoon, '#e9d6c5', (1600, 1000), dict(yaw=-5, pitch=10, margin=1.02)), shelf=(shelf, '#e8dcc6', (1500, 1200), dict(yaw=-12, pitch=5, margin=1.0)))
if __name__ == '__main__':
    out, k, smp = sys.argv[1], float(sys.argv[2]), int(sys.argv[3])
    for n in sys.argv[4:] or list(SC):
        try:
            reset(); f, bg, px, o = SC[n]; t = time.time(); f(); studio(bg, (int(px[0]*k), int(px[1]*k)), samples=smp, out=f'{out}/{n}.jpg', gobo=True, **o); print('OK', n, round(time.time()-t, 1), flush=True)
        except Exception: print('FAIL', n); traceback.print_exc()
