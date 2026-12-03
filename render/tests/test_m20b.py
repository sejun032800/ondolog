"""2.0-B (위임 m20-b ⓪ 0-2 0-3 · ⑤) - 부속 제 행 읽기(옛 모양 · 새 모양 같은 출력) · 각자의 하루 · 우리 사이 지면 · F4 · 줄이는 순서 ⑤ ⑥ ·
정오 · 개수 · 순위 낱말 0 · 발행 노트 재료 줄 · 빠짐 줄. 합성 재료만(실제 사람 0 · 브라우저 0).
"""

from __future__ import annotations

import copy
import re
import sys
import unittest
from unittest import mock
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import fixtures as fx  # noqa: E402
import heights  # noqa: E402
import local_volumes as lv  # noqa: E402
import measured  # noqa: E402
import participation20 as p20b  # noqa: E402
import render_feedback as rf  # noqa: E402
import render_issue as r  # noqa: E402
from compose import ComposeError, compose_issue  # noqa: E402
from compose20 import LABELS20  # noqa: E402
import page_plan  # noqa: E402
from page_plan import plan_pages  # noqa: E402

NAMES = [fx.A, fx.B]
ROOT = HERE.parent.parent
TEMPLATES = r.load_templates()


def comp_of(sc):
    return compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))


def filled(comp):
    return [r.fill_page(p, comp.theme, TEMPLATES) for p in comp.pages]


def pages(comp, stem):
    return [p for p in comp.pages if p.stem == stem]


def to_new_shape(sc):
    sc = copy.deepcopy(sc)
    app = next(c for c in sc['corners'] if c['corner_type'] == 'appendix')
    pl = app['content']['payload']
    for t, key in (('photo_break', 'photoBreaks'), ('next_month', 'nextMonth'), ('colophon', 'colophon'), ('publication_note', 'noteMaterials')):
        sc['corners'].append({**copy.deepcopy(app), 'corner_type': t, 'content': {**app['content'], 'payload': {key: pl.pop(key)}}})
    return sc


class SupplementRows(unittest.TestCase):
    """0-2 / M2 - 부속을 제 행으로 옮겨도(새 모양) 옛 모양(부록 행 안)과 지면 HTML이 바이트까지 같다."""

    def test_old_and_new_shape_fill_the_same_html(self):
        for kw in ({}, {'theme': 'ondol', 'photo_breaks': 0, 'dna': False, 'rough': False}, {'league': 'prior4'}, {'theme': 'night', 'league': 'oneWeek'}):
            old = fx.m20_scenario(**kw)
            self.assertEqual(filled(comp_of(old)), filled(comp_of(to_new_shape(old))), kw)

    def test_old_shape_still_reads_when_rows_are_missing(self):
        old = fx.m20_scenario()
        comp = comp_of(old)
        self.assertTrue(pages(comp, 'colophon') and pages(comp, 'next'))
        self.assertNotIn('participation', comp.report)


class SetlogPage(unittest.TestCase):
    def test_two_columns_overlap_line_and_original_text_in_the_view(self):
        comp = comp_of(fx.m20b_scenario('basic', setlog='both', interview=None))
        (spec,) = pages(comp, 'setlog')
        cols = spec.corner['payload']['columns']
        self.assertEqual([c['name'] for c in cols], [fx.A, fx.B])
        self.assertEqual([e['text'] for c in cols for e in c['entries']], fx.SETLOG_TEXTS[:6])   # 원문 그대로
        self.assertEqual(spec.computed['setlog']['overlapLine'], f'같은 시간대 · 08:20 {fx.A} · 08:20 {fx.B}')
        self.assertEqual(spec.computed['_required'], fx.SETLOG_TEXTS[:6])
        html = r.fill_page(spec, comp.theme, TEMPLATES)
        self.assertIn('9월 17일 목요일', r.output_visible_text(html))
        self.assertNotIn('data-variant="one"', html)

    def test_v201_columns_repeat_prints_each_persons_entries(self):
        # v2.0.1(묶음 5.1 · R163-2): `two` · `one` 열 묶음에 `data-repeat="payload.columns"` - 열마다 그 사람의 이름 · 조각 원문이 실린다(누락 0)
        tpl = (ROOT / 'render' / 'issue' / 'pages' / 'setlog.html').read_text(encoding='utf-8')
        self.assertEqual(tpl.count('data-repeat="payload.columns"'), 2)
        for kind in ('both', 'one', 'many'):
            comp = comp_of(fx.m20b_scenario('basic', setlog=kind, interview=None))
            for spec in pages(comp, 'setlog'):
                html = r.fill_page(spec, comp.theme, TEMPLATES)
                visible = r.output_visible_text(html)
                self.assertEqual(p20b.missing_required('setlog', visible, spec.computed['_required']), [], kind)
                cols = spec.corner['payload']['columns']
                self.assertEqual(html.count('class="cl"'), len(cols), kind)
                self.assertEqual(html.count('class="en"'), sum(len(c['entries']) for c in cols), kind)   # 견본 조각 0
                for c in cols:
                    self.assertIn(c['name'], visible)

    def test_v201_one_variant_holds_three_entries_per_page(self):
        # v2.0.1 `one` 사진 168px - 한쪽만이어도 한 면 3조각 · 한 열 6조각 = 2면(두 변형 같은 규칙)
        self.assertEqual(heights.setlog_entry_height('가', True), heights.setlog_entry_height('가', False))
        self.assertLessEqual(3 * heights.setlog_entry_height('가', True), heights.SETLOG_ROOM)
        self.assertGreater(4 * heights.setlog_entry_height('가', True), heights.SETLOG_ROOM)
        sc = fx.m20b_scenario('basic', setlog='one', interview=None)
        sl = next(c for c in sc['corners'] if c['corner_type'] == 'offline_setlog')
        col = sl['content']['payload']['columns'][0]
        col['entries'] = [fx._sl_entry(30 + i, t, fx.SETLOG_TEXTS[i]) for i, t in enumerate(['08:00', '10:00', '12:00', '14:00', '16:00', '18:00'])]
        comp = comp_of(sc)
        got = [len(s.corner['payload']['columns'][0]['entries']) for s in pages(comp, 'setlog')]
        self.assertEqual(got, [3, 3])

    def test_one_side_is_variant_one(self):
        comp = comp_of(fx.m20b_scenario('basic', setlog='one', interview=None))
        (spec,) = pages(comp, 'setlog')
        html = r.fill_page(spec, comp.theme, TEMPLATES)
        self.assertIn('data-variant="one"', html)
        self.assertEqual(html.count('class="cl"'), 1)
        self.assertEqual(spec.computed['setlog']['overlapLine'], '')

    def test_many_entries_spill_to_second_page_evenly_and_note_counts(self):
        comp = comp_of(fx.m20b_scenario('basic', setlog='many', interview=None))
        sl = pages(comp, 'setlog')
        self.assertEqual(len(sl), 2)
        self.assertEqual(comp.report['participation']['setlogShown'] + comp.report['participation']['setlogDropped'], 9)
        self.assertTrue(sl[0].computed['setlog']['overlapLine'].startswith('같은 시간대'))
        self.assertEqual(sl[1].computed['setlog']['overlapLine'], '')   # 같은 시간대 줄은 첫 면에만
        note = pages(comp, 'note')[0].computed['note']
        shown = comp.report['participation']['setlogShown']
        self.assertIn(f'각자의 하루 — 기록 9건 중 {shown}건 실음', note['notUsed'])   # R164-4 코너마다 한 줄(n = 엔진 집계 · m = 지면)
        self.assertFalse([x for x in note['notUsed'] if x.startswith('각자의 하루 조각')])
        row = next(x for x in note['materials'] if x['label'] == '각자의 하루')
        self.assertEqual(row, {'label': '각자의 하루', 'collected': '9개 · 3일', 'used': f"조각 {comp.report['participation']['setlogShown']}개"})
        # 지면에서 줄일 때도 처음 · 마지막은 남는다(엔진 evenPick과 같은 규칙)
        a_times = [e['time'] for s in sl for e in s.corner['payload']['columns'][0]['entries']]
        self.assertEqual(a_times[0], '07:40')
        self.assertEqual(a_times[-1], '22:10')

    def test_even_pick_matches_engine_cases(self):
        # `__tests__/engine/m20bEngines.test.ts`의 같은 입력 · 같은 결과
        self.assertEqual(p20b.even_pick(list(range(9)), 3), [0, 4, 8])
        self.assertEqual(p20b.even_pick([0, 1, 2], 6), [0, 1, 2])
        hours = [8 + i for i in range(9)]
        self.assertEqual([hours[i] for i in p20b.even_pick(hours, 6)], [8, 10, 11, 13, 14, 16])

    def test_feedback_keys_per_column(self):
        comp = comp_of(fx.m20b_scenario('basic', setlog='both', interview=None))
        groups = rf._items(pages(comp, 'setlog')[0])
        self.assertEqual([g[0] for g in groups], ['setlogA', 'setlogB'])
        self.assertEqual(groups[0][2], ['sl:0:0', 'sl:0:1', 'sl:0:2'])
        self.assertEqual(measured.kind_of('sl:1:0'), 'setlogEntry')
        # 잰 높이가 크면(되받기) 다음 면으로 - 2면 안에서
        with measured.active({'sl:0:0': 400, 'sl:0:1': 400}):
            comp2 = comp_of(fx.m20b_scenario('basic', setlog='both', interview=None))
        self.assertEqual(len(pages(comp2, 'setlog')), 2)


class InterviewPage(unittest.TestCase):
    def test_pairs_answer_with_partner_guess_and_no_judgement(self):
        comp = comp_of(fx.m20b_scenario('basic', setlog=None, interview=2, questions=4))
        specs = pages(comp, 'interview')
        q = specs[0].corner['payload']['rounds'][0]['questions'][0]
        # 저장: A가 짐작한 B = '여름' · B가 짐작한 A = '가을' → 지면: A의 답 아래 "B의 짐작 — 가을"
        self.assertEqual([(a['name'], a['partnerName'], a['predictedByPartner']) for a in q['answers']], [(fx.A, fx.B, '가을'), (fx.B, fx.A, '여름')])
        q2 = specs[0].corner['payload']['rounds'][0]['questions'][1]
        self.assertEqual((q2['answers'][1]['partnerName'], q2['answers'][1]['predictedByPartner']), ('', ''))   # A가 짐작하지 않은 문항 → B 칸의 짐작 줄째 빠짐
        texts = [r.output_visible_text(r.fill_page(s, comp.theme, TEMPLATES)) for s in specs]
        joined = ' '.join(texts)
        for w in p20b.JUDGEMENT_OUTPUT_WORDS:
            self.assertNotIn(w, joined)
        self.assertNotRegex(joined, r'[○×✓✗]')

    def test_three_question_rounds_print_every_answer(self):
        comp = comp_of(fx.m20b_scenario('basic', setlog=None, interview=2, questions=3))
        for spec in pages(comp, 'interview'):
            visible = r.output_visible_text(r.fill_page(spec, comp.theme, TEMPLATES))
            self.assertEqual(p20b.missing_required('interview', visible, spec.computed['_required']), [])
            self.assertNotIn('의 짐작 의 짐작', visible)

    def test_v201_q4_basis_prints_in_any_position_and_fixed_questions_drop_the_line(self):
        # v2.0.1: 근거 칸은 틀 문항(첫 `.q`)에 있다 - Q4가 몇째 문항이든 근거가 실리고, 고정 풀 문항은 값이 비어 줄째 빠진다
        for refs in ([('q1', 'q2', 'q3', 'q4')], [('q4', 'q1')], [('q2', 'q4')]):
            comp = comp_of(fx.m20b_scenario('basic', setlog=None, interview=1, refs_by_round=refs))
            spec = pages(comp, 'interview')[0]
            html = r.fill_page(spec, comp.theme, TEMPLATES)
            visible = r.output_visible_text(html)
            self.assertEqual(p20b.missing_required('interview', visible, spec.computed['_required']), [], refs)
            self.assertEqual(visible.count('9월 19일 성수동 기록'), 1, refs)
            self.assertEqual(visible.count('AI 질문 · 그 주의 일에서'), 1, refs)   # 근거 줄은 Q4 하나만 - 풀 문항은 줄째 빠짐
            self.assertNotIn('9월 셋째 주 첫 캠핑', visible)                      # 틀 견본 근거 0

    def test_v201_f4_height_adds_basis_only_when_present(self):
        plain = heights.interview_question_height('가', [('가', '가')])
        self.assertEqual(heights.interview_question_height('가', [('가', '가')], None), plain)
        self.assertEqual(heights.interview_question_height('가', [('가', '가')], ''), plain)
        with_b = heights.interview_question_height('가', [('가', '가')], '9월 19일 성수동 기록')
        self.assertEqual(with_b, heights.ceil_px(heights.INTERVIEW['blockBase'] + heights.INTERVIEW['basis']['withBasis']))
        self.assertGreater(with_b, plain)
        self.assertEqual(heights.INTERVIEW['basis']['withoutBasis'], 0)

    def test_overflow_drops_later_rounds_whole_and_notes(self):
        comp = comp_of(fx.m20b_scenario('basic', setlog=None, interview=3))
        self.assertEqual(len(pages(comp, 'interview')), 2)
        note = pages(comp, 'note')[0].computed['note']
        self.assertIn('우리 사이 — 3회차 중 2회차 실음', note['notUsed'])   # R164-4 · R163-6
        self.assertFalse([x for x in note['notUsed'] if x.startswith('우리 사이 ') and '주차' in x])   # 회차마다 한 줄 0
        printed = [rd['label'] for s in pages(comp, 'interview') for rd in s.corner['payload']['rounds']]
        self.assertNotIn('9월 3주차', printed)
        self.assertEqual(printed[0], '8월 4주차')   # 앞 회차부터(시작일 순)
        row = next(x for x in note['materials'] if x['label'] == '우리 사이 회차')
        self.assertEqual(row, {'label': '우리 사이 회차', 'collected': '4회 중 3회 열림', 'used': '3회차 중 2회차 실음'})   # R163-6

    def test_note_used_names_rounds_printed_out_of_available(self):
        # R163-6: 빠진 회차가 있을 때만 "n회차 중 m회차 실음" - 없으면 "m회차 실음" · 인터뷰 페이지가 없으면 0
        class _Iv:
            def __init__(self, printed, dropped):
                self.printed, self.dropped_rounds = printed, dropped
        self.assertEqual(p20b.interview_used(_Iv(2, ['9월 3주차'])), '3회차 중 2회차 실음')
        self.assertEqual(p20b.interview_used(_Iv(1, ['9월 2주차', '9월 3주차'])), '3회차 중 1회차 실음')
        self.assertEqual(p20b.interview_used(_Iv(3, [])), '3회차 실음')
        self.assertEqual(p20b.interview_used(None), '0회차 실음')

    def test_output_check_ignores_originals_but_catches_template_or_ai_words(self):
        self.assertEqual(p20b.output_violations('interview', '우리 사이 정답은 없지 가을', ['정답은 없지']), [])
        self.assertEqual(p20b.output_violations('interview', '두 사람이 맞혔습니다', []), ['맞혔'])
        self.assertIn('다음 호에서', ' '.join(p20b.output_violations('setlog', '다음 호에서 만나요', [])))

    def test_build_pages_stops_on_missing_originals(self):
        # 원문 누락 검사는 그대로 둔다 - 열 반복이 없는 틀(v2.0.0 결함 모양)을 주면 여전히 멈춘다
        import tempfile
        comp = comp_of(fx.m20b_scenario('basic', setlog='both', interview=None))
        broken = {**TEMPLATES, 'setlog': TEMPLATES['setlog'].replace(' data-repeat="payload.columns"', '')}
        with tempfile.TemporaryDirectory() as d:
            work = Path(d)
            r.prepare_work(work)
            with self.assertRaises(r.StopError) as cm:
                r.build_pages(comp, broken, work, fx.ISSUE_ROW, lambda dest: fx.png(4, 4))
        self.assertIn('원문 · 근거', str(cm.exception))
        self.assertNotIn(fx.SETLOG_TEXTS[0], str(cm.exception))   # 원문은 오류 문장에 쓰지 않는다

    def test_runtime_stop_when_ai_question_has_judgement_word(self):
        sc = fx.m20b_scenario('basic', setlog=None, interview=1, questions=4)
        iv = next(c for c in sc['corners'] if c['corner_type'] == 'couple_interview')
        iv['content']['payload']['rounds'][0]['questions'][3]['text'] = '누가 정답을 맞혔을까요?'
        comp = comp_of(sc)
        spec = pages(comp, 'interview')[0]
        html = r.fill_page(spec, comp.theme, TEMPLATES)
        self.assertTrue(p20b.output_violations('interview', r.output_visible_text(html), spec.computed['_originals']))


class SkipAndNote(unittest.TestCase):
    def test_both_absent_skip_lines_and_no_pages(self):
        comp = comp_of(fx.m20b_scenario('ondol', setlog=None, interview=None))
        self.assertEqual(pages(comp, 'setlog') + pages(comp, 'interview'), [])
        empty = pages(comp, 'note')[0].computed['note']['emptyCorners']
        self.assertIn('각자의 하루 — 이번 달에는 기록이 없어 싣지 않았습니다', empty)
        self.assertIn('우리 사이 — 두 사람이 함께 답한 회차가 없어 싣지 않았습니다', empty)
        self.assertFalse(any('셋로그' in x or '인터뷰' in x for x in empty))   # 내부 이름은 지면에 쓰지 않는다

    def test_toc_order_and_titles(self):
        comp = comp_of(fx.m20b_scenario('basic'))
        titles = [t['title'] for t in comp.report['toc']]
        self.assertEqual(titles[3:6], ['각자의 하루', '우리 사이', '우리의 연애 DNA'])
        stems = [p.stem for p in comp.pages]
        self.assertLess(stems.index('setlog'), stems.index('interview'))
        self.assertLess(stems.index('interview'), stems.index('dna-figure'))
        ts = (ROOT / 'src' / 'types' / 'corners' / 'cornerTitles.ts').read_text(encoding='utf-8')
        for key in ('offline_setlog', 'couple_interview'):
            name, title = LABELS20[key]
            self.assertRegex(ts, rf"{key}: \{{ cornerName: '{name}', pageTitle: '{title}' \}}")
            self.assertRegex(title, r'^[가-힣 ]{1,7}$')

    def test_local_volume_facts_hold(self):
        for name, build in lv.VOLUMES:
            if 'm20b' not in name:
                continue
            sc = build()
            comp = comp_of(sc)
            self.assertEqual(lv.facts_check(comp, filled(comp)), [], name)


class PagePlan56(unittest.TestCase):
    def test_plan_reduces_each_day_then_between_us(self):
        p = plan_pages(40, 0, 1, 1, colophon_split_ok=False, each_day_pages=2, between_us_pages=2)
        self.assertEqual((p.total, p.over, p.each_day_pages, p.between_us_pages), (36, 0, 1, 1))
        self.assertEqual(p.reductions, ('next_month', 'postcards', 'each_day', 'between_us'))
        p = plan_pages(41, 0, 1, 1, colophon_split_ok=False, each_day_pages=2, between_us_pages=2)
        self.assertEqual(p.over, 1)

    def test_over36_volume_uses_one_page_variants(self):
        comp = comp_of(fx.m20b_over36_scenario())
        self.assertEqual(len(comp.pages) - 0, 36 + 0)
        self.assertEqual(comp.report['pagePlan']['reductions'], ['next_month', 'postcards', 'each_day', 'between_us'])
        self.assertEqual(len(pages(comp, 'setlog')), 1)
        self.assertEqual(len(pages(comp, 'interview')), 1)
        for col in pages(comp, 'setlog')[0].corner['payload']['columns']:
            self.assertLessEqual(len(col['entries']), p20b.ONE_PAGE_MAX_PER_COLUMN)
        # ⑥ 앞 문항부터 - 첫 회차 첫 문항이 실린다
        first = pages(comp, 'interview')[0].corner['payload']['rounds'][0]
        self.assertEqual((first['label'], first['questions'][0]['text']), ('8월 4주차', fx.IV_QUESTIONS[0]))
        not_used = pages(comp, 'note')[0].computed['note']['notUsed']
        self.assertIn('쪽 수에 맞추어 줄인 것 — 다음 달 · 엽서 · 각자의 하루 1면 · 우리 사이 1면', not_used)   # R164-4 실제로 줄인 것만 · R158-5 순서
        self.assertIn('우리 사이 — 6회차 중 1회차 실음', not_used)
        self.assertFalse([x for x in not_used if '문항' in x])

    def test_one_more_page_goes_to_date_articles_then_fails(self):
        # R171-4 - ⑥까지 다 써도 넘치는 한 면은 ⑦ 데이트 기사(재료 적은 것부터)로 · 그래도 넘으면 ⑧ 실패
        comp = comp_of(fx.m20b_over36_scenario(extra_articles=16))
        self.assertEqual(len(comp.pages), 36)
        self.assertEqual(comp.report['pagePlan']['reductions'][-1], 'date_articles')
        self.assertIn('쪽 수에 맞추어 줄인 것 — 다음 달 · 엽서 · 각자의 하루 1면 · 우리 사이 1면 · 데이트 기사', pages(comp, 'note')[0].computed['note']['notUsed'])
        with mock.patch.object(page_plan, 'BODY_PAGE_CAP', 10):   # 고정 면만으로도 넘침
            with self.assertRaises(ComposeError):
                comp_of(fx.m20b_over36_scenario(extra_articles=16))


if __name__ == '__main__':
    unittest.main()
