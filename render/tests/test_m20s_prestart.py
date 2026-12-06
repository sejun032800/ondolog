"""2.0-S 시작 전 작은 묶음 ⑨-2(ROADMAP r174 R174-2 · R174-3) - 렌더러 쪽. 합성 재료만(실제 사람 0). 측정 시험만 브라우저를 띄운다(작업 폴더는 임시 폴더).

- R1(R174-2): 한 단보다 큰 게스트 글은 **그 글 자신을** 통째로 뺀다 - 빼기 전에 Chromium 실측에 맡긴다(어림만 넘는 글은 실림 · 거짓 실패 0).
  2면을 넘을 때는 지금처럼 늦게 답한 글부터. 노트 "특별 게스트 — 두 사람이 고른 글 n개 중 m개 실음" · m = 0이면 "n개 모두 싣지 않음"(면 0 · 쪽 수 다시).
  넓은 틀 0 · 줄바꿈 상한 0 · 자르기 0. ⑨-1 재현 조합(긴 낱말 864px · 줄바꿈 8개 · "가+줄바꿈" 3548px · m = 0 · 줄바꿈 2개 520px)을 실제 렌더 경로로.
- R2(R174-3): 빠진 코너는 빠짐 줄 하나만(옛 3코너가 빠질 때 "싣지 않은 …" 줄 0) · 10줄을 넘을 때만 묶기 - 재료 없음 이유는
  "재료가 모이지 않아 빠진 코너 — 이름 · 이름 …" 한 줄. 코너 상태 조합 전체로 최악 줄 수 표를 고정 · 묶은 줄 Chromium 남는 자리.
"""

from __future__ import annotations

import copy
import itertools
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import compose as c  # noqa: E402
import compose20 as c20  # noqa: E402
import fixtures as fx  # noqa: E402
import heights  # noqa: E402
import league20 as l20  # noqa: E402
import local_volumes as lv  # noqa: E402
import measured  # noqa: E402
import outside20 as o20  # noqa: E402
import participation20 as p20  # noqa: E402
import render_issue as r  # noqa: E402
from compose import compose_issue  # noqa: E402

TEMPLATES = r.load_templates()
NAMES = [fx.A, fx.B]


def comp_of(sc: dict):
    return compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))


def note_of(comp) -> dict:
    return next(p for p in comp.pages if p.stem == 'note').computed['note']


def guests(comp) -> list:
    return [p for p in comp.pages if p.stem == 'guest']


# ---------------------------------------------------------------------------
# R1 게스트 글
# ---------------------------------------------------------------------------

def fill(n: int, s: str) -> str:
    return (s * (n // max(1, len(s)) + 2))[:n]


HAN = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허'
LONG_WORD = fill(100, HAN[:18] + ' ')                                                         # 띄어쓰기 없는 18자 낱말 - 864px
NL = lambda k: '\n'.join([fill(100 // (k + 1) - 1, '처음 만난 날 웃던 얼굴 ')] * (k + 1))[:100]  # noqa: E731 - 답마다 줄바꿈 k개
GA_NL = fill(100, '가\n')                                                                    # "가+줄바꿈" - 3548px
# ⑨-1 재현 조합(답 3개 · 100자) - 이름: (실제로 한 단을 넘는가)
CASES = {'long-word': ([LONG_WORD] * 3, True), 'newline-8': ([NL(8)] * 3, True), 'ga-newline': ([GA_NL] * 3, True),
         'newline-2': ([NL(2)] * 3, False)}


def guest_scenario(theme: str = 'basic', n: int = 4, first: list | None = None, at: int = 0, long: bool = False) -> dict:
    """2.0-C 권 - 게스트 글 n개(`fixtures.guest_content`) · `at`번 글의 답을 `first`로."""
    sc = fx.m20c_scenario(theme, guest='long' if long else 'four')
    row = next(x for x in sc['corners'] if x['corner_type'] == 'special_guest')
    p = row['content']['payload']
    p['responses'] = p['responses'][:n]
    p['responderCount'] = n
    if first is not None:
        p['responses'][at]['answers'] = [{'text': t} for t in first]
    return sc


def shown_nicks(comp) -> list:
    return [x['nickname'] for g in guests(comp) for x in g.corner['payload']['responses']]


def guest_note(comp) -> list:
    return [x for x in note_of(comp)['notUsed'] if x.startswith('특별 게스트 —')]


def note_numbers_match(test: unittest.TestCase, comp, total: int) -> None:
    """노트 숫자 사실 대조 - n = 두 사람이 고른 글 수(저장된 content) · m = 지면에 실린 글 수 = 면의 responderCount."""
    m = len(shown_nicks(comp))
    for g in guests(comp):
        test.assertEqual(g.corner['payload']['responderCount'], m)
    line = guest_note(comp)
    if m == total:
        test.assertEqual(line, [])
    elif m == 0:
        test.assertEqual(line, [f'특별 게스트 — 두 사람이 고른 글 {total}개 모두 싣지 않음'])
    else:
        test.assertEqual(line, [f'특별 게스트 — 두 사람이 고른 글 {total}개 중 {m}개 실음'])


class GuestDropRule(unittest.TestCase):
    """브라우저 0 - 되받기가 잰 값(`measured.active`)을 넣어 지면 짜기만 본다."""

    def test_measured_oversized_card_is_dropped_alone(self):
        for at in (0, 1, 3):
            with measured.active({f'gs:{at}': 864.0}):
                comp = comp_of(guest_scenario(at=at, first=[LONG_WORD] * 3))
            want = [f'시험 친구 {i}' for i in range(1, 5) if i != at + 1]
            self.assertEqual(shown_nicks(comp), want, at)       # 그 글 자신만 · 나머지 차례 그대로
            note_numbers_match(self, comp, 4)

    def test_m_zero_no_page_note_line_and_page_count(self):
        before = comp_of(guest_scenario(n=1))
        with measured.active({'gs:0': 3548.0}):
            comp = comp_of(guest_scenario(n=1, first=[GA_NL] * 3))
        self.assertEqual(guests(comp), [])
        self.assertEqual(guest_note(comp), ['특별 게스트 — 두 사람이 고른 글 1개 모두 싣지 않음'])
        self.assertNotIn('특별 게스트', [t['title'] for t in comp.pages[1].computed['toc']])
        self.assertEqual(comp.report['pagePlan']['total'] % 4, 0)
        self.assertEqual(comp.report['pagePlan']['base'], before.report['pagePlan']['base'] - 1)   # 쪽 수 다시 계산(면 하나 빠짐)
        note_numbers_match(self, comp, 1)

    def test_estimate_over_column_alone_is_not_dropped(self):
        # 어림이 한 단을 넘어도(줄바꿈 2개 706 · 8개 · 3548) 실측 전에는 빼지 않는다 - 한 단에 혼자 놓는다
        self.assertGreater(heights.guest_card_height([NL(2)] * 3), heights.GUEST_ROOM)
        self.assertGreater(heights.guest_card_height([GA_NL] * 3), heights.GUEST_ROOM)
        for answers, _ in CASES.values():
            comp = comp_of(guest_scenario(first=answers))
            self.assertEqual(len(shown_nicks(comp)), 4)
            self.assertEqual(guest_note(comp), [])

    def test_measured_fit_keeps_a_card_the_estimate_overflows(self):
        self.assertGreater(heights.guest_card_height([NL(2)] * 3), heights.GUEST_ROOM)   # 어림 706 > 682.2
        with measured.active({'gs:0': 520.0}):
            comp = comp_of(guest_scenario(first=[NL(2)] * 3))
        self.assertEqual(len(shown_nicks(comp)), 4)
        self.assertEqual(guest_note(comp), [])

    def test_two_pages_still_drop_latest_after_the_oversized_one(self):
        with measured.active({'gs:0': 864.0}):
            comp = comp_of(guest_scenario(theme='ondol', n=10, long=True))
        shown = shown_nicks(comp)
        self.assertEqual(len(guests(comp)), 2)
        self.assertNotIn('시험 친구 1', shown)                                  # 넘친 글 자신
        self.assertEqual(shown, [f'시험 친구 {i}' for i in range(2, 2 + len(shown))])   # 그다음은 앞에서부터 · 뒤(늦게 답한) 글째 뺌
        note_numbers_match(self, comp, 10)

    def test_no_cutting(self):
        # 실린 글은 저장된 원문 그대로(답 칸 수가 질문 수보다 적은 견본은 빈 글자로 채워진다 - 지면에서 줄째 빠짐)
        stored = guest_scenario(at=1, first=[GA_NL] * 3)
        row = next(x for x in stored['corners'] if x['corner_type'] == 'special_guest')
        want = {x['nickname']: [a['text'] for a in x['answers']] for x in row['content']['payload']['responses']}
        with measured.active({'gs:1': 3548.0}):
            comp = comp_of(stored)
        for g in guests(comp):
            for x in g.corner['payload']['responses']:
                got = [a['text'] for a in x['answers']]
                self.assertEqual(got[:len(want[x['nickname']])], want[x['nickname']])


class GuestCardMeasured(unittest.TestCase):
    """⑨-1 재현 글 하나의 실제 높이(렌더 PC Chromium) - 테마 6종. 한 단(682.2px)을 넘는 글 · 넘지 않는 글(줄바꿈 2개)."""

    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        js = """() => [...document.querySelectorAll('[data-repeat="payload.responses"] > *')].map(e => e.getBoundingClientRect().height + parseFloat(getComputedStyle(e).marginBottom || '0'))"""
        cls.got = {}
        with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
            work = Path(d)
            r.prepare_work(work)
            b = p.chromium.launch()
            try:
                page = b.new_context(viewport=r.VIEWPORT).new_page()
                for theme in c.THEMES:
                    comp = comp_of(guest_scenario(theme))
                    base = guests(comp)[0]
                    for name, (answers, _) in CASES.items():
                        spec = copy.deepcopy(base)
                        one = copy.deepcopy(spec.corner['payload']['responses'][0])
                        one['answers'] = [{'text': t} for t in answers]
                        spec.corner['payload']['responses'] = [one]
                        f = work / 'pages' / '_g.html'
                        f.write_text(r.fill_page(spec, comp.theme, TEMPLATES), encoding='utf-8', newline='\n')
                        page.goto(f.as_uri(), wait_until='networkidle')
                        page.evaluate('document.fonts.ready.then(() => true)')
                        cls.got[(theme, name)] = page.evaluate(js)[0]
            finally:
                b.close()

    def test_oversized_cases_exceed_one_column_in_every_theme(self):
        for theme in c.THEMES:
            for name, (_, over) in CASES.items():
                h = self.got[(theme, name)]
                if over:
                    self.assertGreater(h, heights.GUEST_ROOM, (theme, name, h))
                else:
                    self.assertLessEqual(h, heights.GUEST_ROOM, (theme, name, h))

    def test_the_sizes_seen_in_9_1(self):
        for theme in c.THEMES:
            self.assertAlmostEqual(self.got[(theme, 'long-word')], 864, delta=2)
            self.assertAlmostEqual(self.got[(theme, 'ga-newline')], 3548, delta=2)
            self.assertAlmostEqual(self.got[(theme, 'newline-2')], 520, delta=2)


class GuestRenderPath(unittest.TestCase):
    """실제 렌더 경로(`local_volumes.render_volume` = render_issue와 같은 되받기 · 지면 검사) - 넘친 글 자신만 빠지고 렌더 통과 · 거짓 실패 꼴은 실림.
    테마: basic에서 조합 전부 + 나머지 5테마에서 긴 낱말(4편 중 첫 글). 높이가 테마마다 같은 것은 `GuestCardMeasured`가 본다."""

    @classmethod
    def setUpClass(cls):
        runs = [('basic', name, n, answers) for name, (answers, _) in CASES.items() for n in (1, 4)]
        runs += [(t, 'long-word', 4, CASES['long-word'][0]) for t in c.THEMES if t != 'basic']
        cls.got = {}
        for theme, name, n, answers in runs:
            sc = guest_scenario(theme, n=n, first=answers)
            with tempfile.TemporaryDirectory() as d:
                rep_dir = Path(d)
                lv.render_volume(f'g-{theme}-{name}-{n}', sc, rep_dir, lambda s: None)
                import json
                cj = json.loads((rep_dir / f'g-{theme}-{name}-{n}' / 'compose.json').read_text(encoding='utf-8'))
            cls.got[(theme, name, n)] = cj['report']

    def _stems(self, rep):
        return [x['stem'] for x in rep['pages']]

    def test_oversized_dropped_others_kept_render_passes(self):
        for (theme, name, n), rep in self.got.items():
            over = CASES[name][1]
            fb = rep['renderFeedback']
            if over:
                self.assertEqual(fb['dropped'], {'guestCard': 1}, (theme, name, n))
                self.assertEqual(self._stems(rep).count('guest'), 0 if n == 1 else 1, (theme, name, n))
            else:
                self.assertEqual(fb['dropped'], {}, (theme, name, n))      # 거짓 실패 꼴(줄바꿈 2개 520px)은 실림
                self.assertEqual(self._stems(rep).count('guest'), 1, (theme, name, n))
            self.assertEqual(len(rep['pages']) % 4, 0)


# ---------------------------------------------------------------------------
# R2 발행 노트 줄
# ---------------------------------------------------------------------------

def skip_legacy(sc: dict, *types: str) -> dict:
    for i, row in enumerate(sc['corners']):
        if row['corner_type'] in types:
            sc['corners'][i] = fx.corner_row(row['corner_type'], None, 'skipped', 'insufficient_input', seq=row.get('seq', 1))
    return sc


class OneLinePerCorner(unittest.TestCase):
    def test_skipped_legacy_corner_has_only_its_empty_line(self):
        for t, label in (('sweet_words', '다정한 말들'), ('date_archive', '데이트 아카이브')):
            note = note_of(comp_of(skip_legacy(fx.m20c_scenario('basic'), t)))
            self.assertEqual([x for x in note['notUsed'] if x.startswith(label + ' —')], [], t)
            self.assertEqual(len([x for x in note['emptyCorners'] if x.startswith(label + ' —')]), 1, t)
            other = '데이트 아카이브' if t == 'sweet_words' else '다정한 말들'
            self.assertTrue([x for x in note['notUsed'] if x.startswith(other + ' — 싣지 않은 ')], t)   # 실린 코너의 줄은 그대로

    def test_legacy_function_absent_argument(self):
        facts = type('F', (), {'rows': [{'key': 'photos', 'items': [{'kind': 'unpicked', 'n': 3}]}, {'key': 'messages', 'items': [{'kind': 'unpicked', 'n': 5}]}],
                               'info': []})()
        self.assertEqual(c.legacy_not_used_lines(facts), ['데이트 아카이브 — 싣지 않은 사진 3장', '다정한 말들 — 싣지 않은 대화 5개'])
        self.assertEqual(c.legacy_not_used_lines(facts, frozenset({'sweet_words'})), ['데이트 아카이브 — 싣지 않은 사진 3장'])
        self.assertEqual(c.legacy_not_used_lines(facts, frozenset({'date_archive', 'this_month'})), ['다정한 말들 — 싣지 않은 대화 5개'])

    def test_quiet_month_with_one_failure_now_renders(self):
        # ⑨-1 재현(조용한 달 + 두 사람의 결 실패 = 11줄 실패) - 코너당 한 줄로 10줄
        sc = skip_legacy(fx.m20c_scenario('basic', guest='none', over_shoulder='empty', setlog=None, interview=None), 'sweet_words', 'this_month', 'rough_guess')
        rows = sc['corners']
        lg = fx.league_content('oneWeek')
        pub = next(x for x in rows if x['corner_type'] == 'publication_note')
        pub['content']['payload']['noteMaterials']['league'] = {'weekCount': lg['weekCount'], 'chatWeekCount': lg['chatWeekCount'], 'chatApplied': False}
        rows.append(fx.corner_row('league_monthly', None, 'skipped', 'insufficient_input', seq=7))
        for i, row in enumerate(rows):
            if row['corner_type'] == 'love_dna':
                rows[i] = fx.corner_row('love_dna', None, 'failed', None, seq=4)
        note = note_of(comp_of(sc))
        self.assertEqual(len(note['notUsed']) + len(note['emptyCorners']), 10)
        self.assertFalse([x for x in note['notUsed'] if x.startswith('다정한 말들 —')])


class MaterialGrouping(unittest.TestCase):
    def test_reasons_set(self):
        self.assertEqual(c.NOTE_MATERIAL_GROUP_HEAD, '재료가 모이지 않아 빠진 코너')
        rs = c.material_reasons()
        for x in (o20.SKIP_GUEST, o20.SKIP_OVER_SHOULDER, p20.SKIP_SETLOG, p20.SKIP_INTERVIEW, c20.SKIP20_LITTLE_CHAT, l20.SKIP_LEAGUE_LITTLE_CHAT,
                  *c.SKIP_REASON_KO.values()):
            self.assertIn(x, rs)
        self.assertNotIn(c.SKIP_REASON_OTHER, rs)            # 싣지 못함(실패)은 재료 없음이 아니다
        self.assertNotIn(c20.SKIP20_NO_PERSONALITY, rs)      # 성격 정보 없음도(같은 글자끼리 따로 묶인다)

    def test_within_ten_nothing_changes(self):
        em = [f'각자의 하루 — {p20.SKIP_SETLOG}', f'우리 사이 — {p20.SKIP_INTERVIEW}']
        self.assertEqual(c.fit_note_lists({'recalledPhotosLine': '', 'notUsed': ['가'] * 8, 'emptyCorners': em}), em)

    def test_over_ten_groups_material_reasons_into_one_line(self):
        em = [f'이달의 우리 — {c.SKIP_REASON_KO[("this_month", "insufficient_input")]}', f'각자의 하루 — {p20.SKIP_SETLOG}',
              f'우리의 연애 DNA — {c.SKIP_REASON_OTHER}', f'얼렁뚱땅 어림짐작 — {c20.SKIP20_LITTLE_CHAT}', f'어깨너머 — {o20.SKIP_OVER_SHOULDER}',
              f'연애리그 — {c.SKIP_REASON_OTHER}']
        out = c.fit_note_lists({'recalledPhotosLine': 'x', 'notUsed': ['나'] * 5, 'emptyCorners': em})
        self.assertEqual(out, ['재료가 모이지 않아 빠진 코너 — 이달의 우리 · 각자의 하루 · 얼렁뚱땅 어림짐작 · 어깨너머',
                               f'우리의 연애 DNA · 연애리그 — {c.SKIP_REASON_OTHER}'])


# 코너 상태 조합 전체(⑨-1 조합과 같은 틀 · R174-3 규칙). 줄 글자는 렌더러 상수 그대로.
OTHER = c.SKIP_REASON_OTHER
INSUF = {'da': c.SKIP_REASON_KO[('date_archive', 'insufficient_input')], 'sw': c.SKIP_REASON_KO[('sweet_words', 'insufficient_input')],
         'tm': c.SKIP_REASON_KO[('this_month', 'insufficient_input')], 'sl': p20.SKIP_SETLOG, 'iv': p20.SKIP_INTERVIEW, 'gs': o20.SKIP_GUEST,
         'os': o20.SKIP_OVER_SHOULDER, 'rg': c20.SKIP20_LITTLE_CHAT, 'lg': l20.SKIP_LEAGUE_LITTLE_CHAT}
NAME = {'da': '데이트 아카이브', 'sw': '다정한 말들', 'tm': '이달의 우리', 'sl': '각자의 하루', 'iv': '우리 사이', 'gs': '특별 게스트', 'os': '어깨너머',
        'dna': c20.LABELS20['love_dna'][0], 'rg': c20.LABELS20['rough_guess'][0], 'lg': '연애리그'}
NOTUSED = {'da': '데이트 아카이브 — 싣지 않은 데이트 22 · 사진 179장 · 메모 31개 · 장소 27곳 · 구간 12곳 · 그림 3개', 'sw': '다정한 말들 — 싣지 않은 대화 1140개',
           'sl': '각자의 하루 — 기록 19건 중 6건 실음', 'iv': '우리 사이 — 13회차 중 2회차 실음', 'gs': '특별 게스트 — 두 사람이 고른 글 10개 중 8개 실음',
           'gs0': '특별 게스트 — 두 사람이 고른 글 10개 모두 싣지 않음', 'lg': '연애리그 — 변동 해설 6개 중 4개 실음'}
RED = '쪽 수에 맞추어 줄인 것 — 사진 한 장 · 판권 · 다음 달 · 엽서 · 각자의 하루 1면 · 우리 사이 1면 · 데이트 기사'
STATES = {'da_nu': (0, 1), 'sw_nu': (0, 1), 'red': (0, 1), 'da': ('ok', 'insuf', 'fail'), 'sw': ('ok', 'insuf', 'fail'), 'tm': ('ok', 'insuf', 'fail'),
          'sl': ('ok', 'nu', 'insuf', 'fail'), 'iv': ('ok', 'nu', 'insuf', 'fail'), 'gs': ('ok', 'nu', 'nu0', 'insuf', 'fail'), 'os': ('ok', 'insuf', 'fail')}
PERS = [(d, rg, lg) for d in ('ok', 'fail') for rg in ('ok', 'insuf', 'fail') for lg in ('ok', 'nu', 'insuf', 'fail')] + [('nopers',) * 3]


def note_lines(st: dict) -> tuple:
    """한 조합의 (싣지 않은 것, 빠진 코너) - compose 차례. 옛 코너 '싣지 않은' 줄은 그 코너가 실렸을 때만(R174-3)."""
    nu, em = [], []
    for k in ('da', 'sw'):
        if st[k + '_nu'] and st[k] == 'ok':
            nu.append(NOTUSED[k])
    for k in ('sl', 'iv', 'gs', 'lg'):
        if st[k] == 'nu':
            nu.append(NOTUSED[k])
        if k == 'gs' and st[k] == 'nu0':
            nu.append(NOTUSED['gs0'])
    if st['red']:
        nu.append(RED)
    for k in ('sw', 'da', 'tm', 'sl', 'iv', 'gs', 'dna', 'rg', 'os', 'lg'):
        s = st[k]
        if s == 'insuf':
            em.append(f'{NAME[k]} — {INSUF[k]}')
        elif s == 'fail':
            em.append(f'{NAME[k]} — {OTHER}')
        elif s == 'nopers':
            em.append(f'{NAME[k]} — {c20.SKIP20_NO_PERSONALITY}')
    return nu, em


def has_failure(st: dict) -> bool:
    return 'fail' in (st[k] for k in ('da', 'sw', 'tm', 'sl', 'iv', 'gs', 'os', 'dna', 'rg', 'lg'))


def all_note_states():
    keys = list(STATES)
    for vals in itertools.product(*STATES.values()):
        st = dict(zip(keys, vals))
        if all(st[k] != 'ok' for k in ('da', 'sw', 'tm')):
            continue   # compose.py - 옛 3코너가 모두 빠지면 호를 만들지 않는다(ready 코너 0)
        for d, rg, lg in PERS:
            st.update(dna=d, rg=rg, lg=lg)
            nu, em = note_lines(st)
            yield dict(st), nu, em


# R174-3 최악 줄 수 표 - (쪽 수 줄 있음, LLM 실패 포함) → (묶기 전 최악, 묶은 뒤 최악). 옛 코너 '싣지 않은' 줄이 빠진 뒤의 값
# (⑨-1 표 10 · 11 · 11 · 12 → 10 · 10 · 11 · 11). 가장 긴 묶은 줄 = 88자(옛 3코너가 모두 빠지는 호는 없어 ⑨-1의 97자보다 짧다) · 지면 두 줄(33px)
WORST_TABLE = {(0, False): (10, 10), (0, True): (10, 10), (1, False): (11, 10), (1, True): (11, 10)}
LONGEST_GROUPED = 88
GROUPED_LINE_PX = 33


class WorstTable(unittest.TestCase):
    """코너 상태 조합 전체 - 최악 줄 수 표(쪽 수 줄 × LLM 실패) · 10줄 넘는 조합 0 · 지금 규칙(fit_note_lists)이 멈추지 않음."""

    # (쪽 수 줄, LLM 실패 포함) → (묶기 전 최악, 묶은 뒤 최악)
    WANT = WORST_TABLE

    @classmethod
    def setUpClass(cls):
        cls.table = {}
        cls.longest = ''
        cls.worst = {}
        for st, nu, em in all_note_states():
            fin = c.fit_note_lists({'recalledPhotosLine': 'x', 'notUsed': nu, 'emptyCorners': em})   # 넘치면 ComposeError - 시험이 깨진다
            key = (st['red'], has_failure(st))
            raw, out = len(nu) + len(em), len(nu) + len(fin)
            a, b = cls.table.get(key, (0, 0))
            cls.table[key] = (max(a, raw), max(b, out))
            if out >= cls.worst.get(key, ([], [], 0))[2]:
                cls.worst[key] = (nu, fin, out)
            for x in fin:
                if x.startswith(c.NOTE_MATERIAL_GROUP_HEAD) and len(x) > len(cls.longest):
                    cls.longest = x

    def test_worst_table(self):
        self.assertEqual(self.table, self.WANT)

    def test_no_combination_over_ten(self):
        self.assertLessEqual(max(b for _a, b in self.table.values()), c.NOTE_LIST_MAX_LINES)

    def test_longest_grouped_line(self):
        self.assertEqual(len(self.longest), LONGEST_GROUPED)


class GroupedLineMeasured(unittest.TestCase):
    """가장 나쁜 목록(쪽 수 줄 · 실패 포함)에 가장 긴 묶은 줄을 넣어 노트 면에 들어가는지(남는 자리 ≥ 0) - 테마 6종 ·
    vol9c 노트(재료 표 9줄 · 재소환 줄). 묶은 줄이 지면에서 몇 줄로 접히는지도 잰다."""

    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        WorstTable.setUpClass()
        nu, fin, _n = WorstTable.worst[(1, True)]
        group = [x for x in fin if x.startswith(c.NOTE_MATERIAL_GROUP_HEAD)]
        fin = [WorstTable.longest if x in group[:1] else x for x in fin] if group else fin + [WorstTable.longest]
        cls.lines = (nu, fin)
        sc = dict(lv.VOLUMES)['vol9c-m20b-many']()
        js = """() => { const f = document.querySelector('.note-flow').getBoundingClientRect();
          const a = document.querySelector('.ai-notice').closest('.ab').getBoundingClientRect(); return a.top - f.bottom; }"""
        js_rows = """() => [...document.querySelectorAll('[data-repeat="@note.emptyCorners"] .li')].map(e => Math.round(e.getBoundingClientRect().height))"""
        cls.got = {}
        with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
            work = Path(d)
            r.prepare_work(work)
            b = p.chromium.launch()
            try:
                page = b.new_context(viewport=r.VIEWPORT).new_page()
                for theme in c.THEMES:
                    comp = compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': theme}, NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))
                    spec = copy.deepcopy(next(x for x in comp.pages if x.stem == 'note'))
                    note = spec.computed['note']
                    note['recalledPhotosLine'] = '그때 그 시절 · 지난 기록에서 다시 실은 사진 3장'
                    note['notUsed'], note['emptyCorners'] = list(nu), list(fin)
                    f = work / 'pages' / '_n.html'
                    f.write_text(r.fill_page(spec, comp.theme, TEMPLATES), encoding='utf-8', newline='\n')
                    page.goto(f.as_uri(), wait_until='networkidle')
                    page.evaluate('document.fonts.ready.then(() => true)')
                    cls.got[theme] = (page.evaluate(js), page.evaluate(js_rows))
            finally:
                b.close()

    def test_fits_in_every_theme(self):
        self.assertIn(WorstTable.longest, self.lines[1])
        for theme, (slack, _rows) in self.got.items():
            self.assertGreaterEqual(slack, 0, theme)

    def test_grouped_line_rows(self):
        for theme, (_slack, rows) in self.got.items():
            self.assertEqual(max(rows), GROUPED_LINE_PX, theme)   # 한 줄 16px · 두 줄 33px(⑨-1 실측)


if __name__ == '__main__':
    unittest.main()
