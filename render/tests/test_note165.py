"""2.0-B 마무리(ROADMAP r164 R164-4 · R164-5 · r165 R165-1 · R165-2 · R165-4) - 발행 노트 '싣지 않은 것'은 코너마다 한 줄 ·
빈 목록은 제목째 빠짐 · 목록 수용량(Chromium 실측) · 넘치면 같은 이유 빠진 코너끼리만 묶고 그래도 넘치면 렌더 실패(줄 자르기 0).
2.0-D6(디자인 v2.1.0 묶음 6 #2 · R165-3 · R166-3 · R170-3): 수용량 7 / 8 → 재소환 사진 줄 있음 · 없음 모두 10.
합성 재료만(실제 사람 0). 수용량 시험만 브라우저를 띄운다(작업 폴더는 임시 폴더).
"""

from __future__ import annotations

import copy
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import local_volumes as lv  # noqa: E402
import render_issue as r  # noqa: E402
import outside20  # noqa: E402
from compose import ComposeError, compose_issue  # noqa: E402
from compose20 import SKIP20_LITTLE_CHAT  # noqa: E402

TEMPLATES = r.load_templates()


def comp_of(sc):
    return compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, [fx.A, fx.B], sc['corners'], sc.get('materials', lv.MATERIALS))


def note_of(comp):
    return next(p for p in comp.pages if p.stem == 'note')


# 현실 최악(R165-4 → r166 R166-2): 코너마다 최대 한 줄 · 같은 이유 빠진 코너는 묶음 · 쪽 수 줄 1.
# 2.0-C 바깥 코너는 그달에 원래 열리지 않으면 줄 0(특별 게스트 = 기념일 없는 달 · 어깨너머 = 기준선 100쌍 전 · 협찬 = 없는 달) → 현실 최악에서 0.
# 두 사람의 결 · 어림짐작 · 연애리그 셋은 성격 정보가 없으면 같은 이유로 한 줄, 있으면 어림짐작(대화가 적음) 빠짐 + 연애리그 변동 해설 줄 = 2줄이 최대.
REALISTIC_WORST = {
    '데이트 아카이브': 1, '다정한 말들': 1, '이달의 우리': 1,
    '두 사람의 결 · 어림짐작 · 연애리그': 2,
    '각자의 하루': 1, '우리 사이': 1,
    '특별 게스트(기념일 없는 달 · R166-2)': 0, '어깨너머(기준선 전 · R166-2)': 0, '협찬(없는 달)': 0,
    '쪽 수에 맞추어 줄인 것': 1,
}
# 열린 달인데 재료가 없을 때 더해지는 줄(기념일 달 승인 0 · 기준선 뒤 칸 모두 20쌍 미만) - 현실 최악 밖(이론상 최악 · 렌더 실패로 고정)
OPEN_BUT_EMPTY_EXTRA = {'특별 게스트': 1, '어깨너머': 1}


class CapacityMeasured(unittest.TestCase):
    """수용량 10줄(재소환 사진 줄 있음 / 없음 모두 - v2.1.0)을 렌더 PC Chromium으로 고정 - grid 변형 · 재료 표 9줄 · 두 목록 머리 모두 있음.
    10줄은 들어가고 11줄은 들어가지 않는지가 아니라, 10줄이 들어가는지와 남는 자리(px)를 본다 - 11줄 이상은 렌더러가 늘 멈추게 한다(수용량 상수)."""

    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        sc = dict(lv.VOLUMES)['vol9c-m20b-many']()
        comp = comp_of(sc)
        base = note_of(comp)
        assert len(base.computed['note']['materials']) == 9
        cls.fits = {}
        js = """() => { const f = document.querySelector('.note-flow').getBoundingClientRect();
          const a = document.querySelector('.ai-notice').closest('.ab').getBoundingClientRect(); return a.top - f.bottom; }"""
        with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
            work = Path(d)
            r.prepare_work(work)
            b = p.chromium.launch()
            try:
                page = b.new_context(viewport=r.VIEWPORT).new_page()
                for recalled in (True, False):
                    for n in range(8, 13):
                        spec = copy.deepcopy(base)
                        note = spec.computed['note']
                        note['recalledPhotosLine'] = '그때 그 시절 · 지난 기록에서 다시 실은 사진 3장' if recalled else ''
                        note['notUsed'] = ['데이트 아카이브 — 싣지 않은 데이트 1 · 사진 50장 · 메모 31개 · 장소 27곳'] * (n - 1)
                        note['emptyCorners'] = ['우리 사이 — 두 사람이 함께 답한 회차가 없어 싣지 않았습니다']
                        f = work / 'pages' / '_cap.html'
                        f.write_text(r.fill_page(spec, comp.theme, TEMPLATES), encoding='utf-8', newline='\n')
                        page.goto(f.as_uri(), wait_until='networkidle')
                        page.evaluate('document.fonts.ready.then(() => true)')
                        cls.fits[(recalled, n)] = page.evaluate(js)
            finally:
                b.close()

    def test_ten_lines_with_the_recalled_line(self):
        self.assertEqual(c.NOTE_LIST_MAX_LINES, 10)
        self.assertGreaterEqual(self.fits[(True, c.NOTE_LIST_MAX_LINES)], 0)   # 남는 자리(px) ≥ 0
        for n in range(8, c.NOTE_LIST_MAX_LINES):
            self.assertGreaterEqual(self.fits[(True, n)], self.fits[(True, n + 1)])

    def test_ten_lines_without_the_recalled_line(self):
        self.assertEqual(c.NOTE_LIST_MAX_LINES_NO_RECALLED, 10)
        self.assertGreaterEqual(self.fits[(False, c.NOTE_LIST_MAX_LINES_NO_RECALLED)], 0)
        # 재소환 줄이 없으면 자리가 더 남는다(같은 10줄)
        self.assertGreaterEqual(self.fits[(False, 10)], self.fits[(True, 10)])


class WorstCase(unittest.TestCase):
    def test_realistic_worst_line_count(self):
        # R166-2 - 현실 최악 8줄(2.0-C 바깥 코너는 열리지 않는 달에 줄 0). v2.1.0 수용량 10 - 재소환 사진 줄이 있어도 없어도 통과
        # (R166-3 알려진 한계 "재소환 줄 있는 호는 7줄"이 풀림)
        self.assertEqual(sum(REALISTIC_WORST.values()), 8)
        self.assertLessEqual(sum(REALISTIC_WORST.values()), c.NOTE_LIST_MAX_LINES_NO_RECALLED)
        self.assertLessEqual(sum(REALISTIC_WORST.values()), c.NOTE_LIST_MAX_LINES)

    def _worst_note(self, recalled: bool, extra: dict = None) -> dict:
        # 서로 다른 이유 8줄(같은 이유 묶음으로 줄지 않게) - 싣지 않은 것 4(옛 2 · 각자의 하루 · 우리 사이 회차) + 쪽 수 줄은 notUsed · 빠진 코너 3
        not_used = ['데이트 아카이브 — 싣지 않은 데이트 1', '다정한 말들 — 싣지 않은 대화 3개',
                    '각자의 하루 — 기록 9건 중 6건 실음', '쪽 수에 맞추어 줄인 것 — 다음 달']
        empty = ['이달의 우리 — 실을 만한 기록을 찾지 못했습니다', f'얼렁뚱땅 어림짐작 — {SKIP20_LITTLE_CHAT}',
                 '우리 사이 — 두 사람이 함께 답한 회차가 없어 싣지 않았습니다', '연애리그 — 이번 호에 싣지 못했습니다']
        for name in (extra or {}):
            empty.append({'특별 게스트': '특별 게스트 — ' + outside20.SKIP_GUEST, '어깨너머': '어깨너머 — ' + outside20.SKIP_OVER_SHOULDER}[name])
        return {'recalledPhotosLine': 'x' if recalled else '', 'notUsed': not_used, 'emptyCorners': empty}

    def test_realistic_worst_passes_with_and_without_recalled_line(self):
        for recalled in (False, True):
            note = self._worst_note(recalled)
            self.assertEqual(len(note['notUsed']) + len(note['emptyCorners']), sum(REALISTIC_WORST.values()))
            self.assertEqual(c.fit_note_lists(note), note['emptyCorners'])      # 8 ≤ 10 - 묶지 않고 그대로

    def test_open_but_empty_outside_corners_nine_and_ten_lines_pass(self):
        # 이론상 최악 - 기념일 달 승인 0 + 기준선 뒤 칸 모두 20쌍 미만이 현실 최악에 더해지면 9 · 10줄 → v2.1.0 수용량 10 안(통과)
        for recalled in (False, True):
            for extra in ({'특별 게스트': 1}, OPEN_BUT_EMPTY_EXTRA):
                note = self._worst_note(recalled, extra)
                self.assertEqual(c.fit_note_lists(note), note['emptyCorners'])

    def test_eleven_lines_group_material_reasons(self):
        # R174-3 - 11줄 → 재료 없음 이유(글자가 달라도)는 "재료가 모이지 않아 빠진 코너 — …" 한 줄로 묶여 통과(자르기 0)
        for recalled in (False, True):
            note = self._worst_note(recalled, OPEN_BUT_EMPTY_EXTRA)
            note['notUsed'] = note['notUsed'] + ['특별 게스트 — 두 사람이 고른 글 3개 중 2개 실음']
            self.assertEqual(len(note['notUsed']) + len(note['emptyCorners']), 11)
            out = c.fit_note_lists(note)
            self.assertEqual(out[0], f'{c.NOTE_MATERIAL_GROUP_HEAD} — 이달의 우리 · 얼렁뚱땅 어림짐작 · 우리 사이 · 특별 게스트 · 어깨너머')
            self.assertLessEqual(len(note['notUsed']) + len(out), c.NOTE_LIST_MAX_LINES)

    def test_eleven_lines_that_cannot_be_grouped_fail_without_cutting(self):
        # 묶을 수 없는 줄(싣지 않은 것)만으로 11줄 → 렌더 실패(자르기 0) - 코너 상태 조합에서는 나오지 않는다(test_m20s_prestart.WorstTable)
        note = {'recalledPhotosLine': 'x', 'notUsed': [f'코너{i} — 싣지 않은 것 {i}' for i in range(11)], 'emptyCorners': []}
        with self.assertRaises(ComposeError):
            c.fit_note_lists(note)

    def test_over_capacity_groups_same_reason_only_then_fails_without_cutting(self):
        same = c.SKIP20_NO_PERSONALITY
        note = {'recalledPhotosLine': 'x', 'notUsed': ['데이트 아카이브 — 싣지 않은 사진 1장'] * 7,
                'emptyCorners': [f'우리의 연애 DNA — {same}', f'얼렁뚱땅 어림짐작 — {same}', f'연애리그 — {same}', '이달의 우리 — 실을 만한 기록을 찾지 못했습니다']}
        self.assertEqual(c.fit_note_lists(note), [f'우리의 연애 DNA · 얼렁뚱땅 어림짐작 · 연애리그 — {same}', '이달의 우리 — 실을 만한 기록을 찾지 못했습니다'])
        note['notUsed'] = note['notUsed'] + ['다정한 말들 — 싣지 않은 대화 3개'] * 2   # 9 + 2 > 10
        with self.assertRaises(ComposeError):
            c.fit_note_lists(note)

    def test_within_capacity_nothing_is_grouped(self):
        same = c.SKIP20_NO_PERSONALITY
        note = {'recalledPhotosLine': '', 'notUsed': [], 'emptyCorners': [f'우리의 연애 DNA — {same}', f'얼렁뚱땅 어림짐작 — {same}']}
        self.assertEqual(c.fit_note_lists(note), note['emptyCorners'])

    def test_different_reasons_are_never_merged(self):
        self.assertEqual(c.group_same_reason(['가 — 이유1', '나 — 이유2', '다 — 이유1']), ['가 · 다 — 이유1', '나 — 이유2'])


class CornerLines(unittest.TestCase):
    def test_legacy_line_has_only_kinds_that_remain(self):
        facts = SimpleNamespace(rows=[{'key': 'dates', 'items': [{'kind': 'unpicked', 'n': 2}]},
                                      {'key': 'photos', 'items': [{'kind': 'over_cap', 'n': 1}, {'kind': 'unpicked', 'n': 48}]},
                                      {'key': 'memos', 'items': [{'kind': 'unpicked', 'n': 31}]},
                                      {'key': 'messages', 'items': [{'kind': 'unpicked', 'n': 114}]}],
                                info=[{'kind': 'omitted_places', 'n': 27}])
        self.assertEqual(c.legacy_not_used_lines(facts), ['데이트 아카이브 — 싣지 않은 데이트 2 · 사진 49장 · 메모 31개 · 장소 27곳',
                                                          '다정한 말들 — 싣지 않은 대화 114개'])

    def test_reduction_line_only_what_was_cut_in_r1585_order(self):
        self.assertEqual(c.reduction_note_line(()), [])
        self.assertEqual(c.reduction_note_line(('between_us', 'next_month', 'each_day', 'postcards')),
                         ['쪽 수에 맞추어 줄인 것 — 다음 달 · 엽서 · 각자의 하루 1면 · 우리 사이 1면'])
        self.assertEqual(c.reduction_note_line(('colophon', 'photo_break', 'photo_break')), ['쪽 수에 맞추어 줄인 것 — 사진 한 장 · 판권'])

    def test_every_local_volume_has_at_most_one_not_used_line_per_corner(self):
        for name, build in lv.VOLUMES:
            note = note_of(comp_of(build())).computed['note']
            heads = [x.split(' — ')[0] for x in note['notUsed']]
            self.assertEqual(len(heads), len(set(heads)), name)
            self.assertFalse([x for x in note['notUsed'] if '까지' in x or '들어가지 않' in x], name)   # 정책 설명 줄 0
            self.assertNotIn('모두 실었습니다', note['notUsed'], name)
            self.assertNotIn('이번 호에는 없습니다', note['emptyCorners'], name)

    def test_empty_lists_drop_with_their_titles(self):
        # R165-2 - 두 목록이 모두 비면 제목째 빠지고 빈 자리 문구 0
        art = fx.article('2026-09-12', '제목', '연남동', [fx.stop(0, '10:00', 'A', [fx.photo('a')], [fx.memo('메모')], None)], featured=True)
        comp = compose_issue(fx.ISSUE_ROW, fx.COUPLE_ROW, [fx.A, fx.B], [fx.corner_row('date_archive', fx.date_archive([art]))], None)
        spec = note_of(comp)
        self.assertEqual((spec.computed['note']['notUsed'], spec.computed['note']['emptyCorners']), ([], []))
        text = r.output_visible_text(r.fill_page(spec, comp.theme, TEMPLATES))
        for gone in ('싣지 않은 것', '빠진 코너', '모두 실었습니다', '이번 호에는 없습니다'):
            self.assertNotIn(gone, text)


class OutsideJudgement(unittest.TestCase):
    """R166-2 - "원래 열리지 않음"(행 없음 → 줄 0)과 "열린 달 재료 없음"(skipped → 한 줄)을 가르는 판정. 협찬은 늘 줄 0."""

    def test_not_open_month_has_no_line(self):
        for t in (outside20.GUEST_TYPE, outside20.OVER_SHOULDER_TYPE, outside20.SPONSORED_TYPE):
            self.assertIsNone(outside20.note_line(t, None), t)

    def test_open_month_without_material_has_one_line(self):
        row = {'status': 'skipped', 'skip_reason': 'insufficient_input'}
        self.assertEqual(outside20.note_line(outside20.GUEST_TYPE, row), '특별 게스트 — 실을 글이 없어 싣지 않았습니다')
        self.assertEqual(outside20.note_line(outside20.OVER_SHOULDER_TYPE, row), '어깨너머 — 20쌍 이상이 모인 칸이 없어 싣지 않았습니다')
        self.assertIsNone(outside20.note_line(outside20.SPONSORED_TYPE, row))

    def test_ready_has_no_line_and_failure_is_generic(self):
        self.assertIsNone(outside20.note_line(outside20.GUEST_TYPE, {'status': 'ready'}))
        self.assertEqual(outside20.note_line(outside20.GUEST_TYPE, {'status': 'failed', 'skip_reason': 'generation_failed'}),
                         '특별 게스트 — ' + c.SKIP_REASON_OTHER)

    def test_engine_and_renderer_use_the_same_sentences(self):
        src = (HERE.parent.parent / 'src' / 'engine' / 'outsideSchedule20c.ts').read_text(encoding='utf-8')
        for s_ in (outside20.SKIP_GUEST, outside20.SKIP_OVER_SHOULDER):
            self.assertIn(f"'{s_}'", src)


if __name__ == '__main__':
    unittest.main()
