import sys; sys.dont_write_bytecode = True
"""견본 사진 만들기 — **계산으로 그린 그림만**(실제 사진 0 · 입력 파일 0 · 결정론). R180-4 · 요청서 1절.

미리보기 · 견본 PDF 전용이다. images/sample/은 렌더 결과에 들어가면 안 된다(README §9).
장면은 모두 도형 · 그라데이션 · 잡음으로 짓고, 보정은 시안 photos.py의 값(검정 22 · 흰 240 · 채도 0.8 · 따뜻함 R1.03 B0.94 ·
대비 1.06)을 흉내만 낸다 — 실제 보정은 렌더러 일이다(H2). 듀오톤 두 장(_gdn · _gdnn)은 보정 종류 견본이다.
사용: python3 tools/make_samples.py   → images/sample/*.jpg
"""
import pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = pathlib.Path(__file__).resolve().parent.parent / 'images' / 'sample'
rng = np.random.default_rng(20261208)


def hexrgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def vgrad(w, h, stops):
    y = np.linspace(0, 1, h)[:, None]
    pos = np.array([p for p, _ in stops]); cols = np.array([hexrgb(c) for _, c in stops])
    col = np.stack([np.interp(y[:, 0], pos, cols[:, k]) for k in range(3)], -1)
    return np.repeat(col[:, None, :], w, 1)


def grade(a):
    lum = a @ [0.299, 0.587, 0.114]
    a = lum[..., None] + (a - lum[..., None]) * 0.80
    a = 22 + a * (240 - 22) / 255
    a = a * np.array([1.03, 1.0, 0.94])
    a = np.clip((a - 128) * 1.06 + 128, 0, 255)
    return np.clip(a + rng.normal(0, 5, a.shape[:2])[..., None], 0, 255)


def duo(a, stops):
    l = (a @ [0.299, 0.587, 0.114]) / 255
    l = np.clip((l - .04) / .92, 0, 1)
    pos = np.array([p for p, _ in stops]); cols = np.array([hexrgb(c) for _, c in stops])
    res = np.stack([np.interp(l, pos, cols[:, k]) for k in range(3)], -1)
    return np.clip(res + rng.normal(0, 6, res.shape[:2])[..., None], 0, 255)


GDN = [(0, '#1A1F14'), (0.42, '#485E30'), (0.7, '#9CAD8C'), (0.9, '#F1C8CB'), (1, '#ECE0DA')]
GDNN = [(0, '#1A1F14'), (0.5, '#485E30'), (0.8, '#7E8C69'), (0.93, '#F6B0BB'), (1, '#F1C8CB')]


def to_img(a): return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))


def blur(img, r): return img.filter(ImageFilter.GaussianBlur(r))


def sky_city(w, h):
    """노을 하늘 + 구름 띠 + 건물 실루엣(가로 · 펼침)"""
    a = vgrad(w, h, [(0, '#7F93A8'), (.45, '#C9B7B5'), (.62, '#E9C3B4'), (1, '#8D8A84')])
    im = to_img(a); d = ImageDraw.Draw(im, 'RGBA')
    for _ in range(26):
        cx, cy = rng.uniform(0, w), rng.uniform(.05, .5) * h
        rx, ry = rng.uniform(.05, .2) * w, rng.uniform(.012, .04) * h
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(245, 236, 232, int(rng.uniform(40, 110))))
    im = blur(im, w / 300); d = ImageDraw.Draw(im, 'RGBA')
    x = 0
    while x < w:
        bw = rng.uniform(.025, .07) * w; bh = rng.uniform(.12, .42) * h
        if rng.random() < .25: bh *= 1.5
        top = h * .78 - bh
        tone = int(rng.uniform(40, 80))
        d.rectangle([x, top, x + bw, h], fill=(tone, tone + 4, tone + 8, 255))
        for wy in np.arange(top + 8, h * .78, h / 60):
            for wx in np.arange(x + 5, x + bw - 6, w / 260):
                if rng.random() < .22: d.rectangle([wx, wy, wx + w / 700, wy + h / 160], fill=(232, 205, 160, 200))
        x += bw + rng.uniform(0, .01) * w
    d.rectangle([0, h * .78, w, h], fill=(70, 74, 70, 255))
    return np.asarray(blur(im, 1.2), float)


def plate(w, h, base='#E8DDD2'):
    """식탁 위 접시(위에서 본 원 · 원)"""
    a = vgrad(w, h, [(0, '#6E5B4C'), (1, '#4E4038')]); im = to_img(a); d = ImageDraw.Draw(im, 'RGBA')
    for _ in range(3):
        cx, cy, r = rng.uniform(.2, .8) * w, rng.uniform(.2, .8) * h, rng.uniform(.18, .34) * min(w, h)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=tuple(int(v) for v in hexrgb(base)) + (255,))
        d.ellipse([cx - r * .72, cy - r * .72, cx + r * .72, cy + r * .72], fill=(214, 200, 182, 255))
        for _ in range(40):
            px, py, pr = cx + rng.normal(0, r * .28), cy + rng.normal(0, r * .28), rng.uniform(.03, .09) * r
            col = [(180, 120, 70), (120, 140, 80), (210, 170, 110), (160, 70, 60)][rng.integers(4)]
            d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=col + (230,))
    return np.asarray(blur(im, 1.5), float)


def night_street(w, h):
    """밤길 — 소실점으로 모이는 길 + 불빛 망울"""
    a = vgrad(w, h, [(0, '#1D2230'), (.55, '#3A3550'), (1, '#6C5A60')]); im = to_img(a); d = ImageDraw.Draw(im, 'RGBA')
    vx, vy = w * .5, h * .48
    d.polygon([(0, h), (w, h), (vx + w * .03, vy), (vx - w * .03, vy)], fill=(120, 96, 110, 255))
    for k in range(-6, 7):
        d.line([(vx, vy), (w * .5 + k * w * .25, h)], fill=(160, 130, 150, 120), width=2)
    for _ in range(60):
        x, y, r = rng.uniform(0, w), rng.uniform(.1, .5) * h, rng.uniform(.004, .02) * w
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 214, 150, int(rng.uniform(80, 200))))
    for side in (-1, 1):
        for i in range(9):
            t = i / 9; x = vx + side * (w * .05 + t * w * .55); top = vy - (h * .05 + t * h * .5)
            x2 = x + side * w * .06
            d.rectangle([min(x, x2), top, max(x, x2), vy + t * h * .4], fill=(40, 38, 52, 255))
    return np.asarray(blur(im, 1.6), float)


def trees(w, h, light=False):
    """나무 줄기 · 잎 망울(세로)"""
    a = vgrad(w, h, [(0, '#B9C3B0'), (.6, '#7D8B6C'), (1, '#4C5A3F')]); im = to_img(a); d = ImageDraw.Draw(im, 'RGBA')
    for _ in range(140):
        x, y, r = rng.uniform(0, w), rng.uniform(0, .7) * h, rng.uniform(.03, .12) * w
        g = int(rng.uniform(70, 150)); d.ellipse([x - r, y - r, x + r, y + r], fill=(g - 30, g, g - 50, 140))
    for _ in range(7):
        x = rng.uniform(0, w); tw = rng.uniform(.02, .05) * w
        d.polygon([(x, h), (x + tw, h), (x + tw * .6, h * .2), (x + tw * .4, h * .2)], fill=(52, 46, 40, 255))
    if light:
        for _ in range(240):
            x, y, r = rng.uniform(0, w), rng.uniform(0, .9) * h, rng.uniform(.003, .01) * w
            d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 232, 170, 220))
    return np.asarray(blur(im, 2.2), float)


def window(w, h):
    """창가 — 창틀 격자 + 빛"""
    a = vgrad(w, h, [(0, '#DCCFC0'), (1, '#A99683')]); im = to_img(a); d = ImageDraw.Draw(im, 'RGBA')
    for i in range(1, 4): d.rectangle([w * i / 4 - 6, 0, w * i / 4 + 6, h], fill=(80, 64, 52, 255))
    for j in range(1, 3): d.rectangle([0, h * j / 3 - 6, w, h * j / 3 + 6], fill=(80, 64, 52, 255))
    d.ellipse([w * .55, h * .55, w * 1.2, h * 1.2], fill=(250, 238, 214, 120))
    d.rectangle([0, h * .82, w, h], fill=(120, 92, 70, 255))
    d.ellipse([w * .2, h * .74, w * .38, h * .86], fill=(236, 226, 210, 255))
    return np.asarray(blur(im, 2.0), float)


def field(w, h):
    """꽃밭 — 하늘 + 들판 + 꽃 망울(표지 · 세로)"""
    a = vgrad(w, h, [(0, '#9FB2C2'), (.42, '#DCD3CC'), (.5, '#A7B091'), (1, '#4E5B3A')]); im = to_img(a); d = ImageDraw.Draw(im, 'RGBA')
    for _ in range(500):
        y = rng.uniform(.5, 1) * h; s = (y / h - .45) * 2
        x, r = rng.uniform(0, w), rng.uniform(.004, .02) * w * s
        col = [(240, 196, 200), (246, 176, 187), (250, 240, 230), (226, 210, 150)][rng.integers(4)]
        d.ellipse([x - r, y - r, x + r, y + r], fill=col + (230,))
    d.ellipse([w * .25, h * .35, w * .75, h * .75], fill=(240, 228, 222, 70))
    return np.asarray(blur(im, 1.4), float)


def save(name, a): to_img(a).save(OUT / f'{name}.jpg', quality=84, optimize=True); print(name, a.shape[1], a.shape[0])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    save('cover', grade(field(1240, 1754)))
    save('da_open', grade(sky_city(2480, 1100)))          # 펼침 420 x 186mm
    save('da_01', grade(night_street(1100, 1600)))
    save('da_02', grade(plate(1300, 1300)))
    save('da_03', grade(window(1200, 1500)))
    save('da_04', grade(plate(1500, 1000, '#F1E6DA')))
    save('da_05', grade(trees(1500, 1000)))
    save('da_06', grade(window(1500, 1000)))
    save('recall_gdn', duo(sky_city(1400, 1900), GDN))
    save('sw_open_gdnn', duo(plate(1240, 1754), GDNN))
    save('back_gdnn', duo(trees(1240, 1754, light=True), GDNN))
    save('pb_port', grade(trees(1200, 1500, light=True)))
    save('pb_land', grade(sky_city(1600, 1100)))
    save('pc_01', grade(plate(1600, 1100)))
    save('pc_02', grade(trees(1600, 1100, light=True)))
    save('tm_01', grade(trees(1100, 1100)))
    save('tm_02', grade(window(1100, 1200)))


if __name__ == '__main__':
    main()
