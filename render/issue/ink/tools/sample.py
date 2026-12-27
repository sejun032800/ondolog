import sys; sys.dont_write_bytecode = True
"""ink 견본 PDF — 틀에서 렌더한 **글자 PDF**(사진 PDF 아님). 12월호 40쪽 + 변형 견본 4권(적은 달 · 사진 0 · 코너 빠짐 · 최대치).

  python3 tools/sample.py <출력 폴더>            # 다섯 권 + 각 권 '견본' 딱지판(R187-4 — 밖에 보일 PDF)
쪽 짝: 홀수 쪽 R · 짝수 쪽 L. 쪽 번호(@page)는 권 안의 실제 쪽으로 다시 쓴다. 목차는 권의 코너 · 첫 쪽으로 다시 쓴다.
"""
import asyncio, io, pathlib, json
from playwright.async_api import async_playwright
from pypdf import PdfReader, PdfWriter
G = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(G / 'tools'))
from cases import CASES  # noqa: E402
import check  # noqa: E402

CORNER = {'note': ('발행 노트', '이 호는 무엇으로 만들어졌나'), 'da-opener': ('함께한 하루', '데이트 아카이브'), 'sweet-words': ('다정한 말들', '원문 그대로'),
          'sw-1': ('다정한 말들', '원문 그대로'), 'sw-9long': ('다정한 말들', '원문 그대로'), 'tm-opener': ('이달의 우리', '기사'), 'tm-opener-type': ('이달의 우리', '기사'),
          'setlog-opener': ('각자의 하루', '셋로그'), 'setlog-side-a': ('각자의 하루', '셋로그'), 'setlog-side-a-1': ('각자의 하루', '셋로그'), 'setlog-side-a-6': ('각자의 하루', '셋로그'),
          'interview': ('우리 사이', '인터뷰'), 'interview-1q': ('우리 사이', '인터뷰'), 'interview-long': ('우리 사이', '인터뷰'), 'guest-open': ('특별 게스트', '지인의 답'),
          'guest-q-max': ('특별 게스트', '지인의 답'), 'guest-q-b-type': ('특별 게스트', '지인의 답'), 'dna-opener': ('두 사람의 결', '연애 DNA'), 'dna-opener-type': ('두 사람의 결', '연애 DNA'),
          'rough-guess': ('어림짐작', '재미로 보는 지면'), 'league-cards': ('연애리그', '선수 카드 · 매치 리포트'), 'league-report-2': ('연애리그', '매치 리포트'),
          'over-opener': ('어깨너머', '비율과 분포만'), 'sponsored': ('협찬', '이달의 협찬'), 'appendix-calendar': ('부록', '달력 · 엽서'), 'calendar-6w': ('부록', '달력'),
          'calendar-type': ('부록', '달력'), 'next': ('다음 달', '사실만'), 'next-max': ('다음 달', '사실만'), 'next-empty': ('다음 달', '사실만'),
          'colophon-errata': ('정오', '정정 창구'), 'colophon-errata-5': ('정오', '정정 창구')}
BOOKS = {
 'dec2026': ['cover-photo', 'contents', 'note', 'da-opener', 'da-stops', 'da-night', 'da-close', 'sweet-words', 'tm-opener', 'tm-story', 'tm-story-dark',
             'tm-story-pair', 'break-love', 'setlog-opener', 'setlog-side-a', 'setlog-table', 'setlog-side-b', 'interview', 'interview-w2', 'guest-open', 'guest-q',
             'guest-q-b', 'break-days', 'dna-opener', 'dna-match', 'dna-traits', 'dna-hearts', 'rough-guess', 'rough-guess-measured', 'league-cards', 'league-report',
             'over-opener', 'over-stats', 'sponsored', 'sponsored-more', 'appendix-calendar', 'appendix-postcards', 'next', 'colophon-errata', 'back'],
 'few': ['cover-photo', 'contents', 'note-empty', 'da-opener', 'da-close', 'sw-1', 'tm-opener', 'tm-story-pair-1', 'setlog-side-a-1', 'interview-1q', 'dna-opener',
         'dna-match-pending', 'rough-guess', 'appendix-calendar', 'colophon-errata', 'back'],
 'nophoto': ['cover-type', 'contents-type', 'note', 'da-opener-type', 'da-stops-0', 'da-night-type', 'da-close-0', 'sweet-words', 'tm-opener-type', 'tm-story-type',
             'tm-story-dark-type', 'setlog-side-a-1', 'setlog-table-one', 'interview', 'guest-q-b-type', 'dna-opener-type', 'dna-match', 'rough-guess-measured-type',
             'calendar-type', 'back'],
 'missing': ['cover-photo', 'contents', 'note-max', 'da-opener', 'da-stops', 'da-night', 'da-close', 'tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair',
             'setlog-opener', 'setlog-side-a', 'setlog-table', 'setlog-side-b', 'interview', 'interview-w2', 'dna-opener', 'dna-match', 'dna-traits', 'dna-hearts',
             'rough-guess', 'rough-guess-measured', 'appendix-calendar', 'appendix-postcards', 'next', 'colophon-errata', 'back'],
 'max': ['cover-photo', 'contents-15', 'note-max', 'da-opener-long', 'da-stops-2long', 'da-stops-0', 'da-close-0', 'sw-9long', 'setlog-side-a-6', 'setlog-table-8',
         'interview-long', 'interview-r5', 'guest-q-max', 'dna-match', 'league-report-2', 'sponsored', 'calendar-6w', 'next-max', 'colophon-errata-5', 'back'],
 # v4.2.6 — 묶음 12에서 바뀐 경우만(경우 이름을 아래에 적음)
 'batch12': ['note', 'note-list3', 'note-list4', 'note-list10', 'da-opener-memo50', 'da-opener-memo150', 'da-stops-memo50', 'da-stops-memo150', 'da-stops-0-memo50',
             'da-stops-0-memo150', 'da-night-memo50', 'da-night-memo150', 'da-close-memo50', 'da-close-memo150', 'da-close-0-memo50', 'da-close-0-memo150',
             'colophon-errata', 'colophon-errata-long', 'colophon-errata-long2', 'dna-hearts', 'dna-hearts-ko5', 'dna-hearts-en10', 'dna-hearts-zero', 'dna-hearts-five',
             'dna-hearts-five-en', 'setlog-table-marks', 'da-close-ai3', 'da-close-ai0'],
 # v4.2.7 — 묶음 12b
 'batch12b': ['note-list3', 'note-list3-wrap', 'note-list3-wrap2', 'note-list10', 'dna-hearts-mid6', 'dna-hearts-mid7', 'dna-hearts-mid8', 'dna-hearts-mid8-100'],
}
LABEL = """(t) => { const d = document.createElement('div'); d.textContent = t;
  d.style.cssText = 'position:absolute;left:50%;bottom:4mm;transform:translateX(-50%);z-index:99;color:#C8102E;background:#FFFFFF;font:700 7pt Pretendard,sans-serif;padding:.6mm 2mm';
  document.querySelector('.pg').appendChild(d); }"""
STAMP = """() => { const d = document.createElement('div'); d.textContent = '견본 · SAMPLE';
  d.style.cssText = 'position:absolute;left:50%;top:12.5mm;transform:translateX(-50%);z-index:99;padding:1mm 2.4mm;border:.35mm solid #C8102E;color:#C8102E;background:#FFFFFF;font:700 7pt Pretendard,sans-serif;letter-spacing:.12em';
  document.querySelector('.pg').appendChild(d); }"""


def toc_for(seq):
    rows = []
    for i, c in enumerate(seq, 1):
        if c in CORNER and (not rows or rows[-1][0] != CORNER[c][0]):
            rows.append((CORNER[c][0], CORNER[c][1], f'{i:02d}'))
    return rows


async def page_pdf(pg, name, side, num, toc, stamp, label=''):
    cfg = dict(CASES[name])
    cfg['html'] = {**cfg.get('html', {}), '@page': f'{num:02d}'}
    if cfg.get('page', name) == 'contents' and toc:
        cfg['repeat'] = {**cfg.get('repeat', {}), '@toc': len(toc)}
        cfg['keep'] = [k for k in cfg.get('keep', []) if k != '@toc']
        cfg['textSeq'] = {**cfg.get('textSeq', {}), '.title': [r[0] for r in toc], '.desc': [r[1] for r in toc], '.page': [r[2] for r in toc]}
        cfg['html']['@toc.length'] = str(len(toc))
    await check.open_case(pg, name, cfg, side, 'ink', '')
    if stamp:
        await pg.evaluate(STAMP)
    if label:
        await pg.evaluate(LABEL, label)
    return await pg.pdf(width='210mm', height='297mm', print_background=True, margin={'top': '0', 'right': '0', 'bottom': '0', 'left': '0'}, prefer_css_page_size=True)


async def main(out, only=()):
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 794, 'height': 1123})
        pg = await ctx.new_page()
        for book, seq in BOOKS.items():
            if only and book not in only: continue
            assert len(seq) % 4 == 0 and len(seq) <= 40, (book, len(seq))
            toc = toc_for(seq) if book not in ('dec2026', 'batch12', 'batch12b') else None
            for stamp in (False, True):
                w = PdfWriter()
                for i, name in enumerate(seq, 1):
                    side = 'R' if i % 2 else 'L'
                    for pgx in PdfReader(io.BytesIO(await page_pdf(pg, name, side, i, toc, stamp, name if book.startswith('batch') else ''))).pages:
                        w.add_page(pgx)
                path = out / f'ink_{book}{"_SAMPLE" if stamp else ""}.pdf'
                with open(path, 'wb') as f:
                    w.write(f)
            print(path.name, len(seq), 'pages')
        await b.close()

if __name__ == '__main__':
    asyncio.run(main(pathlib.Path(sys.argv[1]), sys.argv[2:]))
