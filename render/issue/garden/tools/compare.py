import sys; sys.dont_write_bytecode = True
"""시안 ↔ garden 같은 쪽 나란히 · 겹침 보드(묶음 9 · R184-6 ①②).

  python3 tools/compare.py <시안 PDF> <출력 폴더> [쪽 번호 ...]
쪽마다 세 칸: 시안 | garden(사진 칸은 빈 칸) | 겹침(garden 위에 시안 50%). 96dpi(794 x 1123).
시안 쪽 → 경우 이름은 MOCK 표. 견본 글은 시안 9월호 글(이름만 세준 · 서영 · 늘봄 — R184-6).
"""
import asyncio, pathlib, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont
from playwright.async_api import async_playwright

G = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(G / 'tools'))
from cases import CASES  # noqa: E402
import check  # noqa: E402

# 시안 쪽 → (경우, 면). 홀수 쪽 R · 짝수 쪽 L · 별지 1 L · 2 R
MOCK = {1: 'cover-photo', 2: 'contents', 3: 'note', 4: 'da-opener-spread1', 5: 'da-opener-spread2', 6: 'da-timeline', 7: 'da-timeline-2',
        8: 'da-places', 9: 'da-article', 10: 'da-article-recalled', 11: 'sw-opener', 12: 'sw-quotes', 13: 'sw-quotes-2', 14: 'tm-lead',
        15: 'tm-articles-3', 16: 'dna-figure-first-pending', 17: 'dna-axes', 18: 'rough-guess', 19: 'photo-break', 20: 'appendix-calendar',
        21: 'appendix-postcard', 22: 'next', 23: 'colophon', 24: 'league-board', 25: 'league-report', 26: 'back'}
SIDE = {n: ('R' if n % 2 else 'L') for n in MOCK}
SIDE.update({24: 'L', 25: 'R'})
FONT = str(G / 'fonts' / 'Pretendard-SemiBold.otf')


async def shots(nums, out):
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 794, 'height': 1123})
        for n in nums:
            name = MOCK[n]
            await check.open_case(pg, name, CASES[name], SIDE[n], 'ofl', '')
            f = out / f'g-{n:02d}.png'
            await pg.screenshot(path=str(f))
            res[n] = f
        await b.close()
    return res


def board(n, mock, ours, out):
    a = Image.open(mock).convert('RGB').resize((794, 1123))
    g = Image.open(ours).convert('RGB')
    ov = Image.blend(g, a, .5)
    W = Image.new('RGB', (794 * 3 + 40, 1123 + 46), '#2b2e27')
    for i, im in enumerate([a, g, ov]):
        W.paste(im, (10 + i * 804, 36))
    d = ImageDraw.Draw(W)
    f = ImageFont.truetype(FONT, 20)
    for i, t in enumerate([f'시안 {n:02d}', f'garden v3.1.0 · {MOCK[n]} · {SIDE[n]}', '겹침 (시안 50%)']):
        d.text((10 + i * 804, 8), t, font=f, fill='#ECE0DA')
    p = out / f'cmp-{n:02d}.jpg'
    W.save(p, quality=85)
    return p


def main():
    pdf, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    nums = [int(x) for x in sys.argv[3:]] or list(MOCK)
    out.mkdir(parents=True, exist_ok=True)
    tmp = pathlib.Path(tempfile.mkdtemp())
    for n in nums:
        subprocess.run(['pdftoppm', '-r', '96', '-f', str(n), '-l', str(n), '-png', '-singlefile', str(pdf), str(tmp / f'm-{n:02d}')], check=True)
    ours = asyncio.run(shots(nums, tmp))
    for n in nums:
        print(board(n, tmp / f'm-{n:02d}.png', ours[n], out))


if __name__ == '__main__':
    main()
