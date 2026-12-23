# 23쪽 필기체 그림(v4.2.5 · 후보 2 Herr Von Muellerhoff, PM r200 결정)
#   python3 make.py layout.json <출력 폴더>  → love-you-script.png
# 줄마다 잉크 폭이 정해진 mm가 되도록 글자 크기를 정하고, 쪽 좌표(mm)에 놓은 뒤 기울인다(자동 맞춤 없음 · 원본을 밑에 깔지 않음).
# 출력: 그림 + 줄마다 잉크 테두리(쪽 mm) — 두 줄 폭 ≥ 157.5mm(판 폭 3/4) · 아래 끝 ≤ 아래 글자 윗선 − 여유 를 확인한다.
import sys, asyncio, json, pathlib
from playwright.async_api import async_playwright
from PIL import Image
D = pathlib.Path(__file__).resolve().parent
L = json.load(open(sys.argv[1])); OUT = pathlib.Path(sys.argv[2])
DPI = 300 / 25.4
BX, BY, BWm, BHm = L['box_mm']                        # 그림 상자(쪽 좌표 mm): 왼쪽 · 위 · 폭 · 높이
W, H = round(BWm * DPI), round(BHm * DPI)
HTML = """<!doctype html><html><head><meta charset=utf-8><style>
@font-face{font-family:F;src:url(%(file)s)}
html,body{margin:0;background:transparent}
.t{position:absolute;font-family:F;color:%(color)s;white-space:nowrap;line-height:1;transform-origin:0 0;-webkit-text-stroke:%(stroke)spx %(color)s}
</style></head><body><div class=t id=a>%(l1)s</div><div class=t id=b>%(l2)s</div></body></html>"""
# 1) 글자 크기를 줄의 잉크 폭으로 정함(기울이기 전) — 한 줄씩 그려 재기
async def ink_box(pg, id_):
    raw = OUT / '_r.png'; await pg.screenshot(path=str(raw), omit_background=True)
    bb = Image.open(raw).getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox(); raw.unlink(); return bb
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': W * 2, 'height': H * 2})
        f = D / '_t.html'; f.write_text(HTML % dict(file=(D / L['file']).as_uri(), stroke=L.get('stroke', 0), color=L.get('color', '#EC4165'), l1='Love', l2='you'), encoding='utf-8')
        await pg.goto(f.as_uri()); await pg.evaluate('document.fonts.ready.then(()=>1)')
        size = {}
        for id_ in ('a', 'b'):   # 기울이지 않고 100px에서 잉크 폭을 재서 비례
            await pg.evaluate("""([id, other]) => { const e = document.getElementById(id); e.style.fontSize = '100px'; e.style.left = '200px'; e.style.top = '200px';
              e.style.transform = 'none'; e.style.visibility = 'visible'; document.getElementById(other).style.visibility = 'hidden'; }""", [id_, 'b' if id_ == 'a' else 'a'])
            bb = await ink_box(pg, id_); size[id_] = 100 * L[id_]['ink_w_mm'] * DPI / (bb[2] - bb[0])
        # 2) 놓기: 줄의 잉크 왼쪽 위가 (x_mm, y_mm)에 오도록 — 기울기는 그 점을 축으로
        rep = {}
        for id_ in ('a', 'b'):
            s = L[id_]
            await pg.evaluate("""([id, other, fs]) => { const e = document.getElementById(id); e.style.fontSize = fs + 'px'; e.style.left = '0px'; e.style.top = '0px'; e.style.transform = 'none';
              e.style.visibility = 'visible'; document.getElementById(other).style.visibility = 'hidden'; }""", [id_, 'b' if id_ == 'a' else 'a', size[id_]])
            bb = await ink_box(pg, id_)
            tx = (s['x_mm'] - BX) * DPI - bb[0]; ty = (s['y_mm'] - BY) * DPI - bb[1]
            await pg.evaluate("""([id, tx, ty, ox, oy, rot]) => { const e = document.getElementById(id); e.style.left = tx + 'px'; e.style.top = ty + 'px';
              e.style.transformOrigin = ox + 'px ' + oy + 'px'; e.style.transform = 'rotate(' + rot + 'deg)'; }""", [id_, tx, ty, bb[0], bb[1], L['rot']])
            bb2 = await ink_box(pg, id_)
            rep[id_] = {'font_px': round(size[id_]), 'ink_mm': [round(BX + bb2[0] / DPI, 1), round(BY + bb2[1] / DPI, 1), round(BX + bb2[2] / DPI, 1), round(BY + bb2[3] / DPI, 1)]}
        for id_ in ('a', 'b'):
            await pg.evaluate("(id) => document.getElementById(id).style.visibility = 'visible'", id_)
        raw = OUT / '_all.png'; await pg.screenshot(path=str(raw), omit_background=True, clip={'x': 0, 'y': 0, 'width': W, 'height': H})
        Image.open(raw).save(OUT / 'love-you-script.png'); raw.unlink()
        await b.close(); f.unlink()
    for id_ in ('a', 'b'):
        x0, y0, x1, y1 = rep[id_]['ink_mm']; rep[id_]['width_mm'] = round(x1 - x0, 1)
    print(json.dumps(rep))
asyncio.run(main())
