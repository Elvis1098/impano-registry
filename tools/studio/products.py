import sys, time, traceback
from models import *
out = sys.argv[1]; res = int(sys.argv[2]); smp = int(sys.argv[3]); names = sys.argv[4:] or list(CAT)
for n in names:
    try:
        reset(); f, bg, o = CAT[n]; t = time.time(); f(); studio(BG[bg], (res, res), samples=smp, out=f'{out}/{n}.jpg', **o); print('OK', n, round(time.time()-t, 1), flush=True)
    except Exception: print('FAIL', n); traceback.print_exc()
