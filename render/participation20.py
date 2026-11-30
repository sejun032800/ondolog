"""매거진 2.0-B 지면 짜기 - 각자의 하루(`setlog.html`) · 우리 사이(`interview.html`) (위임 m20-b ⑤ · README v2.0.0 §3 · §13).

저장된 content(`offline_setlog` · `couple_interview` - 계약 `docs/magazine-2-0/contracts/`)를 틀의 모양으로 옮겨 담는 **보기(view)**만 만든다.
없는 값을 만들지 않는다 - 시각 · 날짜는 엔진(`src/engine/setlogDay.ts` · `interviewRounds.ts`) 값, 문장은 두 사람의 원문 · Q4(회차에 저장된 AI 질문) ·
틀의 고정 문구뿐. **원문은 자르지 않는다**(R29-3) - 들어가지 않으면 조각 · 문항째 다음 면으로, 면 상한을 넘으면 싣지 않고 발행 노트에 적는다.

각자의 하루(17-7)
- 한 사람 = 한 열(`columns[0]` 왼쪽 · `[1]` 오른쪽). 한쪽만이면 변형 `one`(빈 열을 그리지 않는다 · 빈 열 문구 0).
- 면 상한 2(줄이는 순서 ⑤ - 1면 변형은 한 열 3조각 `ONE_PAGE_MAX_PER_COLUMN`). 열마다 위에서부터 채우고, 상한 안에 들어가지 않으면
  **처음 · 마지막을 남기고 시간 간격이 고르게**(`even_pick` - 엔진 `evenPick`과 같은 규칙) 조각 수를 줄인다.
- 같은 시간대 한 줄은 첫 면에만, 그 두 조각이 실렸을 때만(엔진이 고른 한 쌍).
- F4 되받기(R152-2): 예측 높이(`heights.setlog_entry_height`) → 그린 결과로 잰 높이(`measured.bump`, 열쇠 `sl:{열}:{번호}`).

우리 사이(17-6 · R157-9)
- 한 칸 = 그 사람의 답 + 바로 아래 **상대가 짐작한 그 사람의 답**(저장은 "내가 짐작한 상대의 답"이라 짝을 바꿔 넣는다 - L04 공개 화면과 같은 짝).
- 정오 · 개수 · 순위 0(○× · "몇 개 맞힘" · "가장 크게 갈린 문항" 없음 - R158-9 `mostDivergent` 삭제).
- 면 상한 2. 순서 = 회차 시작일 오름차순(이월 회차가 앞) · 문항 q1 → q4. **넘치면 뒤 회차부터 회차째 뺀다**(문항을 쪼개지 않는다 - 메인 세션 안 · ⑨ PM).
  1면 변형(⑥)은 **앞 문항부터** 들어가는 만큼(R158-5 ⑥ - 회차 중간에서 끊길 수 있다).
- F4: 문항 열쇠 `iv:{회차}:{문항}`. 회차 이름 줄 · 회차 사이 간격은 틀 CSS 값(`ROUND_LABEL_PX` · `ROUND_GAP_PX`).

**실린 것 확인(`missing_required`)**: 채운 출력에 실려야 할 원문(조각 문장 · 답 · 짐작)과 Q4 근거 줄이 모두 보이는지 본다. 하나라도 없으면 렌더가 멈춘다
(`render_issue.build_pages`) - 틀이 칸을 묶지 못해 원문이 조용히 빠진 지면이 나가지 않게. 2.0-B에서 찾은 틀 결함 둘은 디자인 v2.0.1(묶음 5.1 · R163-2)이 고쳤다:
  ① `setlog.html` `two` · `one` 열 묶음에 `data-repeat="payload.columns"`(첫 `.cl`이 틀) - 열마다 그 사람의 조각.
  ② `interview.html` 틀 문항(첫 `.q`)에 Q4 근거 칸(`.basis[data-optional]`) - 값이 없으면 줄째 빠진다. F4 높이에 근거 줄(`measure.json` `v2.interview.basis`)을 문항마다(있을 때만) 더한다.
"""

from __future__ import annotations

import datetime as _dt
import sys
from typing import Any, Optional

sys.dont_write_bytecode = True

from facts import as_dict, as_list  # noqa: E402
import heights  # noqa: E402
import measured  # noqa: E402

SETLOG_TYPE = 'offline_setlog'
INTERVIEW_TYPE = 'couple_interview'
MAX_PAGES = 2                       # 계약 pages.max(R160-5 · R158-5 ⑤ ⑥)
ONE_PAGE_MAX_PER_COLUMN = 3         # R163-7 - 1면 변형 한 열 3조각
MAX_PER_COLUMN = 6                  # R163-7 - 한 열 최대 조각(엔진 `SETLOG_V0.maxEntriesPerColumn`과 같다 - 시험이 대조)
# 틀 `interview.html` CSS: `.rl` 회차 이름 줄(10.1px 한 줄 + margin-bottom 4) · `.rd + .rd{margin-top:30px}` - 높이 표(`measure.json`)에 없는 칸이라 틀 값으로
ROUND_LABEL_PX = 20
ROUND_GAP_PX = 30

# 빠진 코너 문장(R163-7 수락)
SKIP_SETLOG = '이번 달에는 기록이 없어 싣지 않았습니다'
SKIP_INTERVIEW = '두 사람이 함께 답한 회차가 없어 싣지 않았습니다'
# 지면 출력에 0이어야 하는 정오 · 개수 · 순위 낱말(17-6 · R158-9) - 원문(두 사람의 답 · 문장)은 검사 밖
JUDGEMENT_OUTPUT_WORDS = ('맞혔', '맞힌', '맞춘', '틀렸', '틀린', '정답', '오답', '가장 크게 갈린', '크게 갈린', '몇 개', '개 맞', '점수', '순위', '일치율')


def _epoch(iso: Any) -> float:
    if not isinstance(iso, str):
        return 0.0
    return _dt.datetime.fromisoformat(iso.replace('Z', '+00:00')).timestamp()


def even_pick(times: list, k: int) -> list:
    """시간 간격이 고르게 k개 - 처음 · 마지막은 늘 남긴다. 엔진 `src/engine/setlogDay.ts` `evenPick`과 같은 규칙(시험이 대조)."""
    n = len(times)
    if k >= n:
        return list(range(n))
    if k <= 0:
        return []
    if k == 1:
        return [0]
    t0, tn = times[0], times[-1]
    used = {0, n - 1}
    for i in range(1, k - 1):
        target = t0 + (tn - t0) * i / (k - 1)
        best = -1
        for j in range(n):
            if j in used:
                continue
            if best == -1 or abs(times[j] - target) < abs(times[best] - target):
                best = j
        used.add(best)
    return sorted(used)


def _pack(heights_: list, room: float) -> list:
    """위에서부터 면에 채운다 -> [[번호...], ...]. 한 조각이 한 면보다 크면 None."""
    pages: list = [[]]
    used = 0.0
    for i, h in enumerate(heights_):
        if h > room + 0.5:
            return None
        if pages[-1] and used + h > room + 0.5:
            pages.append([])
            used = 0.0
        pages[-1].append(i)
        used += h
    return pages


def _plain(text: Any) -> str:
    return ' '.join(str(text).split()) if isinstance(text, str) else ''


class SetlogPages:
    def __init__(self, b: Any, PageSpec: Any, content: dict) -> None:
        self.b, self.PageSpec, self.c = b, PageSpec, content
        self.p = as_dict(content.get('payload'))
        self.toc: Optional[tuple] = None
        self.dropped = 0
        self.shown = 0
        self.originals: list = []

    def pages(self, max_pages: int = MAX_PAGES) -> list:
        p = self.p
        cols = [as_dict(c) for c in as_list(p.get('columns')) if isinstance(c, dict)][:2]
        one = len(cols) == 1
        room = heights.SETLOG_ROOM
        per_col_cap = ONE_PAGE_MAX_PER_COLUMN if max_pages == 1 else None
        chosen: list = []    # 열마다 [(원래 번호, 조각)]
        chunks: list = []    # 열마다 [[원래 번호...] 면마다]
        for ci, col in enumerate(cols):
            entries = [as_dict(e) for e in as_list(col.get('entries')) if isinstance(e, dict)]
            times = [_epoch(as_dict(e.get('photo')).get('capturedAt')) for e in entries]
            hs = [measured.bump(f'sl:{ci}:{i}', heights.setlog_entry_height(e.get('text'), one)) for i, e in enumerate(entries)]
            start = len(entries) if per_col_cap is None else min(len(entries), per_col_cap)
            for k in range(start, 0, -1):
                idx = even_pick(times, k)
                packed = _pack([hs[i] for i in idx], room)
                if packed is not None and len(packed) <= max_pages:
                    chosen.append([(i, entries[i]) for i in idx])
                    chunks.append([[idx[j] for j in pg] for pg in packed])
                    break
            else:
                from compose import ComposeError  # noqa: E402
                raise ComposeError('각자의 하루 - 조각 하나가 한 면보다 크다(원문을 자르지 않는다)')
        total = sum(len(as_list(c.get('entries'))) for c in cols)
        self.shown = sum(len(x) for x in chosen)
        self.dropped = total - self.shown
        n_pages = max(len(x) for x in chunks) if chunks else 0
        kept = [{i for i, _ in x} for x in chosen]
        ov = p.get('overlap')
        line = p.get('overlapLine') if (isinstance(ov, dict) and len(cols) == 2 and ov.get('a') in kept[0] and ov.get('b') in kept[1]) else ''
        header = as_dict(self.c.get('header'))
        out = []
        for pg in range(n_pages):
            view_cols = []
            for ci, col in enumerate(cols):
                ids = chunks[ci][pg] if pg < len(chunks[ci]) else []
                entries = as_list(col.get('entries'))
                view = []
                for i in ids:
                    e = as_dict(entries[i])
                    photo = as_dict(e.get('photo'))
                    self.b.show(photo['path'])
                    self.b.say('people', 'setlog', 'offline_setlog.entries.text', e.get('text'))
                    self.originals.append(_plain(e.get('text')))
                    view.append({'_fbKey': f'sl:{ci}:{i}', 'time': e.get('time'), 'photo': {'path': photo.get('path'), 'width': photo.get('width'), 'height': photo.get('height')}, 'text': e.get('text')})
                view_cols.append({'name': col.get('name'), 'entries': view})
            corner = {'header': header, 'payload': {'dayText': p.get('dayText'), 'columns': view_cols}}
            required = [_plain(e['text']) for c in view_cols for e in c['entries']]
            computed = {'setlog': {'overlapLine': (line or '') if pg == 0 else ''}, '_originals': list(self.originals), '_required': required}
            out.append(self.PageSpec('setlog', corner, computed, {}, SETLOG_TYPE))
        self.toc = ('offline_setlog', f"사진 · {p.get('dayText')}")
        return out

    def not_used_line(self, recorded: int) -> list:
        """R164-4 - 코너마다 한 줄: "각자의 하루 — 기록 n건 중 m건 실음"(n = 그달 기록 수 · 엔진 집계 `noteMaterials.setlog.entries`,
        m = 지면에 실린 조각 수). 다 실었으면 줄 0. 한 사람 6개 상한 · 지면 되받기로 뺀 것을 항목마다 적던 줄은 지웠다."""
        return [f'각자의 하루 — 기록 {recorded}건 중 {self.shown}건 실음'] if self.shown < recorded else []


class InterviewPages:
    def __init__(self, b: Any, PageSpec: Any, content: dict) -> None:
        self.b, self.PageSpec, self.c = b, PageSpec, content
        self.p = as_dict(content.get('payload'))
        self.toc: Optional[tuple] = None
        self.dropped_rounds: list = []
        self.dropped_questions: list = []
        self.printed = 0
        self.available = 0      # 실을 수 있던 회차(엔진이 content에 넣은 공개 회차 - 문항이 있는 것)
        self.originals: list = []

    def _rounds(self) -> list:
        out = []
        for ri, r in enumerate(as_list(self.p.get('rounds'))):
            r = as_dict(r)
            qs = []
            for qi, q in enumerate(as_list(r.get('questions'))):
                q = as_dict(q)
                ans = [as_dict(a) for a in as_list(q.get('answers'))][:2]
                h = measured.bump(f'iv:{ri}:{qi}', heights.interview_question_height(q.get('text'), [(a.get('own'), a.get('predicted')) for a in ans], q.get('basis')))
                qs.append({'ri': ri, 'qi': qi, 'q': q, 'answers': ans, 'h': h})
            out.append({'ri': ri, 'label': r.get('label'), 'qs': qs})
        return out

    @staticmethod
    def _pack(rounds: list, room: float) -> Optional[list]:
        """회차 · 문항을 면에 채운다 -> [[(회차, [문항...])...] 면마다]. 회차가 면을 넘어가면 다음 면에 이름 줄을 다시 둔다."""
        pages: list = [[]]
        used = 0.0
        for r in rounds:
            for item in r['qs']:
                page = pages[-1]
                starts = not page or page[-1][0] is not r
                cost = item['h'] + ((ROUND_LABEL_PX + (ROUND_GAP_PX if page else 0)) if starts else 0)
                if page and used + cost > room + 0.5:
                    pages.append([])
                    page = pages[-1]
                    used = 0.0
                    starts = True
                    cost = item['h'] + ROUND_LABEL_PX
                if cost > room + 0.5:
                    return None
                if starts:
                    page.append((r, []))
                page[-1][1].append(item)
                used += cost
        return pages if pages[0] else []

    def pages(self, max_pages: int = MAX_PAGES) -> list:
        room = heights.INTERVIEW_ROOM
        rounds = [r for r in self._rounds() if r['qs']]
        self.available = len(rounds)
        self.dropped_rounds, self.dropped_questions = [], []
        if max_pages == 1:
            # ⑥ 1면 변형 - 앞 문항부터 들어가는 만큼(R158-5 ⑥)
            flat = [(r, item) for r in rounds for item in r['qs']]
            keep = len(flat)
            sub: list = []
            while keep > 0:
                sub: list = []
                for r, item in flat[:keep]:
                    if not sub or sub[-1]['ri'] != r['ri']:
                        sub.append({'ri': r['ri'], 'label': r['label'], 'qs': []})
                    sub[-1]['qs'].append(item)
                packed = self._pack(sub, room)
                if packed is not None and len(packed) <= 1:
                    break
                keep -= 1
            self.dropped_questions = [(r['label'], 1) for r, _ in flat[keep:]]
            rounds = sub if keep > 0 else []
            packed = self._pack(rounds, room) if rounds else []
        else:
            while True:
                packed = self._pack(rounds, room) if rounds else []
                if packed is None and len(rounds) <= 1:
                    from compose import ComposeError  # noqa: E402
                    raise ComposeError('우리 사이 - 문항 하나가 한 면보다 크다(원문을 자르지 않는다)')
                if packed is not None and len(packed) <= max_pages:
                    break
                self.dropped_rounds.insert(0, rounds[-1]['label'])   # 뒤 회차부터 회차째
                rounds = rounds[:-1]
        self.printed = len(rounds)
        header = as_dict(self.c.get('header'))
        out = []
        for pg in packed or []:
            views = []
            required: list = []
            for r, items in pg:
                qviews = []
                for it in items:
                    q, ans = it['q'], it['answers']
                    names = [a.get('name') for a in ans]
                    av = []
                    for i, a in enumerate(ans):
                        other = ans[1 - i] if len(ans) == 2 else {}
                        guess = other.get('predicted') or ''
                        # 지면 짝(L04와 같음): 그 사람의 답 + 상대가 짐작한 그 사람의 답. 짐작이 없으면 이름도 비워 줄째 빠지게(`data-optional`)
                        av.append({'name': a.get('name'), 'own': a.get('own'), 'partnerName': (names[1 - i] if len(names) == 2 else '') if guess else '',
                                   'predictedByPartner': guess})
                        required.append(_plain(a.get('own')))
                        if guess:
                            required.append(_plain(guess))
                        for t in (a.get('own'), a.get('predicted')):
                            self.b.say('people', 'interview', 'couple_interview.answers', t)
                            if isinstance(t, str):
                                self.originals.append(_plain(t))
                    if q.get('ref') == 'q4':   # Q4는 AI 질문 - 문장 출처 막대의 온도록 쪽 · 근거 한 줄은 반드시 실린다(MASTER 17-6)
                        self.b.say('ondolog', 'interview', 'couple_interview.q4.text', q.get('text'))
                        self.b.say('ondolog', 'interview', 'couple_interview.q4.basis', q.get('basis'))
                        if q.get('basis'):
                            required.append(_plain(q.get('basis')))
                    qviews.append({'_fbKey': f"iv:{it['ri']}:{it['qi']}", 'text': q.get('text'), 'basis': q.get('basis') or '', 'answers': av})
                views.append({'label': r['label'], 'questions': qviews})
            out.append(self.PageSpec('interview', {'header': header, 'payload': {'rounds': views}}, {'_originals': list(self.originals), '_required': required}, {}, INTERVIEW_TYPE))
        self.toc = ('couple_interview', f'문답 · {self.printed}회차')
        return out

    def not_used_line(self) -> list:
        """R164-4 - 코너마다 한 줄: "우리 사이 — n회차 중 m회차 실음"(R163-6 - n = 실을 수 있던 회차 · m = 문항이 하나라도 실린 회차).
        다 실었으면 줄 0(1면 변형에서 문항만 줄었으면 "쪽 수에 맞추어 줄인 것" 줄이 말한다). 회차 · 문항마다 적던 줄은 지웠다."""
        return [f'우리 사이 — {self.available}회차 중 {self.printed}회차 실음'] if self.printed < self.available else []


def note_rows(materials: dict, setlog: Optional[SetlogPages], interview: Optional[InterviewPages]) -> list:
    """발행 노트 재료 줄 - 2.0-B 재료가 있는 호(`noteMaterials.setlog` · `.interview`)만. 숫자만(원문 0).
    인터뷰: 빠진 회차가 있으면 "n회차 중 m회차 실음"(n = 실을 수 있던 회차 · m = 지면에 들어간 회차 - R163-6), 없으면 "m회차 실음"."""
    rows = []
    sl = as_dict(materials.get('setlog'))
    if sl:
        rows.append({'label': '각자의 하루', 'collected': f"{int(sl.get('entries') or 0)}개 · {int(sl.get('days') or 0)}일",
                     'used': f'조각 {setlog.shown if setlog else 0}개'})
    iv = as_dict(materials.get('interview'))
    if iv:
        rows.append({'label': '우리 사이 회차', 'collected': f"{int(iv.get('monthRounds') or 0)}회 중 {int(iv.get('openedInMonth') or 0)}회 열림",
                     'used': interview_used(interview)})
    return rows


def interview_used(interview: Optional[InterviewPages]) -> str:
    """재료 줄의 "실음" 칸(R163-6). 빠진 회차(넘쳐서 통째로 뺀 회차)가 있으면 몇 회차 중 몇 회차인지 적는다."""
    printed = interview.printed if interview else 0
    available = getattr(interview, 'available', None) if interview else 0
    if available is None:
        available = printed + len(interview.dropped_rounds)
    return f'{available}회차 중 {printed}회차 실음' if available > printed else f'{printed}회차 실음'


def empty_lines(b: Any) -> list:
    """빠진 코너 한 줄(R157-8 k) - 행이 있고 skipped일 때만(2.0-B 전 호는 행이 없다)."""
    from compose import SKIP_REASON_OTHER  # noqa: E402
    out = []
    for t, label, reason in ((SETLOG_TYPE, '각자의 하루', SKIP_SETLOG), (INTERVIEW_TYPE, '우리 사이', SKIP_INTERVIEW)):
        row = b.corner_rows.get(t)
        if row is None or row.get('status') == 'ready':
            continue
        text = reason if row.get('status') == 'skipped' and row.get('skip_reason') == 'insufficient_input' else SKIP_REASON_OTHER
        out.append(f'{label} — {text}')
    return out


def missing_required(stem: str, html_text: str, required: list) -> list:
    """채운 출력(보이는 글자)에 없는 원문 · Q4 근거 - 개수만 셀 수 있게 목록으로(원문은 호출부가 로그에 쓰지 않는다)."""
    if stem not in ('setlog', 'interview'):
        return []
    return [x for x in required if x and x not in html_text]


def output_violations(stem: str, html_text: str, originals: list) -> list:
    """새 지면 채운 출력(원문을 뺀 글자)의 정오 · 개수 · 순위 낱말 · 약속 문장 · 애착 유형 이름(A1 · A2 검사를 새 지면에도)."""
    if stem not in ('setlog', 'interview'):
        return []
    from compose20 import ATTACHMENT_TYPE_NAMES  # noqa: E402
    from promise_check import promise_violations  # noqa: E402
    text = html_text
    for o in sorted({o for o in originals if o}, key=len, reverse=True):
        text = text.replace(o, ' ')
    found = [w for w in (*JUDGEMENT_OUTPUT_WORDS, *ATTACHMENT_TYPE_NAMES) if w in text]
    return found + list(promise_violations(text))
