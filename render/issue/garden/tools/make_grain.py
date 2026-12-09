import sys; sys.dont_write_bytecode = True
"""종이 질감 만들기 — 입력 파일 0 · 결정론(시드 고정). README §질감.

출력: textures/grain.png  600 x 600 px RGBA · 60mm 타일로 깐다(garden.css `--grain-size`)
값:   회색 30 ~ 250(낱알마다) · 알파 0 ~ 33(/255, 약 12.9%) · 낱알의 약 30%는 알파 0
      층 불투명도 0.9(garden.css) → 실제로 덮는 양은 최대 33/255 x 0.9 = 11.6%
낱알마다 독립이라 타일 이음매가 없다(가장자리를 잇는 무늬가 없음). 같은 시드면 바이트가 같다.
사용: python3 tools/make_grain.py [출력 경로]
"""
import pathlib
import numpy as np
from PIL import Image

SEED, SIZE, ALPHA_MAX, GRAY = 20261208, 600, 33, (30, 250)

def make() -> Image.Image:
    rng = np.random.default_rng(SEED)
    gray = rng.integers(GRAY[0], GRAY[1] + 1, (SIZE, SIZE)).astype(np.uint8)
    a = rng.beta(0.55, 2.2, (SIZE, SIZE)) * ALPHA_MAX
    a[rng.random((SIZE, SIZE)) < 0.30] = 0
    # 드문 굵은 잡티(2x2) — 종이 섬유 느낌. 타일 안에서만 놓아 이음매가 없게 한다
    k = rng.integers(0, SIZE - 1, (900, 2))
    for y, x in k:
        a[y:y + 2, x:x + 2] = np.maximum(a[y:y + 2, x:x + 2], ALPHA_MAX * 0.85)
        gray[y:y + 2, x:x + 2] = rng.integers(40, 120)
    alpha = np.clip(np.round(a), 0, ALPHA_MAX).astype(np.uint8)
    rgba = np.stack([gray, gray, gray, alpha], -1)
    return Image.fromarray(rgba, 'RGBA')

if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / 'textures' / 'grain.png'
    out.parent.mkdir(parents=True, exist_ok=True)
    make().save(out, optimize=True)
    print(out, out.stat().st_size)
