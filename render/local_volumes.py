"""로컬 시험 호 렌더 - 원격 없이 고정 입력(fixture)으로 v1.2.3 지면을 렌더해 PDF와 검사 결과를 남긴다 (위임: 55-3 범위 2·5·8, 84-d D13).

네트워크·DB·service_role 키를 쓰지 않는다. 사진은 합성 이미지(`tests/fixtures.py`)다. 출력은 `render/out/55-3-local/<권>/`(git 무시 경로 - 커밋하지 않는다).

권
  vol1-photos           ① 사진 많은 달 · basic · 타임라인 2면 분할 · 출처 막대 두 칸 · 이달의 우리 한 단
  vol2-opener-fallback  ② 대표 기사 첫 stop에 사진이 없다 -> 다음 stop 사진으로 폴백 · night
  vol2b-opener-typeonly ② 대표 기사 전체에 사진이 없다 -> type-only · hip
  vol3-long-original    ③ 160자 4턴 대화 둘(인용 2면) + 긴 메모 · ondol
  vol3-fail             ③ 위 호에 한 면을 넘는 대화 하나를 더한 것 - **렌더가 실패해야 한다**(사유를 남긴다)
  vol4-timeline-overflow 긴 타임라인 메모(380자 안팎, 문장 단위) 둘 · basic. v1.2.2까지는 "멈춰야 한다"(옛 어림 50자마다 29px으로는 한 면, 실제는 넘침)였다.
                         v1.2.3 실측 표(`measure.json`)로 재면 두 면으로 나뉘어 **통과하는 권**이다(D13) - 대신 타임라인 면마다 **어림 >= 실제**를 확인한다
  vol5-batch2           디자인 v1.2.3 대조 권 - 사진 0 기사(hero-none) · 구간 캡션(메모 / AI 캡션) · 사진 근거 소기사 섞임 · 재소환 사진 줄 · lovely
  vol6-batch4           88- 디자인 v1.2.4 대조 권 - 메모 0 · 지역 0 · 이달의 우리 없음(표지 표제 = 이 달의 말 · headlineBy) · 긴 기사 제목 · basic

통과 기준(84-d): 원문 잘림 · 원문 상자 넘침 · 사실 어긋남 0 · 디자인 audit.py와 같음 · **판면 밖(`safe`) 0**(v1.2.3) · 타임라인 면마다 어림 >= 실제.

각 권: issue.pdf · page-NN.jpg · audit.json(개발 검사 + 디자인 `tools/audit.py` 검사 나란히) · compose.json · report.txt(요약 · safe 분류표 · 사실 확인)

사용 (저장소 루트에서):
    render/.venv/Scripts/python.exe render/local_volumes.py [출력 폴더] [--theme garden|ink]

H3 `--theme garden`: 같은 27권을 garden 틀로(시나리오 테마만 garden으로 바꿈 · 데이터 같음). garden 검사(테마 판면 · 하한 10mm · 6.45pt · 질감 대비 ·
글자 상자 겹침 · 끼임) · `data-fit` · 사진 보정(H2 · 디지털 150DPI)까지 실제 렌더 길 그대로. 결과 표 `garden_table.txt`(권 × 넘침 · 잘림 · 판면 밖 · 겹침 · 끼임 · 6.45pt).
"""

from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import copy
import json
import re
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / 'tests'))

from bs4 import BeautifulSoup  # noqa: E402

import fixtures as fx  # noqa: E402
import render_issue as r  # noqa: E402
from facts import as_dict  # noqa: E402
from compose import ComposeError, compose_issue, garden_stop_height, stop_height  # noqa: E402
from render_feedback import FeedbackStop, render_with_feedback  # noqa: E402

OUT_DEFAULT = HERE / 'out' / '55-3-local'
NAMES = [fx.A, fx.B]


def _with_errata(sc: dict, errata: list) -> dict:
    """2.0-D6 - 견본 호에 지난 호 정정(errata)을 넣는다(운영 스크립트 길과 같은 칸 · 합성 문장)."""
    sc = copy.deepcopy(sc)
    next(c for c in sc['corners'] if c['corner_type'] == 'appendix')['content']['payload']['colophon']['errata'] = errata
    return sc


ERRATA_ONE = [{'where': '8월호 14쪽 · 데이트 아카이브', 'text': '"연남동 카페 오월"은 "연남동 카페 오월길"이 맞습니다.'}]
# 정오 최악(R165-7 상한) - 5줄 · 어디 40자 · 글 200자
ERRATA_WORST = [{'where': ('가' * 9 + ' ') * 4, 'text': ('정정 문장 ' * 40)[:200]} for _ in range(5)]

VOLUMES = [
    ('vol1-photos', lambda: fx.many_photos_scenario('basic')),
    ('vol2-opener-fallback', lambda: fx.opener_fallback_scenario('night')),
    ('vol2b-opener-typeonly', lambda: fx.opener_type_only_scenario('hip')),
    ('vol3-long-original', lambda: fx.long_original_scenario('ondol')),
    ('vol4-timeline-overflow', lambda: fx.timeline_overflow_scenario('basic')),   # v1.2.3 - 통과하는 권(D13)
    ('vol5-batch2', lambda: fx.batch2_scenario('lovely')),                        # 디자인 v1.2.3 대조 권
    ('vol6-batch4', lambda: fx.batch4_scenario('basic')),                         # 88- 디자인 v1.2.4 대조 권(E5) - 메모 0 · 지역 0 · 이달의 우리 없음 · 긴 제목
    ('vol7-m20a1', lambda: fx.m20_scenario('basic')),                             # 2.0-A1 · 2.0-D 디자인 v2.0.0 틀 권 - 새 지면 8종 · 쪽 수 규칙(판권 한 면 - short 기록)
    ('vol7b-m20a1-ondol', lambda: fx.m20_scenario('ondol', photo_breaks=0, dna=False, rough=False)),   # 2.0-A1 - 빠짐 · 사진 없어 4의 배수 못 맞춤(short)
    ('vol8-m20a2-league4', lambda: fx.m20_scenario('basic', league='prior4')),      # 2.0-A2 - 채팅 주 4주 · 리그 별지 2면(⑨ 전 - 채팅 반영 전)
    ('vol8b-m20a2-league1', lambda: fx.m20_scenario('night', league='oneWeek')),    # 2.0-A2 - 채팅 주 1주 → 리그 빠짐 + 발행 노트 "코너 — 이유"
    # 2.0-B(위임 m20-b ⑤ 견본) - 부속 제 행(새 모양) · 각자의 하루 · 우리 사이
    ('vol9a-m20b-both', lambda: fx.m20b_scenario('lovely', setlog='both', interview=3)),          # 셋로그 양쪽 · 같은 시간대 · 인터뷰 공개 3회차(2면 - 뒤 회차 1개는 되받기로 빠짐)
    ('vol9b-m20b-one', lambda: fx.m20b_scenario('hip', setlog='one', interview=2, questions=4)),  # 셋로그 한쪽만(변형 one) · Q4 근거 줄
    ('vol9c-m20b-many', lambda: fx.m20b_scenario('night', setlog='many', interview=None)),        # 7건 넘는 날(엔진 6 + 지면 되받기) · 인터뷰 빠짐
    ('vol9d-m20b-none', lambda: fx.m20b_scenario('ondol', setlog=None, interview=None)),          # 둘 다 없음 → 두 코너 빠짐 + 발행 노트 두 줄
    ('vol9e-m20b-over36', lambda: fx.m20b_over36_scenario('basic')),                               # 36쪽 넘음 → 줄이는 순서 ③ ④ ⑤ ⑥
    ('vol9f-m20b-q4', lambda: fx.m20b_scenario('lovely', setlog='both', interview=2, refs_by_round=[('q4', 'q1'), ('q2', 'q4')])),  # v2.0.1 Q4 근거 - 첫째 · 둘째 문항
    # 2.0-C(위임 m20-c ⑨) - 합성 값만. 게스트 있음 · 승인 0 · 기념일 없는 달 · 어깨너머 기준선 전/후 · 협찬 있음/없음
    ('vol10a-m20c-guest', lambda: fx.m20c_scenario('basic', guest='four', sponsored=True)),                       # 게스트 4 · 협찬 있음 · 어깨너머 기준선 전(행 0)
    ('vol10b-m20c-guest-none', lambda: fx.m20c_scenario('night', guest='none', over_shoulder='empty')),            # 기념일 달 승인 0 · 기준선 뒤 칸 0 → 노트 두 줄 · 협찬 없음(줄 0)
    ('vol10c-m20c-no-milestone', lambda: fx.m20c_scenario('lovely', guest=None, over_shoulder='open')),           # 기념일 없는 달(행 0 · 줄 0) · 어깨너머 열림(시험 집계)
    ('vol10d-m20c-long', lambda: fx.m20c_scenario('ondol', guest='long', over_shoulder='redacted', sponsored=True)),  # 100자 꽉 찬 글 10 → 2면 · 뒤 글 빼고 노트 · 지운 칸 2
    # 2.0-D6(디자인 v2.1.0 묶음 6) - 리그 ▲▼ · 첫 호 · 판권과 정오 2면(one · two+list · two+none · 정오 최악)
    ('vol11a-d6-league-deltas', lambda: fx.m20_scenario('basic', league='deltas')),           # ▲3 · ▼2 · 나머지 빈 값(칸째 빠짐)
    ('vol11b-d6-league-first', lambda: fx.m20_scenario('night', league='four')),              # 첫 호(지난 호 리그 없음) - ▲▼ 칸 0
    ('vol11c-d6-colophon-one', lambda: fx.m20_scenario('hip', next_month=False)),             # 본지 20쪽 - 판권 1면(one)
    ('vol11d-d6-colophon-list', lambda: _with_errata(fx.m20_scenario('lovely'), ERRATA_ONE)),  # 정오 있음 - two + list
    ('vol11e-d6-colophon-none', lambda: fx.m20_scenario('ondol', photo_breaks=1)),            # 사진 한 장 1 뒤 판권 여백 - two + none
    ('vol11f-d6-errata-worst', lambda: _with_errata(fx.m20_scenario('neon'), ERRATA_WORST)),  # 정오 최악 5줄 · 40/200자
]
FAIL_VOLUME = ('vol3-fail', lambda: fx.long_original_scenario('ondol', with_overlong=True))
MATERIALS = {'messages': 120, 'photos': 20, 'dates': 3, 'memos': 4}

# safe 분류 - 판면(좌우 68 · 위 60 · 아래 76px) 밖에 글자가 놓인 자리를 원인별로 가른다
SAFE_BOX = {'left': 68, 'right': 726, 'top': 60, 'bottom': 1047}


def classify_safe(finding: dict) -> str:
    left, top, right, bottom = finding['box']
    if bottom > SAFE_BOX['bottom'] and top >= 1030:
        return 'bottom-margin'   # 지면 HTML이 하단 여백 안쪽(`bottom:62px` 등)에 박은 한 줄 - 판면 하단 76px 경계를 넘는다
    if top < SAFE_BOX['top']:
        return 'top'
    if left < SAFE_BOX['left'] or right > SAFE_BOX['right']:
        return 'side'
    return 'other'


SAFE_NOTES = {
    'garden': 'garden 판면(measure.json theme.safePx - 쪽 짝마다 안쪽 18 · 바깥 13 · 위 14 · 아래 16mm) 밖',
    'bottom-margin': '하단 한 줄이 지면 HTML의 bottom:62px 등에 있어 판면 하단(1047px)을 넘는다 - 지면 HTML 값이라 디자인 확인 필요',
    'top': '판면 위 60px 밖',
    'side': '판면 좌우 68px 밖',
    'other': '판면 안인데 글자 줄이 경계를 넘음',
}


LOCAL_DIGITAL_DPI = 150.0   # H3 garden 권만 사진 맞춤 · 보정을 돈다 - MASTER 9-5 `digital` 프로필(실제 렌더는 app_config에서 읽는다)


def folio_text(folio: Any, garden: bool) -> str:
    """폴리오 쪽 번호 글자. garden 폴리오는 쪽 번호(`.n`) + 'ONDOLOG — 9월호' 띠라 번호 칸만 본다(H3 Q9 - 값은 지금처럼 "04")."""
    if garden:
        n = folio.find(class_='n')
        return n.get_text(strip=True) if n is not None else ''
    return folio.get_text(strip=True)


def facts_check(comp: Any, html_by_page: list) -> list:
    """지면에 찍힌 표시가 데이터와 같은지 확인한다(3-7 '사실과 다른 표시' 점검 중 기계가 할 수 있는 부분). 어긋남 목록을 돌려준다."""
    garden = comp.theme == r.GARDEN_THEME
    bad: list = []
    texts = [BeautifulSoup(h, 'html.parser') for h in html_by_page]
    sheet_no = 0
    for n, (spec, soup) in enumerate(zip(comp.pages, texts), 1):
        body = soup.get_text(' ', strip=True)
        if re.search(r'\bVol\b|Vol\.|발행일', body):
            bad.append(f'{n}쪽 {spec.stem}: Vol 또는 발행일이 찍혔다')
        # garden 다정한 말들 첫 면(사진 있음)은 폴리오가 사진 위(`folio-ph`) - 틀 그대로
        folio = soup.find(class_=['folio', 'folio-ph']) if garden else soup.find(class_='folio')
        if spec.stem in ('league-board', 'league-report'):   # 2.0-A2 별지 - 폴리오 "별지 N"(본지 쪽 번호 밖)
            sheet_no += 1
            got = folio_text(folio, garden) if folio is not None else None
            if got != f'별지 {sheet_no}':
                bad.append(f'{n}쪽 {spec.stem}: 별지 폴리오 {got} (기대 별지 {sheet_no})')
            bad.extend(league_facts(n, spec, soup))
            continue
        if folio is not None:
            want = f'{n - 1:02d}'
            if folio_text(folio, garden) != want:
                bad.append(f'{n}쪽 {spec.stem}: 폴리오 {folio_text(folio, garden)} (기대 {want})')
        elif spec.stem not in ('cover-photo', 'cover-type', 'back'):
            bad.append(f'{n}쪽 {spec.stem}: 폴리오가 없다')
        if spec.stem in ('cover-photo', 'cover-type', 'back') and folio is not None:
            bad.append(f'{n}쪽 {spec.stem}: 표지/뒤표지에 폴리오가 찍혔다')
    # 목차 쪽 번호 = 그 코너 첫 지면의 폴리오
    contents = texts[1]
    first_of: dict = {}
    for n, spec in enumerate(comp.pages, 1):
        if spec.corner_type and spec.corner_type != 'league_monthly' and spec.corner_type not in first_of:   # 별지는 목차 밖
            first_of[spec.corner_type] = n - 1
    toc_pages = [int(x.get_text(strip=True)) for x in contents.select('[data-slot=".page"]')]
    if toc_pages != list(first_of.values()):
        bad.append(f'목차 쪽 번호 {toc_pages} != 코너 첫 지면 {list(first_of.values())}')
    # 출처 막대 = 발행 노트의 비율
    note_i = next(i for i, p in enumerate(comp.pages) if p.stem == 'note')
    note_soup = texts[note_i]
    people = note_soup.find(attrs={'data-width': '@note.ratioPeopleWidth'})     # v1.2.3 #6 - 막대 폭은 숫자 경로
    ondolog = note_soup.find(attrs={'data-width': '@note.ratioOndologWidth'})
    note = comp.pages[note_i].computed['note']
    if people is None or ondolog is None:
        bad.append('발행 노트: 출처 막대가 없다')
    else:
        for el, key in ((people, 'ratioPeople'), (ondolog, 'ratioOndolog')):
            want = note[key].rstrip('%')
            if f'width:{want}%' not in el.get('style', ''):
                bad.append(f'발행 노트: {key} 막대 폭이 {note[key]}와 다르다 ({el.get("style")})')
    # 기사 순번 / 사진 장수 / 오프너 변형이 데이터와 같다
    da = next((p for p in comp.pages if p.stem == 'da-opener'), None)
    if da is not None:
        i = comp.pages.index(da)
        want_variant = 'with-photo' if da.computed['da']['openerPhoto'] else 'type-only'
        if garden:   # H3 ② - garden 오프너는 꼴(spread-1 · spread-2 · single) 안에 사진 변형. 펼침이면 두 면 모두 본다
            for k, (spec_, soup_) in enumerate(zip(comp.pages, texts), 1):
                if spec_.stem != 'da-opener':
                    continue
                got = [el['data-variant'] for el in soup_.find_all(attrs={'data-variant': True})]
                want = [spec_.computed.get('daShape'), want_variant]
                if got != want:
                    bad.append(f'{k}쪽 데이트 아카이브 오프너: 변형 {got} (기대 {want})')
                if {'spread-1': 'L', 'spread-2': 'R'}.get(spec_.computed.get('daShape'), spec_.side) != spec_.side:   # 펼침은 왼쪽 면에서 시작
                    bad.append(f'{k}쪽 오프너 펼침 짝이 어긋났다 ({spec_.computed.get("daShape")} · {spec_.side})')
        else:
            got = [el['data-variant'] for el in texts[i].find_all(attrs={'data-variant': True})]
            if got != [want_variant]:
                bad.append(f'데이트 아카이브 오프너: 변형 {got} (기대 {want_variant})')
        articles = da.corner['payload']['articles']
        fi = next(k for k, a in enumerate(articles) if a.get('featured') is True)
        ordinal = ['One', 'Two', 'Three', 'Four', 'Five'][fi]
        if not garden and f'Article {ordinal}' not in texts[i].get_text(' ', strip=True):   # garden 오프너에는 Article 순번 자리가 없다(틀 그대로)
            bad.append(f'오프너 Article {ordinal}가 없다')
        # R172-3 - 첫 문장 지역 요약 "수원 · 강릉 등 24곳"의 숫자 = 호의 사실 지역 수(regionCount)
        lead_el = texts[i].find(attrs={'data-slot': '@da.lead'})
        m = re.search(r'등 (\d+)곳', lead_el.get_text(strip=True) if lead_el is not None else '')
        want_regions = as_dict(as_dict(comp.report).get('facts')).get('regionCount')
        if m and int(m.group(1)) != want_regions:
            bad.append(f'데이트 아카이브 오프너: 첫 문장 지역 요약 {m.group(1)}곳 != 지역 수 {want_regions}')
    if garden:
        bad.extend(garden_facts(comp, texts))
    return bad


def garden_facts(comp: Any, texts: list) -> list:
    """H3b - 새 필드의 사실 대조(값은 span 밖 · 이어 붙인 글자로).
      ⑥(가) 목차 "N CORNERS" = 목차 줄 수 · "+ 1 SUPPLEMENT" = 별지가 실렸을 때만 ⑥(나) 표지 "· MM.DD" = 실린 다정한 말들 대화의 날짜 중 하나
      ⑦ 노트 "한 면보다 긴 대화 n편" = 뺀 수 ③ 표제 span을 이어 붙인 글자 = 값(낱말 그대로) · 숫자 칸 span = 값"""
    import garden_fields
    import garden_format
    bad: list = []
    toc_rows = len(texts[1].select('.list .row'))
    kick = ' '.join(k.get_text(strip=True) for k in texts[1].select('.strap .kick'))
    has_league = any(p.stem == 'league-board' for p in comp.pages)
    m = re.match(r'^(\d+) CORNERS?( \+ 1 SUPPLEMENT)?$', kick)
    if not m or int(m.group(1)) != toc_rows or bool(m.group(2)) != has_league:
        bad.append(f'목차 코너 수 줄 「{kick}」 (목차 줄 {toc_rows} · 별지 {has_league})')
    days = {garden_fields.kst_mmdd(as_dict(mm.get('attribution')).get('at'))
            for p in comp.pages if p.stem == 'sw-quotes' for mm in p.corner['payload']['main']}
    for el in texts[0].select('[data-slot="@cover.quoteBy"], [data-slot="@cover.headlineBy"]'):
        d = re.search(r' · (\d{2}\.\d{2})$', el.get_text(strip=True))
        if d and d.group(1) not in days:
            bad.append(f'표지 「{el.get_text(strip=True)}」 날짜가 실린 대화 날짜 {sorted(days)}에 없다')
    dropped = comp.report.get('quoteDroppedLong', 0)
    note_text = ' '.join(texts[i].get_text(' ', strip=True) for i, p in enumerate(comp.pages) if p.stem == 'note')
    found = [int(x) for x in re.findall(r'한 면보다 긴 대화 (\d+)편', note_text)]
    if found != ([dropped] if dropped else []):
        bad.append(f'발행 노트 긴 대화 줄 {found} != 뺀 대화 {dropped}')
    for n, (spec, soup) in enumerate(zip(comp.pages, texts), 1):
        for path in garden_format.TITLE_SLOTS.get(spec.stem, ()):
            for el in soup.find_all(attrs={'data-slot': path}):
                if el.select_one('.ac') is None and el.get_text(strip=True):
                    bad.append(f'{n}쪽 {spec.stem}: 표제 {path}에 마지막 줄 .ac가 없다')
        for el in soup.select('.nu'):
            n_, u_ = el.select_one('.n'), el.select_one('.u')
            if n_ is not None and not re.fullmatch(r'\d[\d,.]*', n_.get_text()):
                bad.append(f'{n}쪽 {spec.stem}: 숫자 칸 .n 「{n_.get_text()}」')
    return bad


def league_facts(n: int, spec: Any, soup: Any) -> list:
    """2.0-A2 별지 - 지면 숫자 · 개수가 content(보기)와 같다 · 판정 낱말 0."""
    bad = []
    text = soup.get_text(' ', strip=True)
    p = spec.corner['payload']
    if spec.stem == 'league-board':
        for i, c in enumerate(p['current']['cards']):
            el = soup.find(attrs={'data-slot': f'payload.current.cards[{i}].ovr'})
            if el is None or el.get_text(strip=True) != str(c['ovr']):
                bad.append(f'{n}쪽 league-board: 카드 {i} OVR가 content와 다르다')
            for k, v in c['stats'].items():
                el = soup.find(attrs={'data-slot': f'payload.current.cards[{i}].stats.{k}'})
                if el is None or el.get_text(strip=True) != str(v):
                    bad.append(f'{n}쪽 league-board: 카드 {i} {k}가 content와 다르다')
        if len(soup.select('[data-repeat="payload.weeklyCards"] > *')) != len(p['weeklyCards']):
            bad.append(f'{n}쪽 league-board: 주간 카드 수가 content와 다르다')
        if '애정 확인' not in text or '마음의 탄력' not in text:
            bad.append(f'{n}쪽 league-board: 표시 이름 "애정 확인" · "마음의 탄력"이 없다')
        # R161-5 OVR 증감 칸 0 · v2.1.0 R170-4 ▲▼ = 보기의 statDeltas 글자 그대로(빈 값은 칸째 빠짐 · "▲0" 0) · 바닥 안내의 ▲▼ 한 곳
        if text.count('OVR은 성격 검사 기준입니다') != len(p['current']['cards']):
            bad.append(f'{n}쪽 league-board: OVR 기준 한 줄(R161-5)이 카드마다 하나가 아니다')
        cells = [x for c in p['current']['cards'] for x in as_dict(c.get('statDeltas')).values() if x]
        shown = [el.get_text(strip=True) for el in soup.select('.dl')]
        if sorted(shown) != sorted(cells) or '▲0' in text or '▼0' in text:
            bad.append(f'{n}쪽 league-board: ▲▼ 칸이 statDeltas(R170-4)와 다르다')
    else:
        if len(soup.select('[data-repeat="payload.matchReport.items"] > *')) != 7:   # R161-6
            bad.append(f'{n}쪽 league-report: 매치 리포트가 7항목이 아니다')
        if len(soup.select('[data-repeat="payload.statChanges"] > *')) != len(p['statChanges']):
            bad.append(f'{n}쪽 league-report: 변동 해설 수가 content와 다르다')
    for w in ('질투', '집착', '신경성', '멘탈 회복력'):
        if w in text:
            bad.append(f'{n}쪽 {spec.stem}: 금지 낱말 「{w}」')
    return bad


TIMELINE_PROBE_JS = """
() => {
  const c = document.querySelector('body > [data-repeat]') || document.querySelector('.rows .stops[data-repeat]');   // H3b - garden rows 면
  if (!c) return null;
  return {client: c.clientHeight, scroll: c.scrollHeight, stops: [...c.children].map(k => Math.round(k.getBoundingClientRect().height))};
}
"""


def measure_timeline(comp: Any, files: list) -> list:
    """타임라인 면마다 높이 어림(`stop_height`)과 실제(구간 상자 높이 · 상자 안쪽 높이)를 잰다 - 어림이 실제보다 작은지 수치로 본다(`timeline_under`)."""
    from playwright.sync_api import sync_playwright

    rows = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_context(viewport=r.VIEWPORT).new_page()
            for n, (spec, f) in enumerate(zip(comp.pages, files), 1):
                if spec.stem != 'da-timeline':
                    continue
                garden = r.is_garden(comp.theme)
                if garden and spec.computed.get('daForm') != 'rows':
                    continue   # H3b - garden lead 면은 정류장 하나(메모 줄 ≤ 3 - 높이 어림 없음 · 넘침은 지면 검사가 본다)
                stops = [s for a in spec.corner['payload']['articles'] if a.get('featured') is True for s in a['stops']]
                page.goto(f.as_uri(), wait_until='networkidle')
                page.evaluate('document.fonts.ready.then(() => true)')
                got = page.evaluate(TIMELINE_PROBE_JS) or {}
                est = [(garden_stop_height if garden else stop_height)(s) for s in stops]   # H3b - garden은 v3.1.0 rows 정류장 식(틈 gap은 따로)
                actual = got.get('stops', [])
                rows.append({'n': n, 'estimate': est, 'estimateSum': sum(est), 'actual': actual, 'actualSum': sum(actual),
                             'boxHeight': got.get('client'), 'contentHeight': got.get('scroll')})
        finally:
            browser.close()
    return rows


class GateStop(r.StopError):
    """지면 검사가 렌더를 멈췄다(`render_issue.gate_failure`) - 사유와 함께 그때까지의 검사 결과 · 타임라인 높이를 들고 있다(보고용)."""

    def __init__(self, reason: str, audit: dict, timeline: list) -> None:
        super().__init__(reason)
        self.audit = audit
        self.timeline = timeline


def render_volume(name: str, scenario: dict, out_root: Path, say, theme: Any = None, fetch: Any = None, work_dir: Any = None) -> dict[str, Any]:
    """`fetch`(H4 나 - 로컬 사진 렌더만): 목적지 경로 -> 사진 바이트. 없으면 합성 그림(지금처럼).
    `work_dir`(H4 나): 작업 폴더(보정본 포함)를 임시 폴더 대신 여기 남긴다. 없으면 임시 폴더(지금처럼)."""
    out = out_root / name
    out.mkdir(parents=True, exist_ok=True)
    couple = {**fx.COUPLE_ROW, 'magazine_theme': theme or scenario['theme']}
    garden = r.is_garden(couple['magazine_theme'])
    templates = r.load_templates(r.pages_dir_for(couple['magazine_theme']))
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(work_dir) if work_dir is not None else Path(tmp) / 'work'
        get = fetch or (lambda dest: fx.png(1200, 1600, hue=sum(map(ord, dest)) % 80))
        box: dict[str, Any] = {}

        def compose_fn() -> Any:
            return compose_issue(fx.ISSUE_ROW, couple, NAMES, scenario['corners'], scenario.get('materials', MATERIALS))

        def draw(c: Any) -> tuple:
            r.prepare_work(work, c.theme)
            box['cover'] = r.settle_cover(c, templates, work, say)
            fs = r.build_pages(c, templates, work, fx.ISSUE_ROW, get)
            box['html'] = [f.read_text(encoding='utf-8') for f in fs]
            if garden:   # H3 - data-fit · 사진 보정(H2)까지 실제 렌더 길 그대로
                box['fit'] = r.garden_page.apply_fit(fs, r.VIEWPORT)
                box['html'] = [f.read_text(encoding='utf-8') for f in fs]   # H3b - 표제 마지막 줄 · 노트 꼴을 잰 뒤의 글자로 사실 대조
                box['photos'] = r.fit_photos(fs, work, LOCAL_DIGITAL_DPI, graded=True)
                res = r.render_pages(fs, with_png=True, sides=[p.side for p in c.pages])
            else:
                res = r.render_pages(fs, with_png=True)   # R50-7 쪽 그림 - PNG도 같은 렌더 결과에서
            box['timeline'] = measure_timeline(c, fs)
            box['audit'] = r.audit_summary(c, res, name)
            return fs, res, box['audit']

        # 88-b(R150-3) - 실제 렌더와 같은 되받기(`render_feedback`) - 넘침이 없으면 되받기 0, 한 번 그린 결과 그대로
        try:
            comp, files, results, _audit, feedback = render_with_feedback(compose_fn, draw, say=say)
        except FeedbackStop as e:
            if not garden or 'audit' not in box:
                raise
            raise GateStop(f'되받기로 풀지 못함: {e}', box['audit'], box.get('timeline', [])) from None   # H3b - 멈춘 값 표용(마지막 검사 결과)
        comp.report['renderFeedback'] = feedback
        env_warn = r.note_measure_env(comp, say)   # 84-d2 R138-2 ① - 높이 표를 잰 환경과 다르면 경고(멈춤 아님)
        cover, html_by_page, timeline = box['cover'], box['html'], box['timeline']
    pdf, counts = r.merge_pdf([x['pdf'] for x in results])
    if counts != [1] * len(counts):
        raise r.StopError(f'한 지면이 PDF 한 쪽이 아니다 {counts}')
    audit = r.audit_summary(comp, results, name)
    failure = r.gate_failure(audit, name)   # 실제 렌더(`render_issue`)와 같은 함수 - 걸리면 그 경로처럼 audit.json · PDF를 남기지 않고 멈춘다
    if failure:
        raise GateStop(failure, audit, timeline)
    (out / 'issue.pdf').write_bytes(pdf)
    for i, x in enumerate(results, 1):
        (out / f'page-{i:02d}.jpg').write_bytes(x['image'])
        (out / f'page-{i:02d}.png').write_bytes(x['png'])
    (out / 'audit.json').write_text(json.dumps(audit, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (out / 'compose.json').write_text(json.dumps({'report': comp.report, 'sentences': comp.sentences, 'shownPhotos': comp.shown_photos},
                                                 ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    facts = facts_check(comp, html_by_page)

    safe_rows = []
    for page in audit['pages']:
        for f in page['findings']:
            if f['k'] == 'safe':
                kind = 'garden' if garden else classify_safe(f)
                safe_rows.append({'n': page['n'], 'stem': page['stem'], 'text': f['t'], 'box': f['box'], 'kind': kind})
    lines = [f'== {name} (테마 {comp.theme}) ==',
             f'PDF: {out / "issue.pdf"}  ({len(results)}쪽, {len(pdf)} bytes)',
             f'지면 순서: ' + ' '.join(f"{i}:{p.stem}" for i, p in enumerate(comp.pages, 1)),
             f"표지: {comp.report['cover']}  표제 출처: {comp.report['coverHeadlineFrom']}  이 달의 말 줄 삭제: {cover['quoteRemoved']}",
             f"타임라인 {comp.report['timelinePages']}면 · 인용 {comp.report['quotePages']}면 · 못 실은 구간 {comp.report['timelineDroppedStops']}",
             f"높이 표 환경 경고 {len(env_warn)}건" + ''.join(f'\n  {w}' for w in env_warn),
             '', '쪽 | 지면 | 개발 검사(종류별 수) | 5항목: 개발 N / 디자인 audit.py N | 같음']
    for page in audit['pages']:
        kinds: dict = {}
        for f in page['findings']:
            kinds[f['k']] = kinds.get(f['k'], 0) + 1
        d = page['designAudit']
        lines.append(f"{page['n']} | {page['stem']} | {json.dumps(kinds, ensure_ascii=False) if kinds else '-'} | "
                     f"{d.get('mine', '-')} / {d.get('design', '-')} | {'같음' if d.get('same', True) else '다름 ' + json.dumps(d, ensure_ascii=False)}")
    lines += ['', f"합계(개발): {json.dumps(audit['totals'], ensure_ascii=False)}  디자인 5항목 일치: {audit['designAuditSame']}",
              f"원문 clipped(실패): {len(audit['originalClipped'])}  온도록 문장 clipped(기록): {len(audit['recordedClipped'])}"]
    for c in audit['recordedClipped']:
        lines.append(f"  기록: {c['n']}쪽 {c['stem']} 슬롯 {c.get('slot')} 「{c.get('t')}」")
    lines += ['', 'safe 분류표 (판정 대상은 글자 줄 상자다. 풀블리드 사진(.ph)과 상단 바 같은 글자 없는 장식은 글자가 없어 판정에 들지 않고, 러닝헤드(.run)·폴리오(.folio)·사진 위 글자(.ph)는 판면 밖이 정위치라 뺀다)']
    for kind in sorted({s['kind'] for s in safe_rows}):
        lines.append(f'  [{kind}] {SAFE_NOTES[kind]}')
    if not safe_rows:
        lines.append('  (safe 위반 없음)')
    for s in safe_rows:
        lines.append(f"  {s['n']}쪽 {s['stem']} | {s['kind']} | 「{s['text']}」 {s['box']}")
    lines += ['', '타임라인 높이 - 어림(stop_height) 대 실제(구간 상자 높이, 구간 사이 여백 포함)']
    for t in timeline:
        lines.append(f"  {t['n']}쪽: 어림 {t['estimate']} 합 {t['estimateSum']}px / 실제 {t['actual']} 합 {t['actualSum']}px / "
                     f"상자 {t['boxHeight']}px · 내용 {t['contentHeight']}px")
    lines += ['', f'사실 확인(기계 점검) 어긋남 {len(facts)}건'] + [f'  {x}' for x in facts]
    (out / 'report.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    say('\n'.join(lines))
    return {'name': name, 'pages': len(results), 'totals': audit['totals'], 'originalClipped': len(audit['originalClipped']), 'originalOverset': len(audit['originalOverset']),
            'designSame': audit['designAuditSame'], 'safe': safe_rows, 'facts': facts, 'pdf': str(out / 'issue.pdf'),
            'timeline': timeline, 'audit': audit, 'composition': comp, 'measureEnvWarnings': env_warn,
            'garden': garden_row(audit, results, comp, box.get('fit')) if garden else None,
            'photos': box.get('photos'), 'fit': box.get('fit')}


INK_ORDINAL = 3   # 시험 권의 호 번호(발행한 호를 읽을 곳이 없다 - `colophon.editionNumber`와 같은 수)


def ink_facts(comp: Any, html_by_page: list) -> list:
    """ink 권의 사실 대조(그린 HTML에서) - 쪽 번호 · 목차 쪽 · 쪽 짝 · 발행 노트의 수 · 견본(12월호) 글자. 어긋남 목록."""
    bad = []
    soups = [BeautifulSoup(h, 'html.parser') for h in html_by_page]
    texts = [s.body.get_text(' ') for s in soups]
    for n, (spec, s) in enumerate(zip(comp.pages, soups), 1):
        if s.html.get('data-side') != ('R' if n % 2 else 'L'):
            bad.append(f'{n}쪽 쪽 짝이 다르다')
        for el in s.select('[data-slot="@page"]'):
            if el.get_text(strip=True) != f'{n:02d}':
                bad.append(f'{n}쪽 쪽 번호가 {el.get_text(strip=True)}이다')
    printed = [x.get_text(strip=True) for x in soups[1].select('[data-repeat="@toc"] [data-slot=".page"]')]
    if printed != [t['page'] for t in comp.report['toc']]:
        bad.append(f'목차 쪽이 다르다 {printed}')
    opener = {'다정한 말들': 'sweet-words', '이달의 우리': 'tm-opener', '두 사람의 결': 'dna-opener', '어림짐작': 'rough-guess', '연애리그': 'league-cards', '정오': 'colophon-errata'}
    for t in comp.report['toc']:
        want = opener.get(t['title'])
        if want and comp.pages[int(t['page']) - 1].stem != want:
            bad.append(f"목차 {t['title']} {t['page']}쪽이 {comp.pages[int(t['page']) - 1].stem}이다")
    sweet = [s for p, s in zip(comp.pages, soups) if p.stem == 'sweet-words']
    if sweet:
        n = len(sweet[0].select('[data-repeat="@sw.items"] > *'))
        if n != comp.report['ink']['sweet']['used']:
            bad.append(f"다정한 말 {n}개가 실렸는데 {comp.report['ink']['sweet']['used']}개로 셌다")
    names = {(x.get('src') or x.get('href')).rsplit('/', 1)[1].split('-fit-')[0] for s in soups for x in s.select('img, image') if '/photos/' in (x.get('src') or x.get('href') or '')}
    names = {x for x in names if not x.startswith(r.ink_page.SPONSOR_PREFIX)}   # 협찬 로고는 두 사람의 사진이 아니다
    if len(names) != len(set(comp.shown_photos)):   # I1 라 - 발행 노트의 '실은 사진'은 이 목록에서 센다
        bad.append(f'지면에 놓인 사진 {len(names)}장이 실은 사진 {len(set(comp.shown_photos))}장과 다르다')
    for n, t in enumerate(texts, 1):
        for word in ('DEC.', 'DECEMBER', '서영 5분', '1ST ', '12월호'):
            if word in t:
                bad.append(f'{n}쪽에 틀의 견본 글자가 남았다 ({word})')
    return bad


def render_ink_volume(name: str, scenario: dict, out_root: Path, say, fetch: Any = None, issue: Any = None, couple: Any = None, names: Any = None,
                      work_dir: Any = None, book: Any = None) -> dict[str, Any]:
    """m20-i1 가-4 - 시험 권 하나를 ink로. 실제 렌더와 같은 `ink_page.compose_and_draw`. `issue` · `couple` · `names` · `work_dir`(작업 폴더를 남긴다)는 12월 합성 권만 넘긴다."""
    ink = r.ink_page
    out = out_root / name
    out.mkdir(parents=True, exist_ok=True)
    row = {**fx.ISSUE_ROW, 'ordinal': INK_ORDINAL, **(issue or {})}
    who = {**fx.COUPLE_ROW, **(couple or {}), 'magazine_theme': ink.INK_THEME}
    get = fetch or (lambda dest: ink_test_photo(sum(map(ord, dest)) % 80))
    with tempfile.TemporaryDirectory() as tmp:
        try:
            drawn = ink.compose_and_draw(lambda: compose_issue(row, who, names or NAMES, scenario['corners'], scenario.get('materials', MATERIALS)),
                                         Path(work_dir) if work_dir else Path(tmp) / 'work', row, get, LOCAL_DIGITAL_DPI, r.IMAGE_WIDTH_PX, r.JPEG_QUALITY, r.PHOTO_JPEG_QUALITY, say, book=book)
        except ink.InkError as e:
            raise r.StopError(f'ink 지면을 그릴 수 없다: {e}') from None
        html = [f.read_text(encoding='utf-8') for f in drawn['files']]
        shutil.rmtree(out / 'pages', ignore_errors=True)
        (out / 'pages').mkdir()
        for f, h in zip(drawn['files'], html):
            (out / 'pages' / f.name).write_text(h, encoding='utf-8', newline='\n')
    comp, results, audit = drawn['composition'], drawn['results'], drawn['audit']
    for old in out.glob('page-*.jpg'):
        old.unlink()
    for i, x in enumerate(results, 1):
        (out / f'page-{i:02d}.jpg').write_bytes(x['image'])
    pdf, counts = r.merge_pdf([x['pdf'] for x in results])
    failure = r.gate_failure(audit, name) or (f'한 지면이 PDF 한 쪽이 아니다 {counts}' if counts != [1] * len(counts) else None)
    facts = ink_facts(comp, html)
    (out / 'audit.json').write_text(json.dumps(audit, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (out / 'compose.json').write_text(json.dumps({'report': comp.report, 'settled': drawn['settled'], 'photos': drawn['photos'], 'sentences': comp.sentences}, ensure_ascii=False, indent=2) + '\n',
                                      encoding='utf-8')
    (out / 'placement.json').write_text(drawn['placement'], encoding='utf-8', newline='\n')
    if failure:
        raise GateStop(failure, audit, [])
    (out / 'issue.pdf').write_bytes(pdf)
    return {'name': name, 'pages': len(results), 'short': comp.report['pagePlan']['short'], 'reductions': comp.report['pagePlan']['reductions'], 'pdfMb': round(len(pdf) / 1e6, 2),
            'settled': drawn['settled'], 'ink': comp.report['ink'], 'absent': comp.report['absentCorners'], 'facts': facts, 'photos': drawn['photos']}


_INK_PHOTOS: dict = {}


def ink_test_photo(hue: int) -> bytes:
    """합성 사진 - 위아래로 옅게 번지는 고른 면. `hue`(0~79)가 클수록 밝다: 어두운 것은 흰 글자가 얹히는 면에, 밝은 것은 표지에 맞는다(I2 라).
    크기는 표지가 받는 1,800 × 2,400. 색마다 한 번만 만든다."""
    if hue not in _INK_PHOTOS:
        import io

        from PIL import Image
        level = 72 + hue * 0.85
        rows = [tuple(int(level * k + 14 * y / 63 + hue % 7) for k in (0.92, 1.0, 1.12)) for y in range(64)]
        small = Image.new('RGB', (1, 64))
        small.putdata(rows)
        buf = io.BytesIO()
        small.resize((1800, 2400), Image.Resampling.BICUBIC).save(buf, 'JPEG', quality=90)
        _INK_PHOTOS[hue] = buf.getvalue()
    return _INK_PHOTOS[hue]


def main_ink(out_root: Path, only: Any = None) -> int:
    """27권을 하나씩 - 권마다 한 줄을 `ink_results.jsonl`에 남긴다(멈춘 뒤 다시 부르면 끝난 권은 건너뛴다)."""
    out_root.mkdir(parents=True, exist_ok=True)
    log = out_root / 'ink_results.jsonl'
    rows = [json.loads(x) for x in log.read_text(encoding='utf-8').splitlines()] if log.exists() else []
    done = {x['name'] for x in rows}
    for name, build in [*VOLUMES, FAIL_VOLUME]:   # 한 면을 넘는 대화 권도 ink에서는 통과가 기대 결과다(말을 하나씩 싣는다)
        if name in done or (only and name not in only):
            continue
        t0 = time.perf_counter()
        try:
            row = render_ink_volume(name, build(), out_root, print)
        except (r.StopError, ComposeError) as e:
            row = {'name': name, 'stop': str(e), 'values': [{'n': p['n'], 'stem': p['stem'], **f} for p in e.audit['pages'] for f in p['findings']] if isinstance(e, GateStop) else []}
        row['seconds'] = round(time.perf_counter() - t0, 1)
        with log.open('a', encoding='utf-8', newline='\n') as f:
            f.write(json.dumps(row, ensure_ascii=False) + '\n')
        rows.append(row)
        print(json.dumps({k: row.get(k) for k in ('name', 'pages', 'short', 'pdfMb', 'stop', 'facts', 'seconds')}, ensure_ascii=False), flush=True)
    return 1 if any(x.get('stop') or x.get('facts') for x in rows) else 0


GARDEN_TABLE_KINDS = (('넘침', ('overflow', 'overset')), ('잘림', ('clipped', 'hidden')), ('판면 밖', ('safe',)), ('하한', ('floor',)),
                      ('겹침', ('overlap',)), ('끼임', ('leak',)), ('6.45pt', ('tiny',)), ('대비', ('contrast',)), ('깨진 그림', ('broken-image',)))


def garden_forms(comp: Any, fit: Any) -> str:
    """H3b 3절 - 고른 꼴 한 칸: 오프너 · 타임라인(lead/rows) · 기사 · 다정한 말들(one/compact) · num2/3 · 노트(std/dense) · 판권(one/two)."""
    import compose as c_
    pick = lambda stem, names: [c_.choose_variant(p, frozenset(names), None) for p in comp.pages if p.stem == stem]  # noqa: E731
    parts = [('op', [p.computed.get('daShape') for p in comp.pages if p.stem == 'da-opener']),
             ('tl', [p.computed.get('daForm') for p in comp.pages if p.stem == 'da-timeline']),
             ('art', pick('da-article', ('hero-scatter', 'hero-photo', 'hero-none', 'recalled'))),
             ('sw', [p.computed.get('swForm') for p in comp.pages if p.stem == 'sw-quotes']),
             ('tm', pick('tm-lead', ('num2', 'num3'))), ('dna', pick('dna-figure', ('num2', 'num3'))),
             ('note', [x.get('noteForm') for x in (fit or []) if x.get('noteForm')]),
             ('col', pick('colophon', ('one', 'two')))]
    return ' '.join(f"{k}:{'/'.join(str(v) for v in vs)}" for k, vs in parts if vs)


def garden_row(audit: dict, results: list, comp: Any, fit: Any = None) -> dict:
    """H3 ⑤ - garden 권 한 줄: 종류별 수 · 쪽 짝 · 오프너 꼴 · 실패 길(blocked) · 디자인 상수 대조 · H3b 고른 꼴."""
    counts = {label: sum(audit['totals'].get(k, 0) for k in kinds) for label, kinds in GARDEN_TABLE_KINDS}
    shapes = [p.computed.get('daShape') for p in comp.pages if p.stem == 'da-opener']
    fonts: dict = {}
    for x in results:
        for k, v in (x.get('fontsUsed') or {}).items():
            fonts[k] = fonts.get(k, 0) + v
    return {'counts': counts, 'blocked': len(audit['blocked']), 'feedbackLeft': len(audit['feedbackLeft']),
            'designSame': audit['designAuditSame'], 'opener': shapes, 'sides': ''.join(p.side or '-' for p in comp.pages), 'fontsUsed': fonts,
            'forms': garden_forms(comp, fit)}


def timeline_under(timeline: list) -> list:
    """타임라인 면마다 구간 어림이 실제보다 작은 곳(v1.2.3 D13 - 넘침 판정은 '어림 >= 실제'). 어긋남 목록."""
    bad = []
    for t in timeline:
        under = [(e, a) for e, a in zip(t['estimate'], t['actual']) if e < a]
        if under:
            bad.append(f"타임라인 {t['n']}쪽 어림이 실제보다 작다 {under}")
    return bad


def main(argv: list) -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    theme = None
    if '--theme' in argv:   # H3 - `--theme garden`만
        k = argv.index('--theme')
        theme = argv[k + 1] if k + 1 < len(argv) else ''
        if theme not in (r.GARDEN_THEME, r.ink_page.INK_THEME):
            print('--theme는 garden · ink만 받는다', file=sys.stderr)
            return 2
        argv = argv[:k] + argv[k + 2:]
        if theme == r.ink_page.INK_THEME:   # m20-i1 가-4 - ink는 되받기 · 높이표 길이 달라 따로 돈다
            return main_ink(Path(argv[0]).resolve() if argv else OUT_DEFAULT.parent / 'i1-ink', set(argv[1:]))
    out_root = Path(argv[0]).resolve() if argv else OUT_DEFAULT
    out_root.mkdir(parents=True, exist_ok=True)
    summary = []
    stopped: list = []
    for name, build in VOLUMES:
        try:
            t0 = time.perf_counter()
            res = render_volume(name, build(), out_root, print, theme)
            res['seconds'] = round(time.perf_counter() - t0, 1)   # 84-d 보고 - 권마다 걸린 시간(합성 사진 · 표지 확인 · 렌더 · 타임라인 재기 포함)
            summary.append(res)
        except (r.StopError, ComposeError, FeedbackStop) as e:      # 통과해야 하는 권이 멈추면 그대로 알린다(시험 데이터를 바꾸지 않는다)
            if isinstance(e, (ComposeError, FeedbackStop)) and not theme:
                raise                         # 지금 판 길은 지금처럼(짜기 실패 · 되받기 실패는 그대로 터진다)
            stopped.append({'name': name, 'reason': str(e)})   # H3 garden - 짜기 실패(한 면을 넘는 대화 등)도 멈춘 권으로 표에 남긴다
            if isinstance(e, GateStop):   # H3b 3절 - 멈춘 값 표(지면 · 칸 · 실제 값 · 필요 높이 · 가용 높이) - 디자이너 MAT_WORST 재감사용
                stopped[-1]['values'] = [{'n': pg['n'], 'stem': pg['stem'], **{k: f.get(k) for k in ('k', 't', 'slot', 'need', 'have', 'box', 'ox', 'oy', 'px', 'pt') if k in f}}
                                         for pg in e.audit.get('pages', []) for f in pg['findings']
                                         if f['k'] in ('overflow', 'overset', 'overlap', 'clipped', 'hidden', 'floor', 'safe', 'tiny', 'leak', 'broken-image')]
            print(f'== {name} ==\n!! 렌더가 멈췄다: {e}')
    # ③ 실패 권 - 한 면을 넘는 대화 하나로 렌더가 멈춰야 한다. 사유를 남긴다.
    name, build = FAIL_VOLUME
    sc = build()
    (out_root / name).mkdir(parents=True, exist_ok=True)
    if theme:   # H3b ⑦(R185-4) - garden은 한 면보다 긴 대화를 빼고(노트 줄) 다음 후보로 간다 - 멈추지 않는 것이 기대 결과
        comp_f = compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': theme}, NAMES, sc['corners'], MATERIALS)
        dropped = comp_f.report.get('quoteDroppedLong', 0)
        note = json.dumps([p.computed for p in comp_f.pages if p.stem == 'note'], ensure_ascii=False)
        (out_root / name / 'fail.txt').write_text(f'garden - 한 면보다 긴 대화 {dropped}편을 뺐다(렌더 계속)\n', encoding='utf-8')
        if dropped != 1 or '한 면보다 긴 대화 1편은 싣지 않았습니다' not in note:
            print(f'== {name} ==\n!! garden - 한 면보다 긴 대화를 빼지 않았거나 노트 줄이 없다 (뺀 수 {dropped})')
            return 1
        print(f'== {name} ==\ngarden - 한 면보다 긴 대화 {dropped}편을 빼고 노트 줄에 적었다(기대한 결과)')
    else:
        try:
            compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, NAMES, sc['corners'], MATERIALS)
        except ComposeError as e:
            reason = f'지면을 짤 수 없다: {e}'
            (out_root / name / 'fail.txt').write_text(reason + '\n', encoding='utf-8')
            print(f'== {name} ==\n렌더 실패(기대한 결과): {reason}')
        else:
            print(f'== {name} ==\n!! 한 면을 넘는 대화인데 렌더가 멈추지 않았다')
            return 1
    # v1.2.3(D13) - vol4는 통과 권이다. 넘침은 '타임라인 면마다 어림 >= 실제'로 본다(README §12)
    for s_ in summary:
        s_['timelineUnder'] = timeline_under(s_['timeline'])
    if theme:
        rows = ['권 | 쪽 | ' + ' | '.join(label for label, _ in GARDEN_TABLE_KINDS) + ' | 실패 길 | 되받기 남음 | 사실 | 디자인 대조 | 고른 꼴 | 쪽 짝']
        for s_ in summary:
            g = s_['garden']
            rows.append(f"{s_['name']} | {s_['pages']} | " + ' | '.join(str(g['counts'][label]) for label, _ in GARDEN_TABLE_KINDS)
                        + f" | {g['blocked']} | {g['feedbackLeft']} | {len(s_['facts'])} | {'같음' if g['designSame'] else '다름'} | {g['forms']} | {g['sides']}")
        for x in stopped:
            rows.append(f"!! {x['name']} 멈춤: {x['reason'][:300]}")
            rows += [f"   값: {json.dumps(v, ensure_ascii=False)}" for v in x.get('values', [])]
        (out_root / 'garden_stops.json').write_text(json.dumps(stopped, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        (out_root / 'garden_table.txt').write_text('\n'.join(rows) + '\n', encoding='utf-8')
        print('\n'.join(rows))
    summary = [{k: v for k, v in s.items() if k not in ('audit', 'composition')} for s in summary]
    (out_root / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    bad = [s for s in summary if s['originalClipped'] or s['originalOverset'] or s['facts'] or not s['designSame'] or s['safe'] or s['timelineUnder']]
    print('\n요약:', json.dumps([{k: v for k, v in s.items() if k != 'safe'} for s in summary], ensure_ascii=False))
    return 1 if (bad or stopped) else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
