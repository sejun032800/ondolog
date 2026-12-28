"""2.0-X 마지막 실측 렌더(위임 m20-x ③-3) - `scripts/ops/out/m20x/<plan|run>/<호>.json`(실측 실행기가 쓴 코너 행)을 로컬에서 짠다.

네트워크 · DB · 키 0. 사진은 합성 그림(`tests/fixtures.png`). 렌더 길은 로컬 시험 호(`local_volumes.render_volume`)와 같다 -
실제 렌더와 같은 되받기 · 지면 검사(`gate_failure`) · 사실 확인. 출력은 `scripts/ops/out/m20x/render/`(git 무시) - 원문이 들어 있으니 커밋 0.

사용(저장소 루트):
    render/.venv/Scripts/python.exe -B render/final_measure_render.py plan    # 샘플 응답 산출(LLM 0) - 경로 확인
    render/.venv/Scripts/python.exe -B render/final_measure_render.py run     # 실측 산출 → render/summary.json(분석 `finalMeasureCli.ts report`가 읽음)

12월 재현(I3) - ink 한 권. `finalMeasureCli.ts run --set dec`가 끝난 회차를 실제 렌더와 같은 길로 찍는다. 사진은 저장소 밖 폴더(여럿)에서 이름으로 읽는다.
    render/.venv/Scripts/python.exe -B render/final_measure_render.py render --set dec --round 1 --photos <폴더> [--photos <폴더>]
처음 찍으면 사진을 읽은 값이 든 임시 파일로 배치하고 그 파일을 지운다. 다시 찍으면 `placement.json`을 쓴다. 지면의 글자와 놓인 사진은 `render/facts.json`에 적는다
(수를 세는 일은 `report`가 재료 원본으로 한다 - 여기서는 지면을 짠 코드의 셈을 쓰지 않는다).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / 'tests'))

import fixtures as fx  # noqa: E402
import local_volumes as lv  # noqa: E402
import render_issue as r  # noqa: E402
from compose import ComposeError  # noqa: E402
from facts import as_dict  # noqa: E402

OUT_ROOT = HERE.parent / 'scripts' / 'ops' / 'out'
OUT = OUT_ROOT / 'm20x'


def note_lines(comp) -> int:
    note = next((p for p in comp.pages if p.stem == 'note'), None)
    n = as_dict(note.computed.get('note')) if note else {}
    return len(n.get('notUsed') or []) + len(n.get('emptyCorners') or [])


def main(mode: str) -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    src = OUT / mode
    out_root = OUT / ('render' if mode == 'run' else 'render-plan')
    out_root.mkdir(parents=True, exist_ok=True)
    summary = []
    for f in sorted(src.glob('*.json')):
        if f.name == 'summary.json':
            continue
        o = json.loads(f.read_text(encoding='utf-8'))
        corners = [{**c, 'last_error': None} for c in o['corners']]
        end = o['periodEndExclusive']
        import datetime as _dt
        period_end = (_dt.date.fromisoformat(end) - _dt.timedelta(days=1)).isoformat()
        issue_id = (o.get('report') or {}).get('issueId')
        couple_id = (o.get('report') or {}).get('coupleId')
        fx.ISSUE_ROW = {**fx.ISSUE_ROW, 'id': issue_id, 'couple_id': couple_id, 'period_start': o['periodStart'], 'period_end': period_end}
        fx.COUPLE_ROW = {**fx.COUPLE_ROW, 'id': couple_id, 'subscription_tier': 'paid'}
        lv.NAMES = list(o['names'])
        scenario = {'theme': o.get('theme') or 'basic', 'corners': corners, 'materials': o['materials']}
        row = {'name': o['key'], 'covers': o['covers']}
        try:
            res = lv.render_volume(o['key'], scenario, out_root, lambda *a: None)
            comp = res['composition']
            plan = comp.report.get('pagePlan') or {}
            row.update({'pages': res['pages'], 'originalClipped': res['originalClipped'], 'originalOverset': res['originalOverset'],
                        'facts': res['facts'], 'safe': res['safe'], 'designSame': res['designSame'], 'totals': res['totals'],
                        'reductions': plan.get('reductions', []), 'colophonSplit': plan.get('colophonSplit'), 'multipleOf4': plan.get('multipleOf4'),
                        'noteLines': note_lines(comp), 'recalledLine': bool(as_dict(next(p for p in comp.pages if p.stem == 'note').computed.get('note')).get('recalledPhotosLine')),
                        'stems': [p.stem for p in comp.pages], 'renderFeedback': comp.report.get('renderFeedback'), 'stopped': None})
        except (r.StopError, ComposeError, lv.GateStop) as e:   # 렌더가 멈추면 그대로 적는다(고치지 않는다)
            row.update({'stopped': str(e)[:300]})
        summary.append(row)
        print(json.dumps({k: v for k, v in row.items() if k not in ('stems', 'safe', 'totals')}, ensure_ascii=False))
    (out_root / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return 0



# ---------------------------------------------------------------------------
# 12월 재현 - ink 한 권(I3)
# ---------------------------------------------------------------------------

DEC_OUT = OUT_ROOT / 'm20dec'
TOO_SMALL, TOO_DARK = 'size', ('tone', 'black', 'uneven', 'contrast')
OWN_MONTH = ('(DEC.)', '(DECEMBER)', '(12월호)')   # 견본이 12월호라 이 호에는 진짜로 나오는 글자
FIRST_ISSUE = ('(1ST )',)   # 견본이 첫 호라 첫 호에는 진짜로 나오는 글자. 둘째 호부터는 남은 견본이다
WHY_KO = {'size': '크기가 모자람', 'tone': '밝기가 맞지 않음', 'black': '거의 검음', 'uneven': '글자 자리의 밝기가 고르지 않음', 'contrast': '글자 자리의 대비가 모자람'}


def _own(el) -> str:
    """이 칸의 글자 - 안에 다른 칸(AI 표시 따위)이 있으면 그 글자는 뺀다."""
    if el.name in ('svg', 'g'):   # 그래프의 눈금은 글자마다 다른 칸이다
        return re.sub(r'\s+', ' ', el.get_text(' ')).strip()
    inner = {id(t) for x in el.select('[data-slot], [data-sid], .ai-mark') for t in x.find_all(string=True)}
    return re.sub(r'\s+', ' ', ''.join(' ' if id(t) in inner else str(t) for t in el.find_all(string=True))).strip()


def page_facts(html: list) -> list:
    """그려진 HTML → 쪽마다 [자리, 견본 번호, 글자]와 놓인 사진의 기록 id. 짜는 코드의 셈은 보지 않는다."""
    from bs4 import BeautifulSoup
    out = []
    for name, text in html:
        body = BeautifulSoup(text, 'html.parser').body
        for x in body.select('script, style'):
            x.decompose()
        cells = []
        for el in body.select('[data-slot], [data-sid], [data-repeat] > *'):
            named = el.get('data-slot') is not None or el.get('data-sid') is not None
            if not named and el.select('[data-slot], [data-sid]'):
                continue
            words = _own(el)
            if words:
                cells.append([el.get('data-slot') or ('' if named else el.parent.get('data-repeat')), el.get('data-sid') or '', words, bool(el.get('data-const'))])
        seen = [(x.get('src') or x.get('href') or '') for x in body.select('img, image')]
        photos = [m.group(1) for s in seen for m in [re.search(r'/photos/(.+?)(?:-fit-|\.)', s)] if m]
        stem = name.split('-', 1)[1].rsplit('.', 1)[0]
        out.append({'n': int(name.split('-', 1)[0]), 'stem': stem, 'cells': cells, 'photos': [p for p in photos if not p.startswith('sponsor')],
                    'text': re.sub(r'\s+', ' ', body.get_text(' ')).strip()})
    return out


def sample_texts() -> dict:
    """틀의 견본 글 - 글자 수 표의 "샘플" 쪽. 값이 들어간 채로 센다."""
    from bs4 import BeautifulSoup

    def page(stem: str):
        return BeautifulSoup((r.ink_page.INK_PAGES_DIR / f'{stem}.html').read_text(encoding='utf-8'), 'html.parser').body

    def texts(stem: str, css: str) -> list:
        return [_own(x) for x in page(stem).select(css)]
    out = {'테마 제목': texts('tm-opener', '[data-slot="payload.theme.headline"]')[0], '이달의 우리 여는 글': texts('tm-opener', '[data-slot="payload.theme.lead"]')[0],
           '맺음': texts('tm-story-pair', '[data-slot="payload.closing"]')[0], '데이트 제목': texts('da-opener', '[data-slot="payload.articles[featured].title"]')[0],
           '데이트 여는 글': texts('da-opener', '[data-slot="@da.lead"]')[0], '캡션': texts('da-stops', '[data-slot=".aiCaption"]')[0],
           '셋째 물음': texts('da-close', '[data-repeat="payload.articles[i].closingQuestions"] [data-slot=".text"]')[-1]}
    for no, stem in ((1, 'tm-story'), (2, 'tm-story-dark')):
        out[f'기사 {no} 제목'] = texts(stem, '[data-slot="payload.articles[i].title"]')[0]
        for side, key in (('왼쪽', 'A'), ('오른쪽', 'B')):
            out[f'기사 {no} {side}'] = ' '.join(texts(stem, f'[data-repeat="@tm.bodyParas{key}"] [data-slot=".text"]'))
    for no, title, body in zip((3, 4), texts('tm-story-pair', '[data-slot=".title"]'), texts('tm-story-pair', '[data-slot=".body"]')):
        out[f'기사 {no} 제목'], out[f'기사 {no} 왼쪽'] = title, body
    table = page('setlog-table')
    out['짧은 이름'] = [f'{_own(t)} {_own(n)}' for side in 'ab' for t, n in zip(table.select(f'[data-slot=".{side}.time"]'), table.select(f'[data-slot=".{side}.shortLabel"]')) if _own(n)]
    return out


def pdf_fonts(data: bytes) -> list:
    """쪽마다 PDF에 실제로 들어간 글꼴 이름."""
    import io

    from pypdf import PdfReader

    def names(resources, seen: set) -> set:
        found = set()
        res = resources.get_object() if resources is not None else {}
        for x in (res.get('/Font') or {}).get_object().values() if res.get('/Font') is not None else ():
            font = x.get_object()
            about = font.get('/FontDescriptor')
            name = font.get('/BaseFont') or (about.get_object().get('/FontName') if about is not None else None) or font.get('/Subtype')   # 컬러 이모지는 Type3라 이름이 설명 칸에 있다
            found.add(str(name).lstrip('/').split('+')[-1])
        for x in (res.get('/XObject') or {}).get_object().values() if res.get('/XObject') is not None else ():
            form = x.get_object()
            if form.get('/Subtype') == '/Form' and id(form) not in seen:
                seen.add(id(form))
                found |= names(form.get('/Resources'), seen)
        return found
    return [sorted(names(page.get('/Resources'), set())) for page in PdfReader(io.BytesIO(data)).pages]


def left_out(book, files: dict) -> list:
    """크기나 밝기 때문에 자리에 놓지 못한 사진 - 파일 · 자리 · 까닭 · 잰 값(R219-11 - 작은 사진을 늘리지 않는다)."""
    import ink_placement as pl
    rows = {}
    for (path, sid, box, _side, _group), got in book.memo.items():
        if not isinstance(got, str) or got not in WHY_KO:
            continue
        seen = book.seen.get(path)
        if seen is None:
            continue
        w, h, view, _sharp = seen
        if got == TOO_SMALL:
            kept = 1 - pl.crop_of(w, h, box)
            wide = w * kept if w / h > box[0] / box[1] else w
            value = f'{w}×{h}px · 그 자리에서 {round(wide / (box[0] / 25.4))}dpi'
        else:
            gray = pl._gray(view)
            value = f'사진 전체 밝기 {float(gray.mean()):.2f} · 고르기 {float(gray.std()):.2f} (0 검정 ~ 1 흰색)'
        file = files.get(Path(path).stem, Path(path).name)
        rows[(file, sid, got)] = {'file': file, 'slot': sid, 'why': WHY_KO[got], 'value': value}
    return [rows[k] for k in sorted(rows)]


def photo_reader(folders: list, files: dict):
    def get(dest: str):
        name = files.get(Path(dest).stem)
        return next((f.joinpath(name).read_bytes() for f in folders if name and f.joinpath(name).is_file()), None)
    return get


def left_words(facts: list, ordinal: int) -> list:
    """지면 대조에서 이 호에 진짜로 나오는 글자를 뺀 것."""
    return [x for x in facts if not x.endswith(OWN_MONTH + (FIRST_ISSUE if ordinal == 1 else ()))]


def main_dec(round_no: int, folders: list, out: Path = None, home: Path = None) -> int:
    import ink_placement as pl
    sys.stdout.reconfigure(encoding='utf-8')
    base = (out or DEC_OUT) / f'round-{round_no}'
    try:
        o, state = (json.loads((base / n).read_text(encoding='utf-8')) for n in ('result.json', 'state.json'))
    except (OSError, ValueError):
        print(f'{round_no}회차의 산출을 읽을 수 없다 - run을 먼저 한다')
        return 2
    if state.get('status') != 'done':
        print(f"{round_no}회차는 끝까지 만들어지지 않았다 - {state.get('stop') or '도중에 꺼짐'}")
        return 2
    gone = [str(f) for f in folders if not f.is_dir()]
    if gone:
        print(f"사진 폴더가 없다: {' · '.join(gone)}")
        return 2
    again = (base / 'render' / 'placement.json').is_file()
    book = pl.open_book(o['issueId'], base / 'render' / 'placement.json' if again else None, home)
    print('사진 배치:', pl.WAYS[book.way])
    issue = {'id': o['issueId'], 'couple_id': o['coupleId'], 'period_start': o['periodStart'], 'period_end': o['periodEnd'], 'ordinal': o['ordinal']}
    couple = {'id': o['coupleId'], 'subscription_tier': 'paid', 'relationship_start_date': o['firstDay']}
    row = {'round': round_no, 'stopped': None, 'way': book.way}
    try:
        res = lv.render_ink_volume('render', {'corners': [{**c, 'last_error': None} for c in o['corners']], 'materials': o['materials']}, base, lambda *a: None,
                                   fetch=photo_reader(folders, o['files']), issue=issue, couple=couple, names=o['names'], book=book)
        done = base / 'render'
        fonts = pdf_fonts((done / 'issue.pdf').read_bytes())
        pages = page_facts([(f.name, f.read_text(encoding='utf-8')) for f in sorted((done / 'pages').glob('*.html'))])
        (done / 'facts.json').write_text(json.dumps([{**p, 'fonts': f} for p, f in zip(pages, fonts)], ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        (done / 'samples.json').write_text(json.dumps(sample_texts(), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        if not again:
            (done / 'left_out.json').write_text(json.dumps(left_out(book, o['files']), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
            pl.layout_file(o['issueId'], home).unlink(missing_ok=True)   # 배치가 끝났다 - 사진을 읽은 값은 남기지 않는다
        audit = json.loads((done / 'audit.json').read_text(encoding='utf-8'))
        row.update({k: res[k] for k in ('pages', 'reductions', 'pdfMb', 'absent')}, facts=left_words(res['facts'], o['ordinal']), placement=res['ink']['placement'], settled=res['settled'], totals=audit['totals'])
    except (r.StopError, ComposeError, lv.GateStop, pl.PlacementError) as e:   # 멈추면 그대로 적는다(고치지 않는다)
        row['stopped'] = str(e)[:400]
    (base / 'render').mkdir(exist_ok=True)
    (base / 'render' / 'summary.json').write_text(json.dumps(row, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps({k: row.get(k) for k in ('round', 'pages', 'pdfMb', 'facts', 'totals', 'stopped')}, ensure_ascii=False))
    return 1 if row['stopped'] or row.get('facts') else 0


if __name__ == '__main__':
    if sys.argv[1:2] == ['render']:
        ap = argparse.ArgumentParser(prog='final_measure_render.py render')
        ap.add_argument('--set', choices=['dec'], required=True)
        ap.add_argument('--round', type=int, required=True)
        ap.add_argument('--photos', type=Path, action='append', required=True)
        a = ap.parse_args(sys.argv[2:])
        sys.exit(main_dec(a.round, a.photos))
    # 2.0-X2(R171-11) 작은 재실측: 끝에 `--set x2` → scripts/ops/out/m20x2/
    if len(sys.argv) not in (2, 4) or sys.argv[1] not in ('plan', 'run') or (len(sys.argv) == 4 and sys.argv[2:] != ['--set', 'x2']):
        print('사용: final_measure_render.py plan | run [--set x2]')
        sys.exit(2)
    if len(sys.argv) == 4:
        OUT = OUT_ROOT / 'm20x2'
    sys.exit(main(sys.argv[1]))
