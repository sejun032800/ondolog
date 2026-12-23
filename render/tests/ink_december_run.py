"""12월 합성 권을 실제 렌더러 길로 찍고 캔버스(또는 틀 견본)와 견준다 - **시험 전용**(위임 m20-i1 가-4 2). 틀 · 캔버스가 새로 와도 이 한 줄이다.

    render/.venv/Scripts/python.exe -B render/tests/ink_december_run.py <저장소 밖 출력 폴더> [--canvas <캔버스를 푼 폴더>] [--photos <저장소 밖 사진 폴더>] [--compare-only]

견주기: 글자 조각마다 글꼴 · 크기 · 굵기 · 자간 · 행간 · 색 · 자리(문턱 0.5mm). 재는 JS와 캔버스 쪽 이름은 틀의 `tools/compare.py`에서 읽는다(틀 도구는 고치지 않는다).
`--canvas`가 없으면 틀을 12월 견본 값으로 푼 것과 견준다. 결과: `<출력>/dec2026/compare.json` · 화면 요약. Chromium은 하나만 쓴다.
"""

from __future__ import annotations

import argparse
import ast
import collections
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

import ink_december as dec  # noqa: E402
import local_volumes as lv  # noqa: E402
from ink_page import INK_DIR, tool_js  # noqa: E402

TH_MM = 0.5
KEYS = ('ff', 'fs', 'fw', 'ls', 'lh', 'c')
TOL = {'ls': 0.006, 'fs': 0.06, 'lh': 0.02}
TOOL = (INK_DIR / 'tools' / 'compare.py').read_text(encoding='utf-8')


def tool_value(name: str):
    return ast.literal_eval(re.search(rf'^{name}\s*=\s*(\[.*?\])\s*$', TOOL, re.M | re.S).group(1))


def extract_js() -> str:
    return re.search(r'^EX=r"""(.*?)"""', TOOL, re.M | re.S).group(1)


def fonts_css() -> str:
    css = (INK_DIR / 'fonts-ink.css').read_text(encoding='utf-8')
    return re.sub(r'url\((?!["\']?(?:file|data):)["\']?([^)"\']+)["\']?\)', lambda m: 'url(' + (INK_DIR / m.group(1)).as_uri() + ')', css)


def canvas_html(folder: Path, name: str) -> str:
    base = folder / 'project' if (folder / 'project').is_dir() else folder / 'pages'
    body = (base / f'{name}.dc.html').read_text(encoding='utf-8').split('<x-dc>')[1].split('</x-dc>')[0].replace('<helmet>', '').replace('</helmet>', '')
    body = re.sub(r'@font-face\s*\{[^}]*\}', '', re.sub(r'<link[^>]*>', '', body))
    return ('<!doctype html><html><head><meta charset=utf-8><style>html,body{margin:0;padding:0;overflow:hidden}' + fonts_css() + '</style></head><body>' + body + '</body></html>')


def template_page(page, name: str, side: str, cfg: dict) -> None:
    """틀을 견본 값으로 푼다 - `check.py open_case`와 같은 차례(같은 `resolve.js`)."""
    page.goto((INK_DIR / 'pages' / f"{cfg.get('page', name)}.html").as_uri(), wait_until='load')
    page.evaluate("s => document.documentElement.setAttribute('data-side', s)", side)
    page.evaluate("() => [...document.images].filter(i => !i.complete || !i.naturalWidth).forEach(i => { i.style.visibility = 'hidden'; })")
    page.add_script_tag(content=(INK_DIR / 'tools' / 'resolve.js').read_text(encoding='utf-8'))
    empty = [f'[data-slot="{k}"]' for k, v in (cfg.get('text') or {}).items() if v == '']
    page.evaluate('c => window.__resolve(c)', {**cfg, 'empty': [*cfg.get('empty', []), *empty]})
    page.evaluate("([seq, one, wid]) => { for (const [k, vs] of Object.entries(seq || {})) [...document.querySelectorAll(`[data-slot=\"${k}\"]`)].forEach((e, i) => { if (vs[i] != null) e.innerHTML = vs[i]; });"
                  " for (const [k, v] of Object.entries(one || {})) document.querySelectorAll(`[data-slot=\"${k}\"]`).forEach(e => { e.innerHTML = v; });"
                  " for (const [k, vs] of Object.entries(wid || {})) [...document.querySelectorAll(`[data-width=\"${k}\"]`)].forEach((e, i) => { if (vs[i] != null) e.style.width = vs[i] + '%'; }); }",
                  [cfg.get('textSeq'), cfg.get('html'), cfg.get('widthSeq')])
    page.evaluate('document.fonts.ready.then(() => 1)')
    page.evaluate(tool_js('FIT'))


def match(ref: list, mine: list) -> tuple:
    by = collections.defaultdict(list)
    for j, b in enumerate(mine):
        by[b['t']].append(j)
    used: set = set()
    pairs, left = [], []
    for a in ref:
        js = [j for j in by[a['t']] if j not in used]
        if not js:
            left.append(a)
            continue
        j = min(js, key=lambda k: abs(mine[k]['y'] - a['y']) + abs(mine[k]['x'] - a['x']))
        used.add(j)
        pairs.append((a, mine[j]))
    return pairs, left, [b for j, b in enumerate(mine) if j not in used]


def differs(k: str, x, y) -> bool:
    if x == y:
        return False
    return not (k in TOL and isinstance(x, (int, float)) and isinstance(y, (int, float)) and abs(x - y) <= TOL[k])


def compare(work: Path, canvas: Path | None) -> dict:
    from playwright.sync_api import sync_playwright
    sys.path.insert(0, str(INK_DIR / 'tools'))
    try:
        from cases import CASES
        import sample as smp
    finally:
        sys.path.pop(0)
    names, seq, js = tool_value('NAMES'), smp.BOOKS['dec2026'], extract_js()
    files = sorted((work / 'pages').glob('*.html'))
    res = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_context(viewport={'width': 794, 'height': 1123}).new_page()
            for n, f in enumerate(files, 1):
                if canvas is not None:
                    page.goto('about:blank')
                    tmp = work.parent / '_canvas.html'
                    tmp.write_text(canvas_html(canvas, names[n - 1]), encoding='utf-8')
                    page.goto(tmp.as_uri(), wait_until='load')
                    page.evaluate('document.fonts.ready.then(() => 1)')
                    tmp.unlink()
                else:
                    cfg = dict(CASES[seq[n - 1]])
                    cfg['html'] = {**cfg.get('html', {}), '@page': f'{n:02d}'}
                    template_page(page, seq[n - 1], 'R' if n % 2 else 'L', cfg)
                ref = page.evaluate(js)
                page.goto(f.as_uri(), wait_until='load')
                page.evaluate('document.fonts.ready.then(() => 1)')
                pairs, only_ref, only_mine = match(ref, page.evaluate(js))
                diffs = []
                for a, b in pairs:
                    d = {k: (a[k], b[k]) for k in KEYS if differs(k, a[k], b[k])}
                    mv = max(abs(a['x'] - b['x']), abs(a['y'] - b['y'])) > TH_MM
                    if d or mv:
                        diffs.append({'t': a['t'][:40], 'attr': d, 'pos': [a['x'], a['y'], b['x'], b['y']] if mv else None})
                res[f'{n:02d} {f.stem[3:]}'] = {'pairs': len(pairs), 'diffs': diffs, 'onlyRef': [x['t'][:70] for x in only_ref], 'onlyMine': [x['t'][:70] for x in only_mine]}
        finally:
            browser.close()
    return res


def main(argv: list) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--canvas')
    ap.add_argument('--photos')
    ap.add_argument('--compare-only', action='store_true')
    a = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding='utf-8')
    root = Path(a.out).resolve()
    if HERE.parent.parent in root.parents or root == HERE.parent.parent:
        ap.error('출력 폴더는 저장소 밖이어야 한다')
    work = root / 'work'
    if not a.compare_only:
        if a.photos:
            plain = lv.compose_issue
            lv.compose_issue = lambda *x: dec.like_canvas(plain(*x))
        row = lv.render_ink_volume('dec2026', dec.scenario(), root, print, fetch=dec.photo_bytes(Path(a.photos) if a.photos else None),
                                   issue=dec.ISSUE_ROW, couple=dec.COUPLE_ROW, names=dec.NAMES, work_dir=work)
        big = sorted(((q.stat().st_size, f'{q.parent.name}/{q.name}') for d in ('assets', 'photos') for q in (work / d).iterdir()), reverse=True)[:5]
        print(json.dumps({**{k: row[k] for k in ('pages', 'short', 'pdfMb', 'facts', 'settled')}, 'top5': [[round(s / 1e6, 2), n] for s, n in big]}, ensure_ascii=False))
    res = compare(work, Path(a.canvas).resolve() if a.canvas else None)
    (root / 'dec2026' / 'compare.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    for k, v in res.items():
        print(f"{k:26s} 쌍 {v['pairs']:3d} · 속성 {sum(1 for d in v['diffs'] if d['attr']):2d} · 자리 {sum(1 for d in v['diffs'] if d['pos']):2d} · 견본만 {len(v['onlyRef']):2d} · 렌더만 {len(v['onlyMine']):2d}")
    pairs = sum(v['pairs'] for v in res.values())
    print(f"합계 쌍 {pairs} · 다름 {sum(len(v['diffs']) for v in res.values())}")
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
