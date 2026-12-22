import sys; sys.dont_write_bytecode = True
"""견본 호 PDF — 틀의 견본 글자 그대로(렌더 결과가 아니다) 본지 34쪽 + 별지 2쪽 = 36쪽(질감 용량 시험 · 묶음 9 덧붙임 3) + 변형 견본을 엮는다. README §9 · §11.

  python3 tools/sample.py <출력 폴더>                       # OFL판
  python3 tools/sample.py <출력 폴더> --photos             # 사진 칸에 합성 그림(기본 = 사진 0 · R184-3 ②)
쪽 짝: 홀수 쪽 R · 짝수 쪽 L(별지는 1 L · 2 R). pypdf 필요. 끝나면 PDF에 실린 글꼴 목록을 적는다(대체 서체 끼임 확인 — pdffonts와 같은 뜻)
"""
import argparse, asyncio, io, pathlib
from playwright.async_api import async_playwright
from pypdf import PdfReader, PdfWriter

G = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(G / 'tools'))
from cases import CASES  # noqa: E402
import check  # noqa: E402

ISSUE = ['cover-photo', 'contents', 'note', 'da-opener-spread1', 'da-opener-spread2', 'da-timeline', 'da-timeline-2', 'da-timeline-1', 'da-places', 'da-article', 'da-article-photo', 'da-article-recalled', 'sw-opener', 'sw-quotes', 'sw-quotes-2', 'sw-quotes-long', 'tm-lead', 'tm-articles-3', 'setlog', 'interview', 'guest', 'dna-figure-first-pending', 'dna-axes', 'rough-guess', 'over-shoulder', 'sponsored', 'photo-break', 'photo-break-land', 'appendix-calendar', 'appendix-postcard', 'next', 'colophon-one-list', 'tm-articles-2', 'back']
SHEET = ['league-board', 'league-report']
VARIANTS = ['cover-photo-quote2', 'cover-photo-nomonth', 'cover-photo-long', 'contents-3', 'contents-8', 'contents-8-nophoto', 'contents-long', 'contents-long-18', 'note-rows', 'note-grid-std-max', 'note-10', 'note-10-rows', 'note-10-fold', 'note-10-fold-rows', 'note-empty', 'da-opener-spread1-type', 'da-opener-spread2-type', 'da-opener-single', 'da-opener-single-type', 'da-opener-many', 'da-opener-many2', 'da-opener-many-type', 'da-opener-many-single', 'da-timeline-p1', 'da-timeline-0', 'da-timeline-memo', 'da-timeline-lead3', 'da-timeline-lead0', 'da-places-24', 'da-places-1', 'da-article-recall-badge', 'da-article-1', 'da-article-none', 'da-article-none-recalled', 'da-article-scatter4', 'da-article-recalled-long', 'sw-opener-type', 'sw-opener-nowarm', 'tm-lead-2', 'tm-lead-1', 'tm-lead-3', 'tm-lead-4', 'tm-articles-4', 'tm-articles-4-nophoto', 'tm-articles-2-nophoto', 'dna-figure', 'dna-figure-first-chat', 'dna-figure-delta-pending', 'dna-figure-100', 'dna-axes-max', 'dna-axes-notips', 'rough-guess-similar', 'rough-guess-nomeasure', 'rough-guess-long', 'photo-break-port', 'appendix-calendar-6w', 'appendix-calendar-nostart', 'appendix-postcard-1', 'next-max', 'next-empty', 'back-nophoto', 'colophon', 'colophon-two', 'colophon-errata', 'colophon-errata-5', 'colophon-errata-none', 'league-board-5w', 'league-board-pending', 'league-report-3', 'league-report-2max', 'league-report-0', 'sw-quotes-one-max', 'sw-quotes-one-3turns', 'sw-quotes-nosub', 'sw-quotes-6sub', 'cover-type', 'cover-type-quote', 'cover-type-nomonth', 'setlog-one', 'setlog-long', 'interview-4', 'interview-long', 'interview-2rounds', 'guest-long', 'over-shoulder-10', 'over-shoulder-1', 'sponsored-type', 'sponsored-max', 'sponsored-type-max']


async def render(pg, name, side, fontset):
    await check.open_case(pg, name, CASES[name], side, fontset, '')
    return await pg.pdf(width='210mm', height='297mm', print_background=True, margin={'top': '0', 'right': '0', 'bottom': '0', 'left': '0'},
                        prefer_css_page_size=True)


async def main(out, fontset):
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 794, 'height': 1123})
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
    ap.add_argument('--photos', action='store_true')
    ap.add_argument('--fontset', default='michroma')
    a = ap.parse_args()
    check.PHOTOS = a.photos
    asyncio.run(main(pathlib.Path(a.out), a.fontset))
