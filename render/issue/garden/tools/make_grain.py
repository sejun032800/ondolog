import sys; sys.dont_write_bytecode = True
"""종이 질감 만들기 — 입력 파일 0 · 결정론(시드 고정). README §7.

v3.1.0(묶음 9 덧붙임 3 · R85-2): PDF 용량을 줄이려고 **한 색 두 층**으로 다시 짰다.
  textures/grain-d.png  어두운 낱알 층  236 x 236 px  RGB 60 한 색 · 알파만 다르다
  textures/grain-l.png  밝은 낱알 층    236 x 236 px  RGB 250 한 색 · 알파만 다르다
  타일 20mm = 236px → **300DPI에서 낱알 1개 = 인쇄 점 1개**(뭉개짐 · 계단 0)
  알파 0 ~ 26(/255) 4단 · 어두운 층 낱알 38% · 밝은 층 28% · 어두운 층에 드문 굵은 잡티(2 x 2)
  층 불투명도 0.9(garden.css) → 실제로 덮는 양은 최대 26/255 x 0.9 = 9.2%
색이 한 값이라 PDF 안에서 색 채널이 거의 0바이트, 알파 4단이라 압축이 잘 된다 → 쪽마다 약 35KB(v3.0.0 0.77MB).
보이는 질감은 v3.0.0과 같게 맞췄다(300DPI 밝기 평균 225.9 · 표준편차 1.98 — v3.0.0 225.3 · 1.97).
같은 시드면 바이트가 같다. 사용: python3 tools/make_grain.py [출력 폴더]
"""
import pathlib
import numpy as np
from PIL import Image

SIZE, ALPHA_MAX, LEVELS = 236, 26, 4
LAYERS = {'grain-d.png': dict(color=60, density=.38, seed=1, fiber=.0016),
          'grain-l.png': dict(color=250, density=.28, seed=2, fiber=0.0)}


def layer(color, density, seed, fiber):
    rng = np.random.default_rng(seed)
    a = rng.beta(.55, 2.2, (SIZE, SIZE)) * ALPHA_MAX
    a[rng.random((SIZE, SIZE)) > density] = 0
    for y, x in rng.integers(0, SIZE - 1, (int(SIZE * SIZE * fiber), 2)):
        a[y:y + 2, x:x + 2] = ALPHA_MAX * .85          # 타일 안에서만 놓아 이음매가 없다
    q = np.linspace(0, ALPHA_MAX, LEVELS)
    a = np.round(q[np.abs(a[..., None] - q).argmin(-1)]).astype(np.uint8)
    c = np.full((SIZE, SIZE), color, np.uint8)
    return Image.fromarray(np.stack([c, c, c, a], -1), 'RGBA')


if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / 'textures'
    out.mkdir(parents=True, exist_ok=True)
    for name, kw in LAYERS.items():
        layer(**kw).save(out / name, optimize=True)
        print(out / name, (out / name).stat().st_size)
