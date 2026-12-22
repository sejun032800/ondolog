"""높이 어림 - `render/issue/measure.json`(디자인 v1.2.3 README §12 실측 표)만 읽는다 (위임: 84-d, D10 · D2 · D5).

**값을 코드에 옮겨 적지 않는다.** 표가 원본이고, 틀의 활자 · 폭이 바뀌면 디자인이 `tools/measure.py`로 다시 재 `measure.json`을 바꾼다.
규칙(README §12 "두 가지로 나눠 잰다")
  - 줄 수: 활자 칸마다의 표에서 **글자 수 이상인 첫 칸**(보간하지 않는다). 줄바꿈으로 나뉜 조각은 따로 세어 더한다.
  - 상자: 고정 + 줄 높이 x 줄 수. 표가 직선이 아니라고 적은 상자(`straight: false`)는 잰 값을 그대로 쓰고, 넘으면 가장 큰 증가분을 더한다.
  - 표 끝(가장 긴 칸)을 넘는 조각: 표의 마지막 칸 비율(글자 수당 줄 수)로 늘린다 - 크게 잡는 쪽이다(작게 어림하면 넘친 지면이 나간다).

네트워크를 모른다. 파일 하나를 읽는다.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

MEASURE_PATH = Path(__file__).resolve().parent / 'issue' / 'measure.json'
# H3(R182-5) - garden 틀은 제 높이표를 가진다(키 이름 · 식이 같다 - 틀 README §10). 테마가 garden인 호만 이 표를 읽는다(`activate`)
GARDEN_THEME = 'garden'
GARDEN_MEASURE_PATH = Path(__file__).resolve().parent / 'issue' / 'garden' / 'measure.json'
MEASURE: dict = json.loads(MEASURE_PATH.read_text(encoding='utf-8'))
ACTIVE_PATH: Path = MEASURE_PATH


def measure_path_for(theme: Any) -> Path:
    """테마의 높이표 - garden만 `issue/garden/measure.json`, 그 밖(지금 판 6테마)은 `issue/measure.json`."""
    return GARDEN_MEASURE_PATH if theme == GARDEN_THEME else MEASURE_PATH

# 88-(ROADMAP R149-5 · README v1.2.4 §12) 칸 종류별로 줄 수 표의 어느 열을 쓸지 - 이 설정 한 곳에서만 정한다(디자인 도구 · `measure.json` 모양은 그대로).
#   'lines'        = 디자인 `measure.py`가 여유 1줄(`SAFETY_LINES`)을 더해 적은 열(여유 있음)
#   'sampledLines' = 같은 측정의 여유 전 값(여유 없음)
# 판정 규칙: 칸 종류마다 렌더 환경에서 견본(시드 3 · 칸마다 210 - 시험 데이터 문장 · 낱말 길이를 섞은 합성 문장 · 줄바꿈 섞은 문장)으로
#   여유 없음 열의 예측 < 실제 − 0.5px 이 **0건이면 뺀다('sampledLines')**, 1건이라도 있으면 **남긴다('lines')**.
# 판정 표: HANDOFF `88-` 절 "③ 높이 여유 1줄 판정"(2026-11-23 · 9칸 모두 여유 없음 과소 4~49건 -> 모두 남김).
# 표를 다시 재도(`tools/measure.py`) 이 설정이 그대로 적용된다. 다시 판정하면 이 표와 HANDOFF 판정 표를 함께 고친다.
LINE_COLUMN: dict[str, str] = {
    'timeline.memoLines': 'lines',
    'timeline.captionLines': 'lines',
    'timeline.placeLines': 'lines',
    'quotes.turnLines.odd': 'lines',
    'quotes.turnLines.even': 'lines',
    'quotes.contextLines': 'lines',
    'article.stopMemoLines': 'lines',
    'article.photoCaption.1.memoLines': 'lines',
    'article.photoCaption.2.memoLines': 'lines',
    'article.photoCaption.3.memoLines': 'lines',
    # H3b - garden v3.1.0 표(키 모양이 다르다 - 틀 README §10). 렌더 환경 여유 판정 전이라 여유 있는 열('lines' - 크게 잡는 쪽)
    'timeline.lead.memoLines': 'lines',
    'quotes.one.turnLines.odd': 'lines',
    'quotes.one.turnLines.even': 'lines',
    'quotes.compact.turnLines.odd': 'lines',
    'quotes.compact.turnLines.even': 'lines',
}


def line_table(path: str, measure: dict | None = None) -> dict:
    """줄 수 표 하나를 `LINE_COLUMN`이 고른 열로 - {'chars', 'lines'}. 설정에 없는 표 · 열이 없으면 KeyError(조용히 다른 열을 쓰지 않는다)."""
    node: Any = MEASURE if measure is None else measure
    for key in path.split('.'):
        node = node[key]
    return {'chars': node['chars'], 'lines': node[LINE_COLUMN[path]]}


def segment_lines(table: dict, n: int) -> int:
    """조각 하나(줄바꿈 없는 글자 n자)의 줄 수 - 표의 `n 이상인 첫 칸`. 빈 조각도 한 줄을 쓴다."""
    chars, lines = table['chars'], table['lines']
    for c, l in zip(chars, lines):
        if c >= n:
            return max(1, l)
    return max(lines[-1], math.ceil(n * lines[-1] / chars[-1]))


def table_lines(table: dict, text: Any) -> int:
    """글자의 줄 수 - 줄바꿈으로 나눈 조각마다 `segment_lines`를 더한다. 글자가 없으면 1줄(칸이 비어도 줄 높이는 남는다)."""
    if not isinstance(text, str) or text == '':
        return 1
    return sum(segment_lines(table, len(seg)) for seg in text.replace('\r\n', '\n').split('\n'))


def box(spec: dict, lines: int) -> float:
    """상자 높이 - `straight`면 base + perLine x 줄 수, 아니면 잰 값(1~4줄) + 넘는 줄마다 잰 값의 가장 큰 증가분."""
    if spec.get('straight', True) or not spec.get('measured1to4'):
        return spec['base'] + spec['perLine'] * lines
    m = spec['measured1to4']
    if lines <= 0:
        return spec['base']
    if lines <= len(m):
        return m[lines - 1]
    step = max(b - a for a, b in zip(m, m[1:]))
    return m[-1] + step * (lines - len(m))


def ceil_px(h: float) -> int:
    return int(math.ceil(h - 1e-9))


# --- 타임라인 구간 (README §12 "타임라인 구간") ---------------------------------

TIMELINE = MEASURE['timeline']
TL_MEMO = line_table('timeline.memoLines')
TL_CAPTION = line_table('timeline.captionLines')
TL_PLACE = line_table('timeline.placeLines')
TIMELINE_CAPACITY_PX = TIMELINE['capacity']


def timeline_stop_height(photos: int, memo_text: Any, ai_caption: Any, place: Any) -> int:
    """구간 높이 = max(왼쪽 단, 오른쪽 단) + stopPadding. 메모와 AI 캡션은 함께 그리지 않는다(메모가 있으면 메모)."""
    r = TIMELINE['right'][f'photos-{photos}']
    if isinstance(memo_text, str) and memo_text.strip():
        right = r['memo']['base'] + r['memo']['perLine'] * table_lines(TL_MEMO, memo_text)
    elif isinstance(ai_caption, str) and ai_caption.strip():
        right = r['caption']['base'] + r['caption']['perLine'] * table_lines(TL_CAPTION, ai_caption)
    else:
        right = r['none']
    lf = TIMELINE['left']
    has_place = isinstance(place, str) and place.strip() != ''
    key = ('place' if has_place else 'noPlace') + ('Label' if photos else 'NoLabel')
    left = lf[key] + (lf['placeLine'] * (table_lines(TL_PLACE, place) - 1) if has_place else 0)
    return ceil_px(max(left, right) + TIMELINE['stopPadding'])


# --- 다정한 말들 인용 (README §12 "인용 대화 하나") -------------------------------

QUOTES = MEASURE['quotes']
QUOTE_CAPACITY = QUOTES['capacity']
Q_CONTEXT = line_table('quotes.contextLines')
Q_TURN = {'odd': line_table('quotes.turnLines.odd'), 'even': line_table('quotes.turnLines.even')}     # {'sub0', 'sub1-3', 'sub4-6'}


def quote_capacity(sub_count: int) -> int:
    """그 면의 단문 수에 따른 인용 가용 높이 - 0개 / 1~3개 / 4개 이상. garden은 `one` 꼴 표(`garden_quote_capacity`)."""
    if is_garden():
        return garden_quote_capacity('one', sub_count)
    if sub_count <= 0:
        return QUOTE_CAPACITY['sub0']
    return QUOTE_CAPACITY['sub1-3'] if sub_count <= 3 else QUOTE_CAPACITY['sub4-6']


def conversation_height(context: Any, turn_texts: list) -> int:
    """대화 하나 = base + contextLine x 정황 줄 수 + 턴마다(perTurn + turnLine x (그 턴 줄 수 - 1)). 홀수 턴 446px · 짝수 턴 404px 표."""
    c = QUOTES['conversation']
    h = c['base'] + c['contextLine'] * table_lines(Q_CONTEXT, context if isinstance(context, str) else '')
    for i, text in enumerate(turn_texts):
        table = Q_TURN['odd' if i % 2 == 0 else 'even']
        h += c['perTurn'] + c['turnLine'] * (table_lines(table, text) - 1)
    return ceil_px(h)


# --- 기사 지면 (README §12 "글만 있는 기사" · "기사 사진 아래 메모 칸") ---------------

ARTICLE = MEASURE['article']
ARTICLE_STOPS_CAPACITY = ARTICLE['stopsCapacity']
ART_STOP_MEMO = line_table('article.stopMemoLines')
ART_PHOTO_MEMO = {n: line_table(f'article.photoCaption.{n}.memoLines') for n in ('1', '2', '3')}


def article_stop_height(memo_text: Any, ai_caption: Any, place: Any) -> float:
    """`hero-none` 구간 하나 - 오른쪽(메모 / AI 캡션, 위아래 여백 포함)과 왼쪽(시각 + 장소 줄, + 여백) 중 큰 쪽."""
    if isinstance(memo_text, str) and memo_text.strip():
        right = box(ARTICLE['stopMemo'], table_lines(ART_STOP_MEMO, memo_text))
    elif isinstance(ai_caption, str) and ai_caption.strip():
        right = box(ARTICLE['stopCaption'], table_lines(TL_CAPTION, ai_caption))
    else:
        right = 0.0
    has_place = isinstance(place, str) and place.strip() != ''
    left_lines = table_lines(TL_PLACE, place) if has_place else 0   # 왼쪽 단 폭 68px · 11.5px = 타임라인 장소 칸과 같은 활자
    left = box(ARTICLE['stopLeft'], left_lines) + ARTICLE['stopPadding']
    return max(left, right)


def photo_caption_fits(memo_text: Any, photos_on_page: int) -> bool:
    """기사 사진 아래 메모 칸 - 메모 상자(22.3 + 15.2 x 줄)가 칸이 쓸 수 있는 높이(room)에 들어가는가. 칸 폭은 그 면의 사진 수(1 · 2 · 3)가 정한다."""
    key = str(min(max(photos_on_page, 1), 3))
    spec = ARTICLE['photoCaption'][key]
    lines = table_lines(ART_PHOTO_MEMO[key], memo_text)
    return box(spec['memoBlock'], lines) <= spec['room']


# --- 연애리그 별지 해설 면 (README v2.0.0 §13-3 "연애리그 ②") ---------------------

LEAGUE_REPORT = MEASURE['v2']['league-report']
LEAGUE_REPORT_ROOM = LEAGUE_REPORT['room']
# 2.0-A2(m20-a2 ⑦) - 88- 판정 표(`LINE_COLUMN` 아홉 칸)와 따로 둔다. 렌더 환경 여유 판정 전이라 여유 있는 열('lines' - 크게 잡는 쪽)
LEAGUE_LINE_COLUMN = 'lines'
LG_EXPLANATION = {'chars': LEAGUE_REPORT['explanationLines']['chars'], 'lines': LEAGUE_REPORT['explanationLines'][LEAGUE_LINE_COLUMN]}
LG_EXCERPT = {'chars': LEAGUE_REPORT['excerptLines']['chars'], 'lines': LEAGUE_REPORT['excerptLines'][LEAGUE_LINE_COLUMN]}


def league_change_height(explanation: Any, excerpts: list) -> int:
    """변동 항목 하나 = blockBase + (해설 줄 수 − 1) × perLine + 인용마다 (줄 수 − 1) × perLine(둘째 인용부터는 줄 수 전부). 인용이 없어도 blockBase 그대로(크게 잡는 쪽)."""
    h = LEAGUE_REPORT['blockBase'] + LEAGUE_REPORT['explanation']['perLine'] * (table_lines(LG_EXPLANATION, explanation) - 1)
    for i, ex in enumerate(excerpts):
        h += LEAGUE_REPORT['excerpt']['perLine'] * (table_lines(LG_EXCERPT, ex) - (1 if i == 0 else 0))
    return ceil_px(h)


# --- 2.0-B 각자의 하루 · 우리 사이 (README v2.0.0 §13-3 · 위임 m20-b ⑤ F4) ---------------------
# 88- 판정 표(`LINE_COLUMN` 아홉 칸)와 따로 둔다 - 렌더 환경 여유 판정 전이라 여유 있는 열('lines' - 크게 잡는 쪽, 리그 해설 면과 같은 결)

SETLOG = MEASURE['v2']['setlog']
SETLOG_ROOM = SETLOG['room']
P20B_LINE_COLUMN = 'lines'
SL_TWO = {'chars': SETLOG['entryTwoLines']['chars'], 'lines': SETLOG['entryTwoLines'][P20B_LINE_COLUMN]}
SL_ONE = {'chars': SETLOG['entryOneLines']['chars'], 'lines': SETLOG['entryOneLines'][P20B_LINE_COLUMN]}


def setlog_entry_height(text: Any, one_column: bool) -> int:
    """조각 하나(시각 + 사진 + 한 문장) = 상자(base + perLine x 문장 줄 수). 한쪽만이면 한 열 표(사진이 크다)."""
    spec = SETLOG['entryOne'] if one_column else SETLOG['entryTwo']
    return ceil_px(box(spec, table_lines(SL_ONE if one_column else SL_TWO, text)))


INTERVIEW = MEASURE['v2']['interview']
INTERVIEW_ROOM = INTERVIEW['room']
IV_QUESTION = {'chars': INTERVIEW['questionLines']['chars'], 'lines': INTERVIEW['questionLines'][P20B_LINE_COLUMN]}
IV_OWN = {'chars': INTERVIEW['ownLines']['chars'], 'lines': INTERVIEW['ownLines'][P20B_LINE_COLUMN]}
IV_PREDICTED = {'chars': INTERVIEW['predictedLines']['chars'], 'lines': INTERVIEW['predictedLines'][P20B_LINE_COLUMN]}


def interview_question_height(question: Any, answers: list, basis: Any = None) -> int:
    """문항 하나 = blockBase(근거 없음) + (질문 줄 − 1) x 19.5 + 두 사람 중 큰 쪽[(답 줄 − 1) x 23.2 + (짐작 줄 − 1) x 19.2]
    + 근거 줄(Q4 근거가 있을 때만 `basis.withBasis` · 60자까지 늘 한 줄 - README §10-v2.0.1 · §13-3).
    `answers` = [(답, 짐작)] - 짐작이 없어도 한 줄로 센다(크게 잡는 쪽)."""
    h = INTERVIEW['blockBase'] + INTERVIEW['question']['perLine'] * (table_lines(IV_QUESTION, question) - 1)
    if isinstance(basis, str) and basis.strip():
        h += INTERVIEW['basis']['withBasis']
    extra = 0.0
    for own, predicted in answers:
        extra = max(extra, INTERVIEW['own']['perLine'] * (table_lines(IV_OWN, own) - 1)
                    + INTERVIEW['predicted']['perLine'] * (table_lines(IV_PREDICTED, predicted) - 1))
    return ceil_px(h + extra)


# --- 2.0-C 특별 게스트 (README v2.0.0 §13-3 "글 = 바닥 + (답 수 − 1) × perAnswer + 줄" · 위임 m20-c ② F4) ---------------------
# 두 단(`column-count:2`) - 한 단 높이 = `room`. 줄 수 표는 2.0-B와 같은 여유 열('lines').
GUEST = MEASURE['v2']['guest']
GUEST_ROOM = GUEST['room']
GS_ANSWER = {'chars': GUEST['answerLines']['chars'], 'lines': GUEST['answerLines'][P20B_LINE_COLUMN]}


def guest_card_height(answers: list) -> int:
    """글 하나(답 1 ~ 3 + 서명) = card.oneAnswer + (답 수 − 1) × card.perAnswer + Σ (답 줄 − 1) × answer.perLine. 빈 답은 줄째 빠진다."""
    texts = [a for a in answers if isinstance(a, str) and a]
    if not texts:
        return 0
    h = GUEST['card']['oneAnswer'] + GUEST['card']['perAnswer'] * (len(texts) - 1)
    h += sum(GUEST['answer']['perLine'] * (table_lines(GS_ANSWER, t) - 1) for t in texts)
    return ceil_px(h)


# ---------------------------------------------------------------------------
# H3b - garden v3.1.0 식(틀 README §10 · measure.json `timeline.stop` · `timeline.lead` · `quotes.one` · `quotes.compact`)
# ---------------------------------------------------------------------------

GARDEN_QUOTE_FORMS = ('one', 'compact')   # 다정한 말들 꼴 - 고르는 차례(R185-4: one → compact → 그 대화 빼기)
GARDEN_SUBS_PER_PAGE = 2                  # 짧은 말은 면마다 0 ~ 2줄(`quotes.*.capacity` sub0 · sub1 · sub2)
G_TL_LEAD_MEMO: Any = None
G_Q_TURN: Any = None


def garden_stop_height(photos: int, memo_text: Any, ai_caption: Any, place: Any) -> int:
    """garden rows 정류장 = stop[photos-N].memo|caption|none + header.placeLine x (장소 줄 수 - 1). 메모가 있으면 메모(AI 정리와 함께 그리지 않음)."""
    st = TIMELINE['stop'][f'photos-{photos}']
    if isinstance(memo_text, str) and memo_text.strip():
        h = box(st['memo'], table_lines(TL_MEMO, memo_text))
    elif isinstance(ai_caption, str) and ai_caption.strip():
        h = box(st['caption'], table_lines(TL_CAPTION, ai_caption))
    else:
        h = st['none']
    if isinstance(place, str) and place.strip():
        h += TIMELINE['header']['placeLine'] * (table_lines(TL_PLACE, place) - 1)
    return ceil_px(h)


def garden_timeline_page_height(stop_heights: list) -> int:
    """rows 한 면 = Σ정류장 + gap x (n - 1)."""
    return ceil_px(sum(stop_heights) + TIMELINE['gap'] * max(0, len(stop_heights) - 1)) if stop_heights else 0


def garden_lead_fits(memo_text: Any) -> bool:
    """lead 꼴(기사 첫 정류장 한 면)은 메모 줄 수 <= `timeline.lead.memoMaxLines`일 때만. 메모가 없으면 lead."""
    if not (isinstance(memo_text, str) and memo_text.strip()):
        return True
    return table_lines(G_TL_LEAD_MEMO, memo_text) <= TIMELINE['lead']['memoMaxLines']


def garden_conversation_height(form: str, turn_texts: list) -> int:
    """garden 대화 하나 = base + Σ턴(perTurn + turnLine x (그 턴 줄 수 - 1)). 홀수 · 짝수 턴(짝수 턴 들여쓰기) 표가 따로다."""
    c = QUOTES[form]['conversation']
    h = c['base']
    for i, text in enumerate(turn_texts):
        table = G_Q_TURN[form]['odd' if i % 2 == 0 else 'even']
        h += c['perTurn'] + c['turnLine'] * (table_lines(table, text) - 1)
    return ceil_px(h)


def garden_quote_capacity(form: str, sub_count: int) -> int:
    """그 면의 짧은 말 줄 수(0 · 1 · 2)에 따른 대화 가용 높이."""
    cap = QUOTES[form]['capacity']
    return cap['sub0'] if sub_count <= 0 else (cap['sub1'] if sub_count == 1 else cap['sub2'])


# ---------------------------------------------------------------------------
# H3 - 테마별 높이표 고르기. 위 모듈 값(`TIMELINE_CAPACITY_PX` 등)을 그 표로 다시 계산한다. 지금 판 테마는 처음 읽은 값 그대로다.
# ---------------------------------------------------------------------------

def is_garden() -> bool:
    """지금 고른 높이표가 garden 표인가(H3b - 타임라인 · 인용 식이 지금 판과 다르다)."""
    return ACTIVE_PATH == GARDEN_MEASURE_PATH


def _derive() -> None:
    g = globals()
    m = MEASURE
    g['TIMELINE'] = m['timeline']
    g['TL_MEMO'] = line_table('timeline.memoLines')
    g['TL_CAPTION'] = line_table('timeline.captionLines')
    g['TL_PLACE'] = line_table('timeline.placeLines')
    g['TIMELINE_CAPACITY_PX'] = m['timeline']['capacity']
    g['QUOTES'] = m['quotes']
    if is_garden():
        # H3b - garden v3.1.0: 인용은 꼴 둘(one · compact) · 정황 줄은 대화 밖(면 머리) - 지금 판 키(capacity · contextLines)가 없다
        g['QUOTE_CAPACITY'] = m['quotes']['one']['capacity']
        g['Q_CONTEXT'] = None
        g['Q_TURN'] = None
        g['G_TL_LEAD_MEMO'] = line_table('timeline.lead.memoLines')
        g['G_Q_TURN'] = {f: {'odd': line_table(f'quotes.{f}.turnLines.odd'), 'even': line_table(f'quotes.{f}.turnLines.even')}
                         for f in GARDEN_QUOTE_FORMS}
    else:
        g['QUOTE_CAPACITY'] = m['quotes']['capacity']
        g['Q_CONTEXT'] = line_table('quotes.contextLines')
        g['Q_TURN'] = {'odd': line_table('quotes.turnLines.odd'), 'even': line_table('quotes.turnLines.even')}
    g['ARTICLE'] = m['article']
    g['ARTICLE_STOPS_CAPACITY'] = m['article']['stopsCapacity']
    g['ART_STOP_MEMO'] = line_table('article.stopMemoLines')
    g['ART_PHOTO_MEMO'] = {n: line_table(f'article.photoCaption.{n}.memoLines') for n in ('1', '2', '3')}
    lr = m['v2']['league-report']
    g['LEAGUE_REPORT'] = lr
    g['LEAGUE_REPORT_ROOM'] = lr['room']
    g['LG_EXPLANATION'] = {'chars': lr['explanationLines']['chars'], 'lines': lr['explanationLines'][LEAGUE_LINE_COLUMN]}
    g['LG_EXCERPT'] = {'chars': lr['excerptLines']['chars'], 'lines': lr['excerptLines'][LEAGUE_LINE_COLUMN]}
    sl = m['v2']['setlog']
    g['SETLOG'] = sl
    g['SETLOG_ROOM'] = sl['room']
    g['SL_TWO'] = {'chars': sl['entryTwoLines']['chars'], 'lines': sl['entryTwoLines'][P20B_LINE_COLUMN]}
    g['SL_ONE'] = {'chars': sl['entryOneLines']['chars'], 'lines': sl['entryOneLines'][P20B_LINE_COLUMN]}
    iv = m['v2']['interview']
    g['INTERVIEW'] = iv
    g['INTERVIEW_ROOM'] = iv['room']
    g['IV_QUESTION'] = {'chars': iv['questionLines']['chars'], 'lines': iv['questionLines'][P20B_LINE_COLUMN]}
    g['IV_OWN'] = {'chars': iv['ownLines']['chars'], 'lines': iv['ownLines'][P20B_LINE_COLUMN]}
    g['IV_PREDICTED'] = {'chars': iv['predictedLines']['chars'], 'lines': iv['predictedLines'][P20B_LINE_COLUMN]}
    gs = m['v2']['guest']
    g['GUEST'] = gs
    g['GUEST_ROOM'] = gs['room']
    g['GS_ANSWER'] = {'chars': gs['answerLines']['chars'], 'lines': gs['answerLines'][P20B_LINE_COLUMN]}


def activate(theme: Any) -> Path:
    """이 호의 테마가 쓰는 높이표로 모듈 값을 바꾼다(이미 그 표면 그대로). `compose.compose_issue`가 호를 짤 때마다 부른다 -
    그 호의 지면 나누기 · 되받기 · 판권 '조판' 줄이 같은 표를 읽는다. 돌려주는 것 = 읽은 표 경로."""
    global MEASURE, ACTIVE_PATH
    path = measure_path_for(theme)
    if path != ACTIVE_PATH:
        MEASURE = json.loads(path.read_text(encoding='utf-8'))
        ACTIVE_PATH = path
        _derive()
    return path
