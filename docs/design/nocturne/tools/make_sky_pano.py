"""우리의 하늘 360° 원본 만들기 — 묶음 7 (G1 · R158-13 · R175-3)

**합성 원본**: 사진을 한 장도 쓰지 않는다. 입력 파일 0 — 하늘 색 · 은하수 · 별을 모두 계산(주기 잡음 · 가우스 띠 · 점)으로 그린다.
(patch10 판은 들어가는 창 0~45°에 앱 그림 sky_world.jpg를 잘라 심었다. 이번 판은 그것도 쓰지 않는다 — 출처를 따질 그림이 0이다)

만드는 규칙
  1. 투영 · 크기는 patch10과 같다 — 원통 띠 · 가로 0°~360°(왼쪽 끝 = 오른쪽 끝) · 세로 −15°(지평선 아래) ~ +90°(천정).
     1° = 8.656pt · 1.25x → 3896 × 1136px · 지평선 줄 y = 974 · JPEG 품질 86.
  2. 은하수 = **낮은 물결 띠가 한 바퀴**. 띠 중심 높이 e(θ) = 21° + 9°·sin(3θ+0.6) + 4°·sin(5θ+2.1) + 2°·sin(7θ+0.3)
     (θ는 라디안 · 정수배 사인만 써서 360°에서 처음과 똑같이 이어진다) → 높이 약 8° ~ 36°에서 물결친다.
     띠 두께(반폭) 6.5° + 바깥 번짐 15°. 띠 안에 어두운 먼지 줄 · 결(잡음)을 넣는다.
  3. 들어가는 쪽(0° ~ 45°)에는 patch10 C01 하늘처럼 **세로 줄기**가 하나 솟는다(θ ≈ 13°, 띠에서 천정까지 · 위로 갈수록 옅게).
     C01 그림과 결은 같지만 **같은 그림은 아니다**(사진을 쓰지 않으므로) — 앱의 C01도 이 원본의 0°~45° 구간을 쓰면 들어가고 나올 때 튀지 않는다.
  4. 하늘 바탕은 위 → 지평선으로 진남색 → 보랏빛(세 점 색 사이 매끈한 곡선). 지평선 아래는 땅 색(앱이 지평선 실루엣을 위에 그린다).
  5. 별 = 점. 띠 안이 더 촘촘하다. 크기 3단(0.8 · 1.2 · 1.8px@1x). 반짝이는 별은 그리지 않는다(앱이 CSS로 20개만 숨 쉬게 한다).
  6. 모든 잡음 · 별 · 띠를 둘레로 감아 계산한다 — 양 끝 열이 이어진다(확인: 양 끝을 붙인 띠 그림).
  7. 밝기: 지평선 위 하늘 평균 밝기(L)를 **patch10의 들어가는 창(C01 그림) 평균 18.3**에 맞춘다(목표 17~20). 앱이 하늘 위에 덮는 층
     (위 150pt 진남 그라데이션 α .55 → 0 + 보랏빛 막 α .18)은 띠 어디에나 같게 덮이므로, 원본의 평균을 C01과 맞추면 앱에서도 같은 비율로
     보인다. patch10 판은 창 밖 평균이 9.3(창의 51%)이라 돌면 어두워졌다 — 이번 판은 360° 어디서나 창과 같은 밝기다.

사용: python make_sky_pano.py <출력 경로>   (numpy · Pillow · 시드 고정 = 같은 그림)
"""
import sys
import numpy as np
from PIL import Image

S = 1.25
PT_PER_DEG = 779 / 90
PX_PER_DEG = PT_PER_DEG * S                         # 10.82
W = int(round(360 * PT_PER_DEG * S / 8)) * 8        # 3896
H_SKY = int(round(779 * S))                         # 974
H = int(round(909 * S / 8)) * 8                     # 1136
SEED = 20261206
GAIN = 1.0                                          # 밝기 조정(규칙 7) — 아래 main()이 맞춘다


def periodic_noise(h, w, scales, rng):
    out = np.zeros((h, w), np.float32)
    amp = 1.0
    for cells in scales:
        gw, gh = cells, max(2, int(cells * h / w * 2))
        g = rng.random((gh, gw)).astype(np.float32)
        g3 = np.concatenate([g, g, g], axis=1)                       # 세 바퀴 이어 키우고 가운데 한 바퀴만 — 양 끝이 정확히 이어진다
        im = Image.fromarray(g3).resize((3 * w, h), Image.BICUBIC)
        out += amp * np.asarray(im, np.float32)[:, w:2 * w]
        amp *= 0.55
    out -= out.min(); out /= max(out.max(), 1e-6)
    return out


def wrap_dx(x, c, w):
    d = np.abs(x - c)
    return np.minimum(d, w - d)


def render(gain, rng_seed=SEED):
    rng = np.random.default_rng(rng_seed)
    y = np.arange(H, dtype=np.float32)[:, None]
    x = np.arange(W, dtype=np.float32)[None, :]
    theta = x / W * 2 * np.pi
    el = (H_SKY - y) / PX_PER_DEG                    # 높이(도) · 지평선 아래는 음수

    # 4. 하늘 바탕(위 → 지평선)
    t = np.clip(y / H_SKY, 0, 1)
    top, mid, low = np.array([7, 6, 17.]), np.array([12, 9, 27.]), np.array([27, 19, 48.])
    sky = np.where(t[..., None] < .6, top + (mid - top) * np.clip(t / .6, 0, 1)[..., None] ** 1.2,
                   mid + (low - mid) * np.clip((t - .6) / .4, 0, 1)[..., None] ** 1.6)
    base = np.broadcast_to(sky, (H, W, 3)).astype(np.float32).copy()
    g = np.clip((y - H_SKY) / (H - H_SKY), 0, 1) ** .5
    ground = np.array([16, 12, 30.]) * (1 - g[..., None]) + np.array([8, 6, 14.]) * g[..., None]
    base = np.where((y > H_SKY)[..., None], np.broadcast_to(ground, (H, W, 3)), base)

    # 2. 낮은 물결 띠
    ec = 21 + 9 * np.sin(3 * theta + .6) + 4 * np.sin(5 * theta + 2.1) + 2 * np.sin(7 * theta + .3)   # (1, W)
    d = (el - ec)                                    # 띠 중심에서 위아래 거리(도)
    band = np.exp(-(d / 6.5) ** 2) + .35 * np.exp(-(d / 15) ** 2)
    # 3. 들어가는 쪽 세로 줄기(θ≈13°) — 띠에서 천정까지, 위로 옅게, 좌우로 조금 흔들림
    cx = 13 * PX_PER_DEG + 30 * np.sin(y / 120.0)
    col_w = (5.5 + 3 * np.clip(1 - el / 90, 0, 1)) * PX_PER_DEG
    plume = np.exp(-(wrap_dx(x, cx, W) / col_w) ** 2) * np.clip((el - 4) / 10, 0, 1) * (.55 + .45 * np.clip(1 - el / 95, 0, 1))
    m = np.clip(band + plume, 0, 1.25) * (el > -1)

    tex = periodic_noise(H, W, [12, 36, 110, 320], rng)
    dust = periodic_noise(H, W, [20, 70, 200], rng)
    grain = periodic_noise(H, W, [600, 1400], rng)
    band_col = np.array([96, 74, 150.]) * .62
    lane_col = np.array([-22, -18, -30.])
    lane = np.exp(-((d + 1.2) / 2.2) ** 2) * (dust > .45)        # 띠 가운데 약간 아래로 지나는 먼지 줄
    base += (m * (.18 + 1.25 * tex ** 2.2) * (.75 + .5 * grain))[..., None] * band_col * gain
    base += (m * np.clip(dust - .55, 0, 1) * 3.2 + .5 * lane * m)[..., None] * lane_col

    # 5. 별
    n = int(W * H_SKY / 650)
    px = rng.random(n) * W
    py = rng.random(n) ** 1.1 * H_SKY
    keep = rng.random(n) < (.35 + .65 * m[py.astype(int), px.astype(int)].clip(0, 1))
    px, py = px[keep], py[keep]
    size = rng.choice([.8, 1.2, 1.8], len(px), p=[.72, .22, .06]) * S
    bright = rng.uniform(60, 200, len(px)) * rng.choice([1.0, .55], len(px), p=[.35, .65])
    stars = np.zeros((H, W), np.float32)
    for dx in (-1, 0, 1, 2):
        for dy in (-1, 0, 1, 2):
            fx = np.floor(px) + dx; fy = np.floor(py) + dy
            d2 = (fx + .5 - px) ** 2 + (fy + .5 - py) ** 2
            w_ = np.exp(-d2 / (2 * (size / 2.2) ** 2))
            ok = (fy >= 0) & (fy < H_SKY)
            np.add.at(stars, (fy[ok].astype(int), (fx[ok].astype(int)) % W), (bright * w_)[ok])
    base += np.clip(stars, 0, 255)[..., None] * np.array([.95, .93, 1.])
    return np.clip(base, 0, 255).astype(np.uint8)


def sky_mean(img):
    return float(np.asarray(Image.fromarray(img).convert('L'), np.float32)[:H_SKY].mean())


def main(dst):
    # 7. 밝기 — 지평선 위 평균이 18.3(patch10 C01 창 평균)에 오도록 띠 밝기(gain)를 고른다(이분법 · 결정론)
    lo, hi = .5, 3.0
    for _ in range(14):
        mid = (lo + hi) / 2
        if sky_mean(render(mid)) < 18.3: lo = mid
        else: hi = mid
    img = render((lo + hi) / 2)
    Image.fromarray(img).save(dst, quality=86, optimize=True)
    print(dst, W, H, 'horizon row', H_SKY, 'gain', round((lo + hi) / 2, 3), 'sky mean L', round(sky_mean(img), 2))


if __name__ == '__main__':
    main(sys.argv[1])
