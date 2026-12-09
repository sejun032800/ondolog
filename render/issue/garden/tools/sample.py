import sys; sys.dont_write_bytecode = True
"""견본 호 PDF — 틀의 견본 글자 그대로(렌더 결과가 아니다) 본지 32쪽 + 별지 2쪽 + 변형 견본을 엮는다. README §9 · §11.

  python3 tools/sample.py <출력 폴더>                       # OFL판
  python3 tools/sample.py <출력 폴더> --fontset reatic      # REATIC판(허락 뒤 fonts/에 5개를 넣고 · 확인용)
쪽 짝: 홀수 쪽 R · 짝수 쪽 L(별지는 1 L · 2 R). pypdf 필요. 끝나면 PDF에 실린 글꼴 목록을 적는다(대체 서체 끼임 확인 — pdffonts와 같은 뜻)
"""
import argparse, asyncio, io, pathlib
from playwright.async_api import async_playwright
from pypdf import PdfReader, PdfWriter

G = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(G / 'tools'))
from cases import CASES  # noqa: E402
import check  # noqa: E402

ISSUE = ['cover-photo', 'contents-long', 'note-10', 'da-opener-spread1', 'da-opener-spread2', 'da-timeline', 'da-timeline-2', 'da-timeline-1',
         'da-places', 'da-article', 'da-article-recalled', 'sw-opener', 'sw-quotes', 'sw-quotes-6sub', 'tm-lead', 'tm-articles-3', 'setlog',
         'interview', 'guest', 'dna-figure', 'dna-axes', 'rough-guess', 'over-shoulder', 'sponsored', 'appendix-calendar', 'appendix-postcard',
         'next', 'photo-break-port', 'photo-break-land', 'colophon-two', 'colophon-errata', 'back']
SHEET = ['league-board', 'league-report']
VARIANTS = ['cover-type', 'cover-photo-nomonth', 'contents', 'note-grid', 'note-empty', 'da-opener-single', 'da-opener-single-type',
            'da-opener-spread1-type', 'da-opener-spread2-type', 'da-timeline-0', 'da-article-none', 'da-article-recall-badge', 'sw-opener-type',
            'sw-quotes-nosub', 'tm-lead-4', 'tm-articles-2', 'tm-articles-4-nophoto', 'setlog-one', 'interview-4', 'guest-long',
            'dna-figure-first-pending', 'dna-figure-100', 'dna-axes-max', 'rough-guess-similar', 'rough-guess-nomeasure', 'over-shoulder-10',
            'sponsored-type', 'appendix-calendar-6w', 'appendix-postcard-1', 'next-max', 'next-empty', 'colophon', 'colophon-errata-5',
            'colophon-errata-none', 'league-board-pending', 'league-board-5w', 'league-report-0', 'back-nophoto']


async def render(pg, name, side, fontset):
    await check.open_case(pg, name, CASES[name], side, fontset, '')
    return await pg.pdf(width='210mm', height='297mm', print_background=True, margin={'top': '0', 'right': '0', 'bottom': '0', 'left': '0'},
                        prefer_css_page_size=True)


async def main(out, fontset):
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 794, 'height': 1123})
        if fontset == 'reatic':
            css = (G / 'fonts-reatic.css').read_text(encoding='utf-8')
            await ctx.route('**/fonts-ofl.css', lambda r: r.fulfill(body=css, content_type='text/css'))
        pg = await ctx.new_page()
        books = {'issue': [(n, 'R' if i % 2 == 0 else 'L') for i, n in enumerate(ISSUE)] + [(n, 'L' if i == 0 else 'R') for i, n in enumerate(SHEET)],
                 'variants': [(n, CASES[n].get('sides', ['R'])[0]) for n in VARIANTS]}
        for book, seq in books.items():
            w = PdfWriter()
            for name, side in seq:
                if side not in CASES[name].get('sides', ['L', 'R']):
                    side = CASES[name]['sides'][0]
                for pgx in PdfReader(io.BytesIO(await render(pg, name, side, fontset))).pages:
                    w.add_page(pgx)
            path = out / f'garden_{book}_{fontset}.pdf'
            with open(path, 'wb') as f:
                w.write(f)
            fonts = set()
            for page in PdfReader(path).pages:
                res = page.get('/Resources') or {}
                for fo in (res.get('/Font') or {}).values():
                    fonts.add(str(fo.get_object().get('/BaseFont')))
            print(path.name, len(seq), 'pages · fonts:', sorted(f.split('+')[-1] for f in fonts))
        await b.close()


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--fontset', default='ofl', choices=['ofl', 'reatic'])
    a = ap.parse_args()
    asyncio.run(main(pathlib.Path(a.out), a.fontset))
