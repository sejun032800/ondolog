import sys; sys.dont_write_bytecode=True
"""캔버스 40쪽 ↔ ink 12월호 견본 비교(묶음 11b) — 글자 조각(텍스트 노드)마다 글꼴 · 크기 · 굵기 · 자간 · 행간 · 색 · 자리(mm).

  python3 tools/compare.py <캔버스 원본 폴더(project/ 또는 pages/가 든 폴더)> [쪽 번호 ...]
  TH=0.5 python3 tools/compare.py ...     # 자리 문턱(mm, 기본 1)
캔버스 쪽은 project/*.dc.html(v4.2.2 캔버스 원본 zip) 또는 pages/*.dc.html(옛 견본 zip)을 연다.
v4.2.3: 캔버스 쪽의 @font-face(/_blob/… 주소 — 파일 밖에서는 안 열림)를 모두 지우고 이 폴더의 fonts-ink.css를 끼운다 — 서체가 대체 글꼴로
떨어져 생기던 거짓 자리 차이(17–40쪽 약 150건)가 없어진다. 인터넷 0.
판면 가장자리 10mm 안쪽에 있던 글자(재단 하한으로 옮긴 것)의 자리 차이는 세지 않는다(r188 §4).
결과: 화면 요약 + compare.json"""
import asyncio, json, pathlib, re, collections
from playwright.async_api import async_playwright
INK=pathlib.Path(__file__).resolve().parent.parent; CAN=pathlib.Path(sys.argv[1]).resolve(); sys.path.insert(0,str(INK/'tools'))
import importlib, importlib.util; check=importlib.import_module('check'); from cases import CASES
spec=importlib.util.spec_from_file_location('smp',INK/'tools'/'sample.py'); smp=importlib.util.module_from_spec(spec); spec.loader.exec_module(smp)
SEQ=smp.BOOKS['dec2026']
EX=r"""() => { const out=[]; const MM=96/25.4; const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 let n; while((n=w.nextNode())){ const t=n.textContent.replace(/\s+/g,' ').trim(); if(!t) continue; const el=n.parentElement; if(!el) continue;
  const cs=getComputedStyle(el); if(cs.visibility==='hidden'||cs.display==='none') continue; const r=document.createRange(); r.selectNodeContents(n);
  const rs=[...r.getClientRects()].filter(q=>q.width>0); if(!rs.length) continue; const q=rs[0];
  if(q.right<0||q.left>794||q.bottom<0||q.top>1123) continue;
  out.push({t, ff:cs.fontFamily.split(',')[0].replace(/["']/g,'').trim(), fs:+(parseFloat(cs.fontSize)*0.75).toFixed(2), fw:cs.fontWeight,
   ls:cs.letterSpacing==='normal'?0:+(parseFloat(cs.letterSpacing)/parseFloat(cs.fontSize)).toFixed(3), lh:cs.lineHeight==='normal'?'n':+(parseFloat(cs.lineHeight)/parseFloat(cs.fontSize)).toFixed(2),
   c:cs.color, x:+(q.left/MM).toFixed(1), y:+(q.top/MM).toFixed(1), R:+(r.getBoundingClientRect().right/MM).toFixed(1), B:+(r.getBoundingClientRect().bottom/MM).toFixed(1)}); } return out; }"""
def norm(t): return re.sub(r'\s+',' ',t).strip()
NAMES=["Artboard-iupk","Contents","Note","Date-04","Date-05","Date-06","Date-07","Words-08","Us-09","Us-10","Us-11","Us-12","Love-13","Days-14","Days-15","Days-16","Days-17","Between-18","Between-19","Guest-20","Guest-21","Guest-22","Love500-24","Kyeol-23","Kyeol-24","Kyeol-25","Kyeol-26","Guess-27","Guess-28","League-29","League-30","Over-29","Over-30","Ads-31","Ads-32","Apx-33","Apx-34","Next-37","Colophon-38","Back-39"]
FF=re.sub(r'url\((?!["\']?(?:file|data):)["\']?([^)"\']+)["\']?\)',lambda m:'url('+(INK/m.group(1)).as_uri()+')',(INK/'fonts-ink.css').read_text(encoding='utf-8'))
DIR=CAN/'project' if (CAN/'project').is_dir() else CAN/'pages'
async def canvas(pg,n):
    f=DIR/f'{n}.dc.html'
    src=f.read_text(encoding='utf-8')
    body=src.split('<x-dc>')[1].split('</x-dc>')[0].replace('<helmet>','').replace('</helmet>','')
    body=re.sub(r'<link[^>]*>','',body); body=re.sub(r'@font-face\s*\{[^}]*\}','',body)
    p=DIR/'_compare.html'; p.write_text('<!doctype html><html><head><meta charset=utf-8><style>html,body{margin:0;padding:0;overflow:hidden}'+FF+'</style></head><body>'+body+'</body></html>',encoding='utf-8')
    await pg.goto(p.as_uri(),wait_until='networkidle'); await pg.wait_for_timeout(300)
    out=await pg.evaluate(EX); p.unlink(); return out
async def ink(pg,i,name):
    cfg=dict(CASES[name]); cfg['html']={**cfg.get('html',{}),'@page':f'{i:02d}'}
    await check.open_case(pg,name,cfg,'R' if i%2 else 'L','ink','')
    return await pg.evaluate(EX)
def match(A,B):
    byt=collections.defaultdict(list)
    for j,b in enumerate(B): byt[b['t']].append(j)
    used=set(); pairs=[]; ua=[]
    for a in A:
        js=[j for j in byt.get(a['t'],[]) if j not in used]
        if not js: ua.append(a); continue
        j=min(js,key=lambda j:abs(B[j]['y']-a['y'])+abs(B[j]['x']-a['x'])); used.add(j); pairs.append((a,B[j]))
    ub=[b for j,b in enumerate(B) if j not in used]; return pairs,ua,ub
KEYS=['ff','fs','fw','ls','lh','c']
async def main():
    pages=[int(x) for x in sys.argv[2:]] or list(range(1,41))
    res={}; tot=same=0
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':794,'height':1123})).new_page()
        for i in pages:
            A=await canvas(pg,NAMES[i-1]); B=await ink(pg,i,SEQ[i-1])
            pairs,ua,ub=match(A,B); d=[]
            for a,bb in pairs:
                tot+=1; diff={k:(a[k],bb[k]) for k in KEYS if a[k]!=bb[k] and not (k in('ls',) and abs((a[k] or 0)-(bb[k] or 0))<0.006) and not (k=='fs' and abs(a[k]-bb[k])<0.06) and not(k=='lh' and a[k]!='n' and bb[k]!='n' and abs(a[k]-bb[k])<0.015)}
                mv=max(abs(a['x']-bb['x']),abs(a['y']-bb['y']))
                edge = a['x']<10.05 or a['R']>199.95 or a['y']<10.05 or a['B']>286.95
                if not diff: same+=1
                TH=float(__import__("os").environ.get("TH","1"))
                if mv>TH and edge: mv=0
                if diff or mv>TH: d.append({"t":a["t"][:40],"diff":diff,"pos":[a["x"],a["y"],bb["x"],bb["y"]] if mv>TH else None})
            res[i]={'canvas':NAMES[i-1],'ink':SEQ[i-1],'pairs':len(pairs),'diffs':d,'onlyCanvas':[a['t'][:50] for a in ua],'onlyInk':[b_['t'][:50] for b_ in ub]}
            na=sum(1 for x in d if x['diff']); npos=sum(1 for x in d if x['pos'])
            print(f'p{i:02d} {SEQ[i-1]:22s} pairs {len(pairs):3d} attr {na:3d} pos>TH {npos:3d} onlyC {len(ua):2d} onlyI {len(ub):2d}')
        await b.close()
    print('TOTAL',tot,'same',same, f'{same/max(tot,1):.1%}')
    import os
    old=json.load(open('compare.json')) if os.path.exists('compare.json') else {}
    old.update({str(k):v for k,v in res.items()}); json.dump(old,open('compare.json','w'),ensure_ascii=False,indent=1)
asyncio.run(main())
