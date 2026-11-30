"""2.0-B 마무리(ROADMAP r164 R164-4 · R164-5 · r165 R165-1 · R165-2 · R165-4) - 발행 노트 '싣지 않은 것'은 코너마다 한 줄 ·
빈 목록은 제목째 빠짐 · 목록 수용량(Chromium 실측) · 넘치면 같은 이유 빠진 코너끼리만 묶고 그래도 넘치면 렌더 실패(줄 자르기 0).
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
from compose import ComposeError, compose_issue  # noqa: E402

TEMPLATES = r.load_templates()


def comp_of(sc):
    return compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, [fx.A, fx.B], sc['corners'], sc.get('materials', lv.MATERIALS))


def note_of(comp):
    return next(p for p in comp.pages if p.stem == 'note')


# 현실 최악(R165-4): 코너마다 최대 한 줄 · 같은 이유 빠진 코너는 묶음 · 쪽 수 줄 1 · 2.0-C 빠짐 줄(특별 게스트 1 · 어깨너머 1 · 협찬 0).
# 두 사람의 결 · 어림짐작 · 연애리그 셋은 성격 정보가 없으면 같은 이유로 한 줄, 있으면 어림짐작(대화가 적음) 빠짐 + 연애리그 변동 해설 줄 = 2줄이 최대.
REALISTIC_WORST = {
    '데이트 아카이브': 1, '다정한 말들': 1, '이달의 우리': 1,
    '두 사람의 결 · 어림짐작 · 연애리그': 2,
    '각자의 하루': 1, '우리 사이': 1,
    '특별 게스트(2.0-C)': 1, '어깨너머(2.0-C · 기준선 전까지 매호)': 1, '협찬(2.0-C)': 0,
    '쪽 수에 맞추어 줄인 것': 1,
}


class CapacityMeasured(unittest.TestCase):
    """수용량 7 / 8줄(재소환 사진 줄 있음 / 없음)을 렌더 PC Chromium으로 고정 - grid 변형 · 재료 표 9줄 · 두 목록 머리 모두 있음."""

    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        sc = dict(lv.VOLUMES)['vol9c-m20b-many']()
        comp = comp_of(sc)
        base = note_of(comp)
        assert len(base.computed['note']['materials']) == 9
        cls.fits = {}
        js = """() => { const f = document.querySelector('.note-flow').getBoundingClientRect();
          const a = document.querySelector('.ai-notice').closest('.ab').getBoundingClientRect(); return f.bottom <= a.top; }"""
        with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
            work = Path(d)
            r.prepare_work(work)
            b = p.chromium.launch()
            try:
                page = b.new_context(viewport=r.VIEWPORT).new_page()
                for recalled in (True, False):
                    for n in range(6, 11):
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

    def test_seven_lines_with_the_recalled_line(self):
        self.assertTrue(self.fits[(True, c.NOTE_LIST_MAX_LINES)])
        self.assertFalse(self.fits[(True, c.NOTE_LIST_MAX_LINES + 1)])
        self.assertEqual(c.NOTE_LIST_MAX_LINES, 7)

    def test_eight_lines_without_the_recalled_line(self):
        self.assertTrue(self.fits[(False, c.NOTE_LIST_MAX_LINES_NO_RECALLED)])
        self.assertFalse(self.fits[(False, c.NOTE_LIST_MAX_LINES_NO_RECALLED + 1)])
        self.assertEqual(c.NOTE_LIST_MAX_LINES_NO_RECALLED, 8)


class WorstCase(unittest.TestCase):
    def test_realistic_worst_line_count(self):
        # R165-4 - 현실 최악 줄 수(계산). 수용량보다 크면 이 호는 렌더 실패로 멈춘다(아래 시험) - PM 보고 대상
        self.assertEqual(sum(REALISTIC_WORST.values()), 10)
        self.assertGreater(sum(REALISTIC_WORST.values()), c.NOTE_LIST_MAX_LINES_NO_RECALLED)

    def test_over_capacity_groups_same_reason_only_then_fails_without_cutting(self):
        same = c.SKIP20_NO_PERSONALITY
        note = {'recalledPhotosLine': 'x', 'notUsed': ['데이트 아카이브 — 싣지 않은 사진 1장'] * 4,
                'emptyCorners': [f'우리의 연애 DNA — {same}', f'얼렁뚱땅 어림짐작 — {same}', f'연애리그 — {same}', '이달의 우리 — 실을 만한 기록을 찾지 못했습니다']}
        self.assertEqual(c.fit_note_lists(note), [f'우리의 연애 DNA · 얼렁뚱땅 어림짐작 · 연애리그 — {same}', '이달의 우리 — 실을 만한 기록을 찾지 못했습니다'])
        note['notUsed'] = note['notUsed'] * 2   # 8 + 2 > 7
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


if __name__ == '__main__':
    unittest.main()
