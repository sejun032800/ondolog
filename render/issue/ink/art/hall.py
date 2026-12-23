import numpy as np, cv2
W,H=2480,3508
rng=np.random.default_rng(12)
img=np.zeros((H,W,3),np.float32)
VX,VY=1150,1560
def poly(pts,col,a=1.0):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.array(pts,np.int32)],255,cv2.LINE_AA); m=(m/255.0*a)[...,None]
    img[:]=img*(1-m)+np.array(col,np.float32)[None,None,:]*m
def lerp(p,q,t): return (p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t)
# 색(BGR)
CEIL=(70,92,120); LWALL=(40,62,95); RWALL=(88,130,175); FLOOR=(30,55,92); END=(150,190,215)
# 천장 · 벽 · 바닥(소실점으로)
ex0,ey0,ex1,ey1=VX-260,VY-420,VX+300,VY+380   # 끝 벽(문)
poly([(0,0),(W,0),(ex1,ey0),(ex0,ey0)],CEIL)
poly([(0,0),(ex0,ey0),(ex0,ey1),(0,H)],LWALL)
poly([(W,0),(W,H),(ex1,ey1),(ex1,ey0)],RWALL)
poly([(0,H),(ex0,ey1),(ex1,ey1),(W,H)],FLOOR)
poly([(ex0,ey0),(ex1,ey0),(ex1,ey1),(ex0,ey1)],END)
# 끝 벽의 열린 문 · 빛
poly([(ex0+150,ey0+120),(ex1-160,ey0+120),(ex1-160,ey1),(ex0+150,ey1)],(205,232,245))
# 오른쪽 벽 창(세 개) — 벽 위 사다리꼴
def wallpt(t,v):  # t: 0(앞) ~ 1(끝), v: 0(천장선) ~ 1(바닥선) 오른쪽 벽
    top=lerp((W,0),(ex1,ey0),t); bot=lerp((W,H),(ex1,ey1),t); return lerp(top,bot,v)
for t0,t1 in [(0.05,0.30),(0.40,0.58),(0.66,0.78)]:
    poly([wallpt(t0,0.18),wallpt(t1,0.18),wallpt(t1,0.58),wallpt(t0,0.58)],(190,225,248))
    # 창살
    for k in (0.33,0.66):
        tt=t0+(t1-t0)*k; a=wallpt(tt,0.18); b=wallpt(tt,0.58); cv2.line(img,(int(a[0]),int(a[1])),(int(b[0]),int(b[1])),(110,150,190),int(18*(1-tt*0.8)),cv2.LINE_AA)
    # 바닥 위 빛 자국(창에서 왼쪽으로 비스듬히)
    def floorpt(t,u):  # u: 0(오른쪽 벽) ~ 1(왼쪽 벽)
        r=lerp((W,H),(ex1,ey1),t); l=lerp((0,H),(ex0,ey1),t); return lerp(r,l,u)
    poly([floorpt(t0+0.04,0.05),floorpt(t1+0.02,0.05),floorpt(t1-0.06,0.55),floorpt(t0-0.04,0.55)],(150,200,235),0.75)
# 왼쪽 벽 문틀 둘
def lwall(t,v):
    top=lerp((0,0),(ex0,ey0),t); bot=lerp((0,H),(ex0,ey1),t); return lerp(top,bot,v)
for t0,t1 in [(0.25,0.42),(0.62,0.74)]:
    poly([lwall(t0,0.22),lwall(t1,0.22),lwall(t1,1.0),lwall(t0,1.0)],(60,88,125))
    poly([lwall(t0+0.015,0.26),lwall(t1-0.015,0.26),lwall(t1-0.015,0.98),lwall(t0+0.015,0.98)],(48,72,108))
# 벤치(오른쪽 벽 따라)
def fp(t,u):
    r=lerp((W,H),(ex1,ey1),t); l=lerp((0,H),(ex0,ey1),t); return lerp(r,l,u)
for (t0,t1) in [(0.30,0.52)]:
    seat=[fp(t0,0.06),fp(t1,0.06),fp(t1,0.20),fp(t0,0.20)]
    lift=lambda p,h: (p[0],p[1]-h)
    hgt=lambda t: 420*(1-t*0.9)
    poly([lift(seat[0],hgt(t0)),lift(seat[1],hgt(t1)),lift(seat[2],hgt(t1)),lift(seat[3],hgt(t0))],(32,50,78))
    for p,t in [(seat[0],t0),(seat[1],t1),(seat[3],t0),(seat[2],t1)]:
        x,y=p; h=hgt(t); cv2.line(img,(int(x),int(y)),(int(x),int(y-h)),(26,40,62),int(16*(1-t*0.8)),cv2.LINE_AA)
    # 등받이
    poly([lift(seat[0],hgt(t0)*1.9),lift(seat[1],hgt(t1)*1.9),lift(seat[1],hgt(t1)*1.55),lift(seat[0],hgt(t0)*1.55)],(36,56,86))
# 바닥 결
for k in range(60):
    u=rng.uniform(0,1); a=fp(0,u); b=fp(1,u); cv2.line(img,(int(a[0]),int(a[1])),(int(b[0]),int(b[1])),(24,46,80),2,cv2.LINE_AA)
# 화분(왼쪽 창턱 대신 오른쪽 벽 앞)

img=cv2.GaussianBlur(img,(0,0),6)
# 빛 번짐 · 비네팅 · 낟알
glow=cv2.GaussianBlur(np.clip(img-150,0,255),(0,0),60); img=img+glow*0.8
yy,xx=np.mgrid[0:H,0:W]; d=np.sqrt(((xx-W*0.55)/W)**2+((yy-H*0.48)/H)**2); img*= (1-0.75*np.clip(d-0.18,0,1))[...,None]
img+=rng.normal(0,9,(H,W,1))
img=np.clip(img,0,255).astype(np.uint8)
cv2.imwrite('os-hall.jpg',img,[cv2.IMWRITE_JPEG_QUALITY,88])
# 어깨너머 둘째 쪽 — 벤치 부분 확대(58 × 94mm 비율)
bx,by=1700,2250; ww=1300; hh=int(ww*94/58)
crop=img[by-hh//2:by+hh//2, bx-ww//2:bx+ww//2]
crop=cv2.resize(crop,(1218,1980),interpolation=cv2.INTER_CUBIC)
cv2.imwrite('os-bench.jpg',crop,[cv2.IMWRITE_JPEG_QUALITY,88])
cv2.imwrite('/tmp/hall.jpg',np.hstack([cv2.resize(img,(620,877)),cv2.resize(crop,(540,877))]))
