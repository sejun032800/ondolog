"""2.0-X 마지막 실측 렌더(위임 m20-x ③-3) - `scripts/ops/out/m20x/<plan|run>/<호>.json`(실측 실행기가 쓴 코너 행)을 로컬에서 짠다.

네트워크 · DB · 키 0. 사진은 합성 그림(`tests/fixtures.png`). 렌더 길은 로컬 시험 호(`local_volumes.render_volume`)와 같다 -
실제 렌더와 같은 되받기 · 지면 검사(`gate_failure`) · 사실 확인. 출력은 `scripts/ops/out/m20x/render/`(git 무시) - 원문이 들어 있으니 커밋 0.

사용(저장소 루트):
    render/.venv/Scripts/python.exe -B render/final_measure_render.py plan    # 샘플 응답 산출(LLM 0) - 경로 확인
    render/.venv/Scripts/python.exe -B render/final_measure_render.py run     # 실측 산출 → render/summary.json(분석 `finalMeasureCli.ts report`가 읽음)
"""

from __future__ import annotations

import json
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


if __name__ == '__main__':
    # 2.0-X2(R171-11) 작은 재실측: 끝에 `--set x2` → scripts/ops/out/m20x2/
    if len(sys.argv) not in (2, 4) or sys.argv[1] not in ('plan', 'run') or (len(sys.argv) == 4 and sys.argv[2:] != ['--set', 'x2']):
        print('사용: final_measure_render.py plan | run [--set x2]')
        sys.exit(2)
    if len(sys.argv) == 4:
        OUT = OUT_ROOT / 'm20x2'
    sys.exit(main(sys.argv[1]))
