"""연애리그 별지 2면 짜기 (위임 m20-a2 ⑦ · 디자인 v2.0.0 `league-board.html` · `league-report.html` · README §13).

저장된 content(`league_monthly` - 계약 `docs/magazine-2-0/contracts/league_monthly.json`)를 틀의 모양으로 옮겨 담는 **보기(view)**만 만든다.
없는 값을 만들지 않는다 - 숫자는 엔진(`src/engine/leagueSeason.ts`) 값, 문장은 변동 해설(LLM) · 원문 인용 · 이 파일의 고정 문구뿐.

- **별지**: 본지 쪽 수 · 4의 배수 · 36쪽 상한 밖(기획서 3절 "본지 + 별지"). 뒤표지 뒤에 붙고 폴리오는 "별지 1" · "별지 2". 목차에 넣지 않는다.
- **`pages.max` = 2**(R158-9): 스코어보드 1면 + 해설 1면. 해설 면이 넘치면 **변동 항목을 뒤에서부터(가장 작은 변동부터) 뺀다** -
  F4 되받기(R152-2): 예측 높이(`heights.league_change_height` - `measure.json` `v2` `league-report`) → 그린 결과로 잰 높이(`measured.bump`, 열쇠 `lg:{n}`)
  → 다시 짠다. 뺀 항목은 발행 노트 "싣지 않은 것"에 적는다. 하나도 남기지 않아도 넘치면 실패(그 상자는 빠지는 상자라 0개면 넘치지 않는다).
  원문 인용은 자르지 않는다(R29-3).
- 연애 포지션은 싣지 않는다(`position_code` null - 17-3 "네이밍 미확정").
- **틀 고정 문구 대체**: v2.1.0(묶음 6 · R170-3)부터 ATT "애정 확인" · DEF "마음의 탄력" · OVR 안내는 틀이 스스로 가진다(대체표 3개 지움).
  남은 것은 `chatApplied` false(계수 null 시험 경로)일 때 안내 두 곳 → "채팅 반영 전"뿐. 자리가 틀에 없으면 렌더가 멈춘다(`render_issue.fill_page`).
- OVR(R161-5): 사전값 고정 · "OVR은 성격 검사 기준입니다"는 틀의 고정 문구(v2.1.0 - OVR 증감 칸 `ovrDeltaText` 삭제).
- ▲▼(R170-4): 스탯 값 옆 칸 = 저장된 `current.cards[].statDeltas`(지난 호 1면 대비 - `scripts/ops/leagueInput.ts`가 지난 호 저장 콘텐츠에서 셈).
  정수 n > 0 → "▲n" · n < 0 → "▼n" · 0 · 값 없음(첫 호 · 지난 호 리그 없음) → 빈 값(칸째 빠짐 · "▲0" 0).
- 리그 1면 임시 CSS(`DEV_TEMP_CSS_A2_LEAGUE` · R161-2)는 v2.1.0 한 흐름 틀로 지웠다.
"""

from __future__ import annotations

import sys
from typing import Any

sys.dont_write_bytecode = True

from facts import as_dict, as_list  # noqa: E402
import heights  # noqa: E402
import measured  # noqa: E402

LEAGUE_TYPE = 'league_monthly'
LEAGUE_LABELS = ('연애리그', '연애리그')   # `src/types/corners/cornerTitles.ts` `LEAGUE_PAGE_TITLES`(시험이 대조)
STAT_KEYS = ('pus', 'emp', 'att', 'def', 'tac', 'rea')
# 지면 표시 이름 - 엔진 `LEAGUE_STAT_LABELS`와 같다(시험이 대조). ATT = "애정 확인"(R158-10)
STAT_LABELS = {'pus': '연애 추진력', 'emp': '감정 공감력', 'att': '애정 확인', 'def': '마음의 탄력', 'tac': '밀당 지능', 'rea': '현실 타협력'}
# 별지 지면 출력에 0이어야 하는 낱말(R158-10 · R160-5 · R161-7) - 렌더가 채운 출력에 건다(`render_issue.build_pages`)
LEAGUE_BANNED_OUTPUT_WORDS = ('질투', '집착', '신경성', '멘탈 회복력')
# 빠진 코너 문장 - 성격 정보 없음은 두 사람의 결과 같은 문장(기획서 2절 4.) · 채팅 주 부족은 R161-8 확정
SKIP_LEAGUE_LITTLE_CHAT = '대화가 오간 주가 두 주보다 적어 싣지 않았습니다'
CHAT_NOT_APPLIED = '채팅 반영 전'

# 틀 고정 문구 대체 - (틀의 글, 바꿀 글). 채팅 반영 전 안내 두 줄 - `chatApplied` false일 때만(계수 null 시험 경로)
BOARD_NOTE_PENDING = (
    ('성격 검사로 시작해 이번 달 대화로 고친 값', f'성격 검사로 낸 값 · {CHAT_NOT_APPLIED}'),
    ('스탯은 성격 검사 5문항에서 시작하고 이번 달 대화로 고칩니다.', f'스탯은 성격 검사 5문항에서 냈습니다. 이번 달 대화는 아직 반영하지 않았습니다({CHAT_NOT_APPLIED}).'),
)


def league_content(b: Any) -> dict:
    row = b.corner_rows.get(LEAGUE_TYPE)
    if row is None or row.get('status') != 'ready' or not isinstance(row.get('content'), dict):
        return {}
    return row['content']


def _change_text(c: dict) -> str:
    d = c.get('delta')
    arrow = f'▲{d}' if isinstance(d, int) and d > 0 else (f'▼{-d}' if isinstance(d, int) else '')
    return f"{c.get('from')} → {c.get('to')} {arrow}".strip()


def delta_text(d: Any) -> str:
    """R170-4 - 1면 ▲▼ 칸: 정수 n > 0 → "▲n" · n < 0 → "▼n" · 0 · 정수 아님 · 값 없음 → 빈 값(칸째 빠짐)."""
    if isinstance(d, bool) or not isinstance(d, int) or d == 0:
        return ''
    return f'▲{d}' if d > 0 else f'▼{-d}'


def deltas_view(x: dict) -> dict:
    """카드 하나의 ▲▼ 글자 여섯 칸(첫 호 · 지난 호 리그 없음 = statDeltas null → 모두 빈 값)."""
    d = as_dict(x.get('statDeltas'))
    return {k: delta_text(d.get(k)) for k in STAT_KEYS}


def _mmdd(iso: Any) -> str:
    if not isinstance(iso, str) or len(iso) < 10:
        return ''
    import datetime as _dt
    t = _dt.datetime.fromisoformat(iso.replace('Z', '+00:00'))
    if t.tzinfo is None:
        return ''
    k = t.astimezone(_dt.timezone(_dt.timedelta(hours=9)))
    return f'{k.month:02d}.{k.day:02d}'


def change_view(c: dict, i: int) -> dict:
    stat = c.get('stat')
    evidence = [{'dateText': _mmdd(e.get('at')), 'excerpt': e.get('excerpt')}
                for e in as_list(c.get('evidence')) if isinstance(e, dict) and isinstance(e.get('excerpt'), str) and e.get('excerpt').strip()]
    return {'_fbKey': f'lg:{i}', 'name': c.get('name'), 'statLabel': f"{str(stat).upper()} {STAT_LABELS.get(stat, '')}".strip(),
            'changeText': _change_text(c), 'explanation': c.get('explanation'), 'evidence': evidence}


def fit_changes(views: list) -> tuple:
    """해설 면에 들어가는 만큼(앞에서부터 - 변동이 큰 순서). (실을 것, 뺀 것). 높이 = 예측과 잰 값 중 큰 쪽(`measured.bump`)."""
    room = heights.LEAGUE_REPORT_ROOM
    used = 0
    kept, dropped = [], []
    for v in views:
        h = measured.bump(v['_fbKey'], heights.league_change_height(v.get('explanation'), [e.get('excerpt') for e in v['evidence']]))
        if not dropped and used + h <= room + 0.5:
            kept.append(v)
            used += h
        else:
            dropped.append(v)
    return kept, dropped


class LeaguePages:
    def __init__(self, b: Any, PageSpec: Any) -> None:
        self.b = b
        self.PageSpec = PageSpec
        self.c = league_content(b)
        self.p = as_dict(self.c.get('payload'))
        self.dropped: list = []
        self.changes = 0        # 변동 해설 항목 수(content의 statChanges)

    def ready(self) -> bool:
        return bool(self.p)

    def pages(self) -> list:
        if not self.p:
            return []
        p, b = self.p, self.b
        header = as_dict(self.c.get('header'))
        applied = p.get('chatApplied') is True
        cur = as_dict(p.get('current'))
        # R161-5 - OVR 증감 칸 없음(틀 v2.1.0 고정 문구). R170-4 - 스탯 ▲▼ = 지난 호 1면 대비(저장된 statDeltas)
        cards = [{'name': x.get('name'), 'ovr': x.get('ovr'), 'stats': as_dict(x.get('stats')), 'statDeltas': deltas_view(x)}
                 for x in as_list(cur.get('cards'))[:2] if isinstance(x, dict)]
        weekly = [{'weekLabel': w.get('weekLabel'), 'cards': [{'ovr': as_dict(x).get('ovr')} for x in as_list(w.get('cards'))[:2]]}
                  for w in as_list(p.get('weeklyCards')) if isinstance(w, dict)]
        season = as_dict(p.get('season'))
        board = {'header': header, 'payload': {'season': {'label': season.get('label'), 'weekCount': season.get('weekCount')},
                                               'current': {'cards': cards}, 'weeklyCards': weekly,
                                               'normVersion': p.get('normVersion'), 'coeffVersion': p.get('coeffVersion'),
                                               # H3 ③ - garden 틀 변형 chat / chat-pending을 고르는 값(지금 판 틀은 이 칸을 읽지 않는다 - 대체표 `board_fix` 그대로)
                                               'chatApplied': applied}}
        board_fix = [] if applied else [list(x) for x in BOARD_NOTE_PENDING]

        mr = as_dict(p.get('matchReport'))
        # R161-6 - 7항목(틀은 반복 블록 - 항목 수만큼 줄)
        items = [{'term': x.get('term'), 'label': x.get('label') or '', 'valueText': x.get('valueText') or '', 'measured': x.get('measured') is True}
                 for x in as_list(mr.get('items')) if isinstance(x, dict)]
        breakdown = [{'statKey': str(r.get('statKey')).upper(), 'a': as_dict(r.get('a')).get('top'), 'b': as_dict(r.get('b')).get('top')}
                     for r in as_list(p.get('statBreakdown')) if isinstance(r, dict)]
        views = [change_view(c, i) for i, c in enumerate(as_list(p.get('statChanges'))) if isinstance(c, dict)]
        kept, self.dropped = fit_changes(views)
        self.changes = len(views)
        for v in kept:
            b.say('ondolog', 'league', 'league_monthly.statChanges.explanation', v.get('explanation'))
        report = {'header': header, 'payload': {'season': {'label': season.get('label')},
                                                'matchReport': {'weekLabel': mr.get('weekLabel'), 'items': items},
                                                'statBreakdown': breakdown, 'statChanges': kept}}
        return [self.PageSpec('league-board', board, {'page': '별지 1', 'templateText': board_fix}, {}, LEAGUE_TYPE),
                self.PageSpec('league-report', report, {'page': '별지 2'}, {}, LEAGUE_TYPE)]

    def not_used_line(self) -> list:
        """R165-1 - 코너마다 한 줄: "연애리그 — 변동 해설 6개 중 4개 실음"(F4 - 해설 면에 들어가지 않아 뒤에서부터 뺀 항목이 있을 때만).
        항목마다 한 줄씩 쓰던 줄은 지웠다."""
        if not self.dropped:
            return []
        return [f'{LEAGUE_LABELS[0]} — 변동 해설 {self.changes}개 중 {self.changes - len(self.dropped)}개 실음']


def note_row(appendix_payload: dict, league_ready: bool) -> list:
    """발행 노트 재료 줄 - 리그가 쓴 재료(주 수 · 절대량 0). 리그를 돌린 호(`noteMaterials.league`)만."""
    lg = as_dict(as_dict(appendix_payload.get('noteMaterials')).get('league'))
    if not lg:
        return []
    weeks, chat = int(lg.get('weekCount') or 0), int(lg.get('chatWeekCount') or 0)
    used = (f'관측 {chat}주' if lg.get('chatApplied') is True else f'관측 0주 · {CHAT_NOT_APPLIED}') if league_ready else '0주'
    return [{'label': '대화가 오간 주', 'collected': f'{weeks}주 중 {chat}주', 'used': used}]


def empty_line(b: Any, appendix_payload: dict, no_personality_text: str, other_text: str) -> list:
    row = b.corner_rows.get(LEAGUE_TYPE)
    if row is None or row.get('status') == 'ready':
        return []
    m = as_dict(appendix_payload.get('noteMaterials'))
    pers = as_dict(m.get('personality'))
    lg = as_dict(m.get('league'))
    if row.get('status') == 'skipped':
        if not (pers.get('a') is True and pers.get('b') is True):
            reason = no_personality_text
        elif lg and int(lg.get('chatWeekCount') or 0) < 2:
            reason = SKIP_LEAGUE_LITTLE_CHAT
        else:
            reason = other_text
    else:
        reason = other_text
    return [f'{LEAGUE_LABELS[0]} — {reason}']
