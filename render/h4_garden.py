"""H4 준비 명령 둘 + 지우기 (위임 m20-h3 ⑦). **만들고 시험만 한다 - 돌리는 것은 H4(Proteur).** LLM 0 · 네트워크 0 · 원격 0.

  (가) rerender  저장된 X · X2 합성 결과(`scripts/ops/out/m20x*/<plan|run>/*.json` - 실측 실행기가 쓴 코너 행)를 garden 틀로 다시 렌더.
                  LLM 0(저장된 코너 그대로) · 출력은 저장소 밖 폴더만.
  (나) photos    합성 호 하나의 사진 칸을 Proteur가 고른 로컬 사진 폴더의 사진으로 바꿔 garden PDF 한 권. 렌더 PC 전용 · 네트워크 0.
                  결과 · 보정본(작업 폴더 `work/photos/`)은 저장소 밖 한 폴더에만. 사진 파일 이름 · 경로를 화면 · 파일 어디에도 쓰지 않는다(숫자만).
                  원본 사진은 읽기만 한다(바꾸지 않음). 저장소 · 원격 · 로그에 사진 · PDF 0.
  delete         (가) · (나)가 만든 출력 폴더를 지운다(표시 파일이 있는 저장소 밖 폴더만).

사용(저장소 루트 · 렌더 PC):
  render/.venv/Scripts/python.exe -B render/h4_garden.py rerender --src scripts/ops/out/m20x2 --mode run --out <저장소 밖 폴더>
  render/.venv/Scripts/python.exe -B render/h4_garden.py photos --src scripts/ops/out/m20x2/run/B-2025-09.json --photos <로컬 사진 폴더> --out <저장소 밖 폴더>
  render/.venv/Scripts/python.exe -B render/h4_garden.py photos --volume vol7-m20a1 --photos <로컬 사진 폴더> --out <저장소 밖 폴더>
  render/.venv/Scripts/python.exe -B render/h4_garden.py delete --out <위 폴더>
"""

from __future__ import annotations

import argparse
import datetime as _dt
import json
import re
import shutil
import sys
import time
from pathlib import Path
from typing import Any, Callable

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / 'tests'))

import fixtures as fx  # noqa: E402
import local_volumes as lv  # noqa: E402
import render_issue as r  # noqa: E402
from compose import ComposeError  # noqa: E402

THEME = 'garden'
MARK = '.h4-garden-out'   # 이 명령이 만든 출력 폴더 표시 - delete는 이 파일이 있는 폴더만 지운다
PHOTO_EXTS = ('.jpg', '.jpeg', '.png')
NET_RE = re.compile(r'''(?:src|href)\s*=\s*["']?(?:https?:)?//''', re.I)


class H4Stop(Exception):
    pass


def outside_repo(out: Path) -> Path:
    out = Path(out).resolve()
    try:
        out.relative_to(REPO)
    except ValueError:
        return out
    raise H4Stop('--out은 저장소 밖 폴더여야 한다')


def start_out(out: Path) -> Path:
    out = outside_repo(out)
    if out.exists() and any(out.iterdir()) and not (out / MARK).exists():
        raise H4Stop('--out 폴더가 비어 있지 않다(이 명령이 만든 폴더가 아니다)')
    out.mkdir(parents=True, exist_ok=True)
    (out / MARK).write_text('h4 garden output - delete with: h4_garden.py delete --out <this folder>\n', encoding='utf-8')
    return out


def scenario_from_x(path: Path) -> tuple:
    """X · X2 실측 실행기가 쓴 호 한 권(json) -> (이름, 시나리오). `final_measure_render`와 같은 읽기(호 · 커플 행만 바꿈)."""
    o = json.loads(Path(path).read_text(encoding='utf-8'))
    end = _dt.date.fromisoformat(o['periodEndExclusive']) - _dt.timedelta(days=1)
    rep = o.get('report') or {}
    fx.ISSUE_ROW = {**fx.ISSUE_ROW, 'id': rep.get('issueId'), 'couple_id': rep.get('coupleId'), 'period_start': o['periodStart'], 'period_end': end.isoformat()}
    fx.COUPLE_ROW = {**fx.COUPLE_ROW, 'id': rep.get('coupleId'), 'subscription_tier': 'paid'}
    lv.NAMES = list(o['names'])
    return o['key'], {'theme': THEME, 'corners': [{**c, 'last_error': None} for c in o['corners']], 'materials': o['materials']}


def numbers(res: dict, seconds: float) -> dict:
    """화면 · 요약 파일에 쓰는 것 - 숫자 · 지면 이름 · 종류만(원문 · 사진 이름 · 경로 0)."""
    g = res.get('garden') or {}
    return {'pages': res['pages'], 'counts': g.get('counts'), 'blocked': g.get('blocked'), 'facts': len(res['facts']),
            'opener': g.get('opener'), 'photos': (res.get('photos') or {}).get('summary'), 'seconds': round(seconds, 1)}


# ---------------------------------------------------------------------------
# (가) 저장된 X · X2 결과를 garden으로
# ---------------------------------------------------------------------------

def rerender(src: Path, mode: str, out: Path, say: Callable[[str], None] = print) -> list:
    src_dir = Path(src).resolve() / mode
    files = sorted(p for p in src_dir.glob('*.json') if p.name != 'summary.json')
    if not files:
        raise H4Stop(f'저장된 결과가 없다({mode}/*.json)')
    out = start_out(out)
    rows = []
    for f in files:
        name, sc = scenario_from_x(f)
        t0 = time.perf_counter()
        try:
            res = lv.render_volume(name, sc, out, lambda *a: None, THEME)
            row = {'name': name, **numbers(res, time.perf_counter() - t0)}
        except (r.StopError, ComposeError, lv.GateStop) as e:
            row = {'name': name, 'stopped': r.local_stop_line(str(e))}
        rows.append(row)
        say(json.dumps(row, ensure_ascii=False))
    (out / 'summary.json').write_text(json.dumps(rows, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return rows


# ---------------------------------------------------------------------------
# (나) 로컬 사진으로 한 권
# ---------------------------------------------------------------------------

def local_photos(folder: Path) -> list:
    """폴더 바로 아래의 JPEG · PNG(이름 차례 - 결정론). 이름은 돌려주지 않고 경로만 안에서 쓴다."""
    folder = Path(folder).resolve()
    if not folder.is_dir():
        raise H4Stop('--photos 폴더가 없다')
    found = sorted((p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in PHOTO_EXTS), key=lambda p: p.name)
    if not found:
        raise H4Stop('--photos 폴더에 JPEG · PNG가 없다')
    return found


def photo_fetch(photos: list) -> Callable[[str], bytes]:
    """목적지 경로(합성 호의 사진 칸) -> 로컬 사진 바이트. 처음 본 차례대로 한 장씩(모자라면 처음부터 다시). 원본은 읽기만 한다."""
    order: dict = {}

    def fetch(dest: str) -> bytes:
        if dest not in order:
            order[dest] = len(order) % len(photos)
        return photos[order[dest]].read_bytes()
    fetch.order = order   # type: ignore[attr-defined]  - 시험용(몇 칸을 바꿨나)
    return fetch


def photos_render(out: Path, photos_dir: Path, src: Any = None, volume: Any = None, say: Callable[[str], None] = print) -> dict:
    if (src is None) == (volume is None):
        raise H4Stop('--src(X 결과 json) 또는 --volume(로컬 시험 호 이름) 하나만')
    photos = local_photos(photos_dir)
    if src is not None:
        name, sc = scenario_from_x(Path(src))
    else:
        build = dict(lv.VOLUMES).get(volume)
        if build is None:
            raise H4Stop('없는 로컬 시험 호다')
        name, sc = volume, build()
    out = start_out(out)
    fetch = photo_fetch(photos)
    t0 = time.perf_counter()
    try:
        res = lv.render_volume(name, sc, out, lambda *a: None, THEME, fetch=fetch, work_dir=out / 'work')
    except (r.StopError, ComposeError, lv.GateStop) as e:
        raise H4Stop(f'렌더를 멈췄다: {r.local_stop_line(str(e))}') from None
    net = [f.name for f in (out / 'work' / 'pages').glob('*.html') if NET_RE.search(f.read_text(encoding='utf-8'))]
    if net:
        raise H4Stop(f'지면에 네트워크 주소가 있다({len(net)}쪽)')
    row = {'name': name, 'localPhotos': len(photos), 'slotsReplaced': len(fetch.order), **numbers(res, time.perf_counter() - t0)}
    (out / 'summary.json').write_text(json.dumps(row, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    say(json.dumps(row, ensure_ascii=False))
    return row


def delete(out: Path, say: Callable[[str], None] = print) -> None:
    out = outside_repo(out)
    if not out.exists():
        say('지울 폴더가 없다')
        return
    if not (out / MARK).exists():
        raise H4Stop('이 명령이 만든 출력 폴더가 아니다(표시 파일 없음) - 지우지 않는다')
    shutil.rmtree(out)
    say('지웠다')


def main(argv: list) -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description='H4 준비 - garden 다시 렌더 · 로컬 사진 한 권 · 지우기 (LLM 0 · 네트워크 0)')
    sub = ap.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('rerender')
    a.add_argument('--src', required=True, help='scripts/ops/out/m20x 또는 m20x2')
    a.add_argument('--mode', choices=['run', 'plan'], default='run')
    a.add_argument('--out', required=True)
    b = sub.add_parser('photos')
    b.add_argument('--src', help='X 결과 한 권(json)')
    b.add_argument('--volume', help='로컬 시험 호 이름(local_volumes.VOLUMES)')
    b.add_argument('--photos', required=True)
    b.add_argument('--out', required=True)
    d = sub.add_parser('delete')
    d.add_argument('--out', required=True)
    args = ap.parse_args(argv)
    try:
        if args.cmd == 'rerender':
            rerender(Path(args.src), args.mode, Path(args.out))
        elif args.cmd == 'photos':
            photos_render(Path(args.out), Path(args.photos), args.src, args.volume)
        else:
            delete(Path(args.out))
    except H4Stop as e:
        print(f'멈춤: {e}', file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
