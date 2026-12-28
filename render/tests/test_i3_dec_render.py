"""12월 재현의 렌더 명령(I3) - 지면의 글자를 적는 일 · 놓이지 못한 사진 · 시작하지 않는 경우. 실제 사진 0 · 네트워크 0."""
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

sys.dont_write_bytecode = True
sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]

import final_measure_render as m  # noqa: E402
import ink_placement as pl  # noqa: E402

PAGE = """<html><body><div data-slot="@da.lead" data-sid="p04.007"><span data-slot=".aiMark">AI</span> 두 사람은 <b>여섯</b> 곳을 들렀습니다.</div>
<p data-const="1" data-sid="p04.001">WHEN</p><div data-repeat="@note.notUsed"><div>각자의 하루 — 기록 9건 중 7건 실음</div><div>우리 사이 — 4회차 중 2회차 실음</div></div>
<div data-repeat="@x"><div><span data-slot=".seq">1</span></div></div><svg data-sid="p25.001"><text>0</text><text>W1</text></svg>
<img src="../photos/p04-fit-1.jpg"><img src="../photos/sponsor-ring.png"><svg><image href="../photos/s3.jpg"/></svg><style>.a{}</style></body></html>"""


class PageFacts(unittest.TestCase):
    def test_cells_photos_and_marks(self):
        p = m.page_facts([('04-da-opener.html', PAGE)])[0]
        self.assertEqual((p['n'], p['stem']), (4, 'da-opener'))
        self.assertEqual(p['photos'], ['p04', 's3'])   # 협찬 그림은 두 사람의 사진이 아니다
        self.assertEqual([(c[0], c[2], c[3]) for c in p['cells']], [
            ('@da.lead', '두 사람은 여섯 곳을 들렀습니다.', False), ('.aiMark', 'AI', False), ('', 'WHEN', True),
            ('@note.notUsed', '각자의 하루 — 기록 9건 중 7건 실음', False), ('@note.notUsed', '우리 사이 — 4회차 중 2회차 실음', False),
            ('.seq', '1', False), ('', '0 W1', False)])

    def test_words_that_belong_to_this_issue(self):
        said = [f'1쪽에 틀의 견본 글자가 남았다 ({w})' for w in ('DEC.', '1ST ', '서영 5분')]
        self.assertEqual(m.left_words(said, 1), said[2:])
        self.assertEqual(m.left_words(said, 2), said[1:])   # 둘째 호의 1ST는 견본이 남은 것이다

    def test_sample_texts_cover_every_slot(self):
        s = m.sample_texts()
        for key in ('테마 제목', '이달의 우리 여는 글', '맺음', '데이트 제목', '데이트 여는 글', '캡션', '셋째 물음', '기사 1 왼쪽', '기사 1 오른쪽', '기사 2 왼쪽', '기사 2 오른쪽', '기사 3 왼쪽', '기사 4 왼쪽'):
            self.assertTrue(s[key], key)
        self.assertEqual(len(s['짧은 이름']), 7)
        self.assertNotIn('AI', s['데이트 여는 글'])


class LeftOut(unittest.TestCase):
    def test_small_photo_is_named_with_what_was_measured(self):
        view = None
        box = pl.COVER_BOX

        class Seen:
            memo = {('c/i/p15.jpg', 'cover', box, 'R', 2): 'size', ('c/i/p15.jpg', 'da-stop', box, 'R', 0): 'crop', ('c/i/p99.jpg', 'cover', box, 'R', 2): 'size'}
            seen = {'c/i/p15.jpg': (864, 1152, view, 9.0)}
        self.assertEqual(m.left_out(Seen, {'p15': 'p15.jpg'}), [{'file': 'p15.jpg', 'slot': 'cover', 'why': '크기가 모자람', 'value': '864×1152px · 그 자리에서 66dpi'}])


class Refuses(unittest.TestCase):
    def go(self, state, folders):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp) / 'round-1'
            base.mkdir()
            if state is not None:
                (base / 'state.json').write_text(json.dumps(state), encoding='utf-8')
                (base / 'result.json').write_text('{}', encoding='utf-8')
            out = io.TextIOWrapper(io.BytesIO(), encoding='utf-8')
            with redirect_stdout(out):
                code = m.main_dec(1, [Path(tmp) / f for f in folders], Path(tmp), Path(tmp))
            out.seek(0)
            return code, out.read()

    def test_no_round_unfinished_round_and_no_folder(self):
        self.assertEqual(self.go(None, ['.'])[0], 2)
        code, said = self.go({'status': 'stopped', 'stop': '이달의 우리에서 멈춤'}, ['.'])
        self.assertEqual(code, 2)
        self.assertIn('이달의 우리에서 멈춤', said)
        code, said = self.go({'status': 'done'}, ['.', 'none'])
        self.assertEqual(code, 2)
        self.assertIn('사진 폴더가 없다', said)

    def test_photo_is_found_in_either_folder_by_file_name(self):
        with tempfile.TemporaryDirectory() as tmp:
            a, b = Path(tmp) / 'a', Path(tmp) / 'b'
            a.mkdir()
            b.mkdir()
            (b / 'calendar-cafe.jpg').write_bytes(b'x')
            get = m.photo_reader([a, b], {'p01': 'calendar-cafe.jpg'})
            self.assertEqual(get('couple/issue/p01.jpg'), b'x')
            self.assertIsNone(get('couple/issue/p02.jpg'))


if __name__ == '__main__':
    unittest.main()
