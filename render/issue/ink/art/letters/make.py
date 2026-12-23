# 28쪽 GUESSTIMATE · 38쪽 What's Next? 글자 그림(v4.2.4 · 38쪽 간격 v4.2.5) — OFL 서체 Archivo Black로 새로 짬. 원본 그림을 밑에 깔지 않음.
#   python3 make.py <출력 폴더>   → guesstimate-letters.png(62×297mm) · whats-next.png(186.1×46.7mm), 300dpi
import sys, asyncio, math, pathlib
from playwright.async_api import async_playwright
D = pathlib.Path(__file__).resolve().parent; OUT = pathlib.Path(sys.argv[1])
FONT = (D / 'archivo-black-latin-400-normal.woff2').as_uri()
HEAD = f"""<!doctype html><html><head><meta charset=utf-8><style>@font-face{{font-family:AB;src:url({FONT})}}
html,body{{margin:0;background:transparent}} .c{{position:relative;overflow:hidden}} .l{{position:absolute;font-family:AB;line-height:1;white-space:nowrap;color:#111}}</style></head><body>"""

# 28쪽: 한 줄로 쌓되 글자마다 좌우로 밀고 기울임(정해 둔 값 — 매번 같은 그림)
G_W, G_H = 732, 3508
G_LET = 'GUESSTIMATE'
G_X = [-0.04, 0.22, 0.02, 0.26, -0.06, 0.18, 0.46, -0.02, 0.24, 0.00, 0.30]   # 띠 폭 대비 왼쪽 끝
G_R = [-9, 7, -4, 11, -12, 5, 14, -6, 9, -10, 4]                          # 기울기(도)
def guess():
    step = G_H / len(G_LET); fs = step * 1.42
    s = [HEAD, f'<div class=c style="width:{G_W}px;height:{G_H}px">']
    for i, ch in enumerate(G_LET):
        s.append(f'<div class=l style="left:{G_X[i]*G_W:.0f}px;top:{i*step - fs*0.17:.0f}px;font-size:{fs:.0f}px;transform:rotate({G_R[i]}deg) scaleX(1.12);transform-origin:40% 60%">{ch}</div>')
    return ''.join(s) + '</div></body></html>', (G_W, G_H)

# 38쪽: 가로 한 줄 · 글자 사이를 좁혀 붙이고 기준선을 물결(사인)로 출렁이게
N_W, N_H = 2198, 552
N_TXT = "What\u2019s Next?"
def nxt():
    fs = 360; s = [HEAD, f'<div class=c id=c style="width:{N_W}px;height:{N_H}px">']
    for i, ch in enumerate(N_TXT):
        s.append(f'<span class=l data-i={i} style="font-size:{fs}px">{"&nbsp;" if ch == " " else ch}</span>')
    js = """<script>
    const els=[...document.querySelectorAll('.l')]; const track=-0.025;
    const lay=(fs)=>{ let x=0; els.forEach((e,i)=>{ e.style.fontSize=fs+'px'; const w=e.getBoundingClientRect().width; e.style.left=x+'px';
      const ap=e.textContent==='\u2019', k=ap?i+1:i;   // v4.2.5: 따옴표는 뒤 s와 같은 높이(s에 붙어 읽히게)
      if(ap) { x+=0.13*fs; }                    // v4.2.5: 따옴표는 앞 t에서 조금만 띄움
      if(e.textContent==='\u00a0') { x+=0.10*fs; }       // 낱말 사이(s와 N)를 따옴표-s보다 넓게
      if(e.textContent==='?') { x+=0.13*fs; }            // 끝의 t와 물음표를 조금 뗌
      const dy=Math.sin(k*1.05+0.3)*fs*0.15; e.style.top=(H/2-fs*0.55+dy)+'px'; e.style.left=x+'px'; x+=w+(ap?-0.15:track)*fs; }); return x-track*fs; };
    const W=%d, H=%d; let fs=300; fs=fs*W/lay(fs)*0.955; lay(fs);
    </script>""" % (N_W, N_H)
    return ''.join(s) + '</div>' + js + '</body></html>', (N_W, N_H)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for name, fn in (('guesstimate-letters.png', guess), ('whats-next.png', nxt)):
            html, (w, h) = fn(); f = D / '_t.html'; f.write_text(html, encoding='utf-8')
            pg = await b.new_page(viewport={'width': w, 'height': h}); await pg.goto(f.as_uri())
            await pg.evaluate('document.fonts.ready.then(()=>1)'); await pg.wait_for_timeout(100)
            await pg.screenshot(path=str(OUT / name), omit_background=True); await pg.close(); f.unlink()
        await b.close()
asyncio.run(main())
