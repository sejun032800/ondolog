"""2.0-C 바깥 코너(특별 게스트 · 어깨너머 · 협찬) - 발행 노트 빠짐 줄 판정(ROADMAP r166 R166-2 · 위임 `m20-c-dispatch-outside.md` ⓪-c).

빠짐 줄 규칙(2.0-B 마무리 R164-4 · R165 위에):
  - **그달에 원래 열리지 않는 코너는 줄 0** - 협찬(없는 달) · 특별 게스트(기념일 없는 달) · 어깨너머(기준선 100쌍 전).
    파이프라인은 이런 달에 코너 행을 만들지 않는다(`src/engine/outsideSchedule20c.ts` `outsideCornerOpen`) → 행 없음 = 줄 0.
  - **열린 달인데 재료가 없어 빠지면 "코너 — 이유" 한 줄** - 기념일 달인데 두 사람이 함께 고른 글 0 · 기준선 뒤인데 칸이 모두 20쌍 미만.
    파이프라인은 skipped · insufficient_input 행을 남긴다.
  - 협찬은 열린 달 = 협찬이 있는 달이라 재료 없음이 없다. 행이 어떻게 와도 줄 0(R160-5 · 광고 부재는 독자에게 알릴 일이 아님).
문장은 재료를 가리키고 사람을 가리키지 않는다(MASTER 3-7-A).
"""

from __future__ import annotations

from typing import Any, Optional

GUEST_TYPE = 'special_guest'
OVER_SHOULDER_TYPE = 'over_shoulder'
SPONSORED_TYPE = 'sponsored'

LABELS20C = {
    GUEST_TYPE: ('특별 게스트', '특별 게스트'),
    OVER_SHOULDER_TYPE: ('어깨너머', '어깨너머'),
    SPONSORED_TYPE: ('협찬', '협찬'),
}

# 열린 달인데 재료가 없을 때의 이유(합니다체 · 2.0-B "두 사람이 함께 답한 회차가 없어 싣지 않았습니다"와 같은 결)
SKIP_GUEST = '실을 글이 없어 싣지 않았습니다'
SKIP_OVER_SHOULDER = '20쌍 이상이 모인 칸이 없어 싣지 않았습니다'

# 기획서 3절 지면 순서 - 우리 사이 → 특별 게스트 → 두 사람의 결 → 어림짐작 → 어깨너머 → 협찬
NOTE_ORDER = (GUEST_TYPE, OVER_SHOULDER_TYPE, SPONSORED_TYPE)
_REASONS = {GUEST_TYPE: SKIP_GUEST, OVER_SHOULDER_TYPE: SKIP_OVER_SHOULDER}


def note_line(corner_type: str, row: Optional[dict]) -> Optional[str]:
    """한 코너의 빠짐 줄 - 줄이 없으면 None.

    행 없음 = 그달에 열리지 않음(줄 0) · ready = 실림(줄 0) · 협찬 = 늘 줄 0 ·
    skipped + insufficient_input = 열린 달 재료 없음("코너 — 이유") · 그 밖(failed 등) = "코너 — 이번 호에 싣지 못했습니다"."""
    if corner_type == SPONSORED_TYPE or row is None or row.get('status') in ('ready', 'published'):
        return None
    from compose import SKIP_REASON_OTHER  # noqa: E402
    reason = _REASONS.get(corner_type)
    if reason is None:
        return None
    text = reason if row.get('status') == 'skipped' and row.get('skip_reason') == 'insufficient_input' else SKIP_REASON_OTHER
    return f'{LABELS20C[corner_type][0]} — {text}'


def empty_lines(b: Any, types: tuple = NOTE_ORDER) -> list:
    out = []
    for t in types:
        line = note_line(t, b.corner_rows.get(t))
        if line:
            out.append(line)
    return out


# ---------------------------------------------------------------------------
# 지면 짜기(위임 m20-c ② ③ ⑤) - 저장된 content를 틀 모양으로 옮기는 보기(view)만. 없는 값을 만들지 않는다.
# ---------------------------------------------------------------------------

import sys  # noqa: E402

sys.dont_write_bytecode = True

from facts import as_dict, as_list  # noqa: E402
import heights  # noqa: E402
import measured  # noqa: E402

GUEST_MAX_PAGES = 2            # 계약 special_guest pages.max
# R174-2 - 어림이 한 단을 넘는 글은 처음에 한 단 높이로 놓고(한 단에 혼자) Chromium 실측에 맡긴다. 실제로 한 단을 넘으면(되받기가 잰 값)
# 그 글 자신을 통째로 뺀다 - 어림만 넘고 실제로는 들어가는 글은 빼지 않는다(거짓 실패 0). 자르기 0.
GUEST_ROOM_FLOOR = int(heights.GUEST_ROOM)
GUEST_COLUMNS = 2              # 틀 `.gb .gw{column-count:2}`
SPONSOR_LABEL = '협찬'          # 표기 - 빠질 수 없다(기획서 2절 12 · DB CHECK)
# 지면 출력(원문을 뺀 글자)에 0이어야 하는 낱말 - 어깨너머는 견주기 · 순위 · 판정 0(17-2 · R158-9)
OVER_SHOULDER_BANNED = ('우리 커플', '두 분은', '평균보다', '상위', '하위', '순위', '1위', '보다 많', '보다 적')


def _plain(text: Any) -> str:
    return ' '.join(str(text).split()) if isinstance(text, str) else ''


def _pack_columns(hs: list, room: float, cols: int = GUEST_COLUMNS) -> Optional[list]:
    """차례대로 단을 채운다(한 단 = room) - [[면의 항목 번호...] 면마다]. 한 글이 한 단보다 크면 None(원문을 자르지 않는다)."""
    pages: list = []
    cur: list = []
    col, used = 0, 0.0
    for i, h in enumerate(hs):
        if h > room:
            return None
        if used + h > room:
            col, used = col + 1, 0.0
            if col >= cols:
                pages.append(cur)
                cur, col = [], 0
        cur.append(i)
        used += h
    if cur:
        pages.append(cur)
    return pages


class GuestPages:
    """특별 게스트 1 ~ 2면(`guest.html`). 두 사람 모두 고른 글만(파이프라인 `guestPagePayload`가 고름). 글째 다음 면으로(F4 `gs:{n}`).
    2면을 넘으면 뒤 글(늦게 답한 글)부터 글째 빼고 발행 노트 "특별 게스트 — 두 사람이 고른 글 n개 중 m개 실음".
    R174-2 - 실측으로 한 단보다 큰 글은 자리와 상관없이 그 글 자신을 글째 뺀다(`GUEST_ROOM_FLOOR` 주석). 하나도 실리지 않으면 면 0 ·
    노트 "특별 게스트 — 두 사람이 고른 글 n개 모두 싣지 않음"."""

    def __init__(self, b: Any, PageSpec: Any, content: dict) -> None:
        self.b, self.PageSpec, self.c = b, PageSpec, content
        self.p = as_dict(content.get('payload'))
        self.toc: Optional[tuple] = None
        self.total = 0
        self.shown = 0
        self.marks_only = 0      # 새 꼴 - 글 없이 칸만 고른 사람(이 틀에는 자리가 없다)

    @staticmethod
    def _has_text(r: dict) -> bool:
        return any(as_dict(a).get('text') for a in as_list(r.get('answers')))

    def pages(self, max_pages: int = GUEST_MAX_PAGES) -> list:
        p = self.p
        questions = [{'text': as_dict(q).get('text')} for q in as_list(p.get('questions'))][:3]
        resp = [as_dict(r) for r in as_list(p.get('responses')) if isinstance(r, dict)]
        if any(as_dict(q).get('statement') for q in as_list(p.get('questions'))):
            # 2.0-NF ④ - 새 꼴(진술)의 초대: 진술 문장이 질문 자리(`text`)에 있고, 이 틀에는 칸 · 관계 · 응원 자리가 없어 글이 있는 답만 싣는다
            self.marks_only = sum(1 for r in resp if not self._has_text(r))
            resp = [r for r in resp if self._has_text(r)]
        self.total = len(resp)
        texts = [[as_dict(a).get('text') or '' for a in as_list(r.get('answers'))][:len(questions)] for r in resp]
        # 어림이 한 단을 넘으면 한 단 높이로 놓는다(실측 전 · 빼지 않음) - 되받기가 잰 값이 한 단을 넘으면 `bump`가 그 값을 돌려준다
        hs = [measured.bump(f'gs:{i}', min(heights.guest_card_height(t), GUEST_ROOM_FLOOR)) for i, t in enumerate(texts)]
        fit = [i for i, h in enumerate(hs) if h <= heights.GUEST_ROOM]   # 실측으로 한 단보다 큰 글 = 그 글 자신을 뺀다
        k = len(fit)
        packed = None
        while k > 0:
            packed = _pack_columns([hs[i] for i in fit[:k]], heights.GUEST_ROOM)
            if packed is None:   # fit 안의 글은 모두 한 단 이하 - 일어나지 않는다
                from compose import ComposeError  # noqa: E402
                raise ComposeError('특별 게스트 - 글 하나가 한 단보다 크다(원문을 자르지 않는다)')
            if len(packed) <= max_pages:
                break
            k -= 1   # 2면을 넘으면 늦게 답한 글부터
        self.shown = k
        if k == 0:
            return []
        packed = [[fit[j] for j in ids] for ids in packed]   # 실을 차례 번호 → 원래 글 번호(열쇠 gs:{n} 그대로)
        header = as_dict(self.c.get('header'))
        out = []
        for ids in packed:
            view = []
            for i in ids:
                answers = [{'text': t} for t in texts[i]] + [{'text': ''}] * (len(questions) - len(texts[i]))
                view.append({'_fbKey': f'gs:{i}', 'nickname': resp[i].get('nickname'), 'answers': answers})
            required = [_plain(t) for i in ids for t in texts[i] if t] + [_plain(resp[i].get('nickname')) for i in ids]
            corner = {'header': header, 'payload': {'milestone': as_dict(p.get('milestone')), 'questions': questions,
                                                     'responses': view, 'responderCount': k}}
            out.append(self.PageSpec('guest', corner, {'_required': required}, {}, GUEST_TYPE))
        self.toc = (GUEST_TYPE, f"{as_dict(p.get('milestone')).get('label') or ''} · {k}명의 글")
        return out

    def not_used_line(self) -> list:
        if self.total == 0 and self.marks_only:
            return [f'특별 게스트 — 글 없이 칸만 고른 답 {self.marks_only}명분을 싣지 않음']
        if self.total == 0 or self.shown == self.total:
            return []
        if self.shown == 0:   # R174-2 - 하나도 실리지 않음(면 0)
            return [f'특별 게스트 — 두 사람이 고른 글 {self.total}개 모두 싣지 않음']
        return [f'특별 게스트 — 두 사람이 고른 글 {self.total}개 중 {self.shown}개 실음']


def guest_left(materials: Any) -> tuple:
    """(글, 칸만 고른 답) - 두 사람이 골랐지만 저장된 코너에 담기지 않은 게스트 답의 수(엔진 `guestAnswersLeft` · `noteMaterials.guest`). 없던 호는 (0, 0)."""
    g = as_dict(as_dict(materials).get('guest'))
    return int(g.get('textsLeft') or 0), int(g.get('marksLeft') or 0)


def guest_left_line(lines: list, materials: Any) -> list:
    """지금 판의 발행 노트 줄에 담기지 않은 답의 수를 더한다 - 코너마다 한 줄이라 이미 줄이 있으면 그 줄 뒤에 붙인다. 수만(이름 · 글 0)."""
    texts, marks = guest_left(materials)
    if not texts + marks:
        return lines
    if lines:
        return [f'{lines[0]} · 이 지면에 담기지 않은 답 {texts + marks}개']
    return [f'특별 게스트 — 두 사람이 고른 답 가운데 이 지면에 담기지 않은 {texts + marks}개']


def over_shoulder_pages(b: Any, PageSpec: Any, content: dict) -> list:
    """어깨너머 1면(`over-shoulder.html`). 칸 · 쌍 수 · 값은 엔진(`overShoulder20c.ts`)이 저장한 그대로 - 렌더러는 고르지도 계산하지도 않는다."""
    p = as_dict(content.get('payload'))
    cells = [{'label': as_dict(c).get('label'), 'valueText': as_dict(c).get('valueText'), 'nText': as_dict(c).get('nText')}
             for c in as_list(p.get('cells'))]
    if not cells:
        return []
    computed = {'os': {'activeCouplesText': p.get('activeCouplesText') or '', 'redactedText': p.get('redactedText') or ''}}
    corner = {'header': as_dict(content.get('header')), 'payload': {'cells': cells}}
    return [PageSpec('over-shoulder', corner, computed, {}, OVER_SHOULDER_TYPE)]


def sponsored_pages(b: Any, PageSpec: Any, content: dict) -> list:
    """협찬 1면(`sponsored.html`). 표기 "협찬"은 상수(저장 값과 다르면 멈춤) · 견본 표시(`@sample.stamp`)는 빈 값 → 요소째 빠짐.
    커플 데이터를 읽지 않는다(이 함수는 content 밖을 보지 않는다 - 정적 시험)."""
    p = as_dict(content.get('payload'))
    if p.get('label') != SPONSOR_LABEL:
        from compose import ComposeError  # noqa: E402
        raise ComposeError('협찬 지면 - 표기 "협찬"이 없다')
    image = as_dict(p.get('image'))
    if image.get('path'):
        b.show(image['path'])
    payload = {'label': SPONSOR_LABEL, 'brand': p.get('brand'), 'headline': p.get('headline'), 'body': p.get('body') or '',
               'image': {'path': image.get('path')} if image.get('path') else None}
    corner = {'header': as_dict(content.get('header')), 'payload': payload}
    return [PageSpec('sponsored', corner, {'sample': {'stamp': ''}}, {}, SPONSORED_TYPE)]


def output_violations(stem: str, html_text: str, originals: list) -> list:
    """2.0-C 지면 채운 출력 검사 - 어깨너머 견주기 · 순위 낱말 · 협찬 표기 빠짐 · 견본 표시 남음."""
    if stem == 'over-shoulder':
        return [w for w in OVER_SHOULDER_BANNED if w in html_text]
    if stem == 'sponsored':
        out = [] if SPONSOR_LABEL in html_text else ['협찬 표기 없음']
        return out + (['견본 표시'] if '견본' in html_text else [])
    return []


def missing_required(stem: str, html_text: str, required: list) -> list:
    """게스트 지면 - 실려야 할 원문(답 · 닉네임)이 출력에 없으면 목록(렌더 멈춤 - 개수만 로그)."""
    if stem != 'guest':
        return []
    return [x for x in required if x and x not in html_text]
