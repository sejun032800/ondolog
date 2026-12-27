"""견본 값이 남은 곳 찾기 (위임 m20-i1e ② 시험 8). 브라우저 0 - 채운 HTML에서 바로 뽑는다.

견본과 겹치는 값이 없는 세 권(`ink_other.py`)을 채워, 틀에 적힌 견본의 글자와 자리 값이 그대로 보이는 칸을 모두 찾는다.
- 값 칸(`data-slot`)과 그림(svg) 안의 글자: 그 칸이 나온 **모든 권에서** 견본과 같으면 남은 칸이다. 고정 글자여서 같은 것만 `FIXED`에 까닭과 함께 적는다.
- 고정 글자(`data-const`): 그달 값에 따라 달라질 수 있는 말(수 · 달 · 요일 · 이름)이 든 것은 `PHRASES`에 까닭과 함께 적는다. 적히지 않은 것이 나오면 떨어진다.
- 자리 값(폭 · 왼쪽 · 위 · 자르기 위치 · 그래프의 좌표): 모든 권에서 견본과 같으면 `PLACES`에 까닭이 있어야 한다.
"""

from __future__ import annotations

import collections
import re
import sys
import unittest
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

from bs4 import BeautifulSoup, Comment  # noqa: E402

import ink_other as other  # noqa: E402
import ink_page as ip  # noqa: E402
import test_i1_ink as t  # noqa: E402

LOOSE = re.compile(r'\d|(?:^|\s)(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열) |[월화수목금토일]요일|\d월|[첫둘셋넷]째|세준|서영|한강|반지|비슷')


def own(s) -> str:
    return ' '.join(str(s).split())


def owner(node):
    """글자의 주인 - ('slot' | 'const' | 'free', 요소)."""
    for e in node.parents:
        if e.name is None or e.name == 'body':
            break
        if e.has_attr('data-const'):
            return 'const', e
        if e.has_attr('data-slot'):
            return 'slot', e
        if e.has_attr('data-sid'):
            return 'free', e
    return 'free', None


def texts(soup) -> set:
    out = set()
    for n in soup.body.find_all(string=True):
        x = own(n)
        if x and not isinstance(n, Comment) and n.parent.name not in ('style', 'script'):
            out.add((owner(n)[0], x))
    return out


STYLE = re.compile(r'(?:^|;)\s*((?:width|height|left|top|bottom|right|--l|object-position|background-position)\s*:\s*[^;]*%[^;]*)')


def places(soup) -> set:
    out = set()
    for e in soup.body.find_all(True):
        if e.name == 'img' or not e.find_parent('svg'):
            for a in STYLE.findall(e.get('style') or ''):
                if '100%' not in a and a.replace(' ', '') not in ('left:50%', 'top:50%'):
                    out.add((e.name, own(a)))
        elif e.name in ('polyline', 'path', 'polygon', 'circle', 'line', 'rect'):
            keys = ('points', 'd', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'x', 'y', 'width', 'height')
            out.add((e.name, ' '.join(own(e.get(k)) for k in keys if e.get(k))))
    return out


@lru_cache(maxsize=1)
def filled() -> tuple:
    """[(권, stem, 채운 soup)] - 사진의 자르기 위치도 견본에 없는 값으로 저장한 배치를 쓴다."""
    out = []
    for name, sc in other.volumes():
        first = t.ink(sc, other.ISSUE_ROW, other.COUPLE_ROW, other.NAMES)
        stored = {s['slot']: {'photo': s['photo'], 'label': '', 'x': 13.7, 'y': 81.3} for s in first.placement}
        with t.placing.active(t.placing.Book(stored=stored)):
            comp = t.ink(sc, other.ISSUE_ROW, other.COUPLE_ROW, other.NAMES)
        out += [(name, p.stem, BeautifulSoup(ip.fill_page(p, t.T), 'html.parser')) for p in comp.pages]
    return tuple(out)


@lru_cache(maxsize=None)
def sample(stem: str):
    return BeautifulSoup((ip.INK_PAGES_DIR / f'{stem}.html').read_text(encoding='utf-8'), 'html.parser')


def always(pick) -> dict:
    """{stem: 그 지면이 나온 모든 쪽에서 견본과 같은 것}."""
    by = collections.defaultdict(list)
    for _name, stem, soup in filled():
        by[stem].append(pick(soup))
    return {stem: set.intersection(*got) & pick(sample(stem)) for stem, got in by.items()}


# 고정 글자여서 견본과 같은 값 칸 - (지면, 글자, 까닭). 지면 · 글자는 정규식(처음부터 끝까지)
FIXED = (
    ('contents', r'0[234]', '늘 같은 쪽 - 차례 2쪽 · 발행 노트 3쪽 · 첫 코너 4쪽'),
    ('contents', r'다음 달|두 사람의 결|발행 노트|부록|어림짐작|연애리그|우리 사이|이달의 우리|정오|특별 게스트|함께한 하루|협찬', '코너 이름'),
    ('contents', r'이 호는 무엇으로 만들어졌나 · 재료', '발행 노트의 고정 설명'),
    ('note', r'03', '늘 같은 쪽'),
    ('note', r'1|2', '실제로 센 값 - 데이트 1편 · 엽서 2장(지면의 자리가 하나 · 둘뿐)'),
    ('note', r'·|각자의 하루|게스트 글|대화|대화가 오간 주|데이트|메모|부록 사진|사진|성격 정보|우리 사이 답|개|건|명|번|장|주|관측|달력|엽서|인용', '표의 항목 이름 · 단위 · 앞말'),
    ('da-opener', r'01|04|ARTICLE 01', '첫 정류장의 번호 · 늘 같은 쪽 · 첫 데이트의 번호'),
    ('da-(stops|night|close)', r'DATE ARCHIVE — 함께한 하루 · ARTICLE 01', '첫 데이트의 머리글'),
    ('tm-.*', r'(THIS MONTH, US — 이달의 우리 · )?STORY 0\d( · 0\d)?', '소기사의 차례 번호'),
    ('setlog-.*', r'[1-4]', '기록의 차례 번호'),
    ('interview', r'0[1-4]|[1-4]회차|●|AI|질문들\.', '질문 · 회차의 차례 번호 · 표식 · 제목의 고정 글자'),
    ('guest-.*', r'0[1-3]', '질문의 차례 번호'),
    ('guest-open', r'주변인들에게 .*', '고정 설명'),
    ('dna-(match|traits|hearts)', r'0[1-5]', '항목의 차례 번호'),
    ('dna-traits', r'0|50|100', '그래프의 눈금(늘 0 ~ 100)'),
    ('dna-hearts', r'100|친밀|열정|헌신', '그래프의 바깥 눈금 · 축 이름'),
    ('rough-guess', r'0[1-3] .*', '항목 번호와 고정 이름'),
    ('rough-guess', r'대화에서 센 값|성격으로 어림한 값|연애 속 찰나의 반응을 어림해 보았습니다\.', '범례 · 고정 설명'),
    ('rough-guess-measured', r'0[4-7] .*|대화에서 센 값', '항목 번호와 고정 이름 · 범례'),
    ('league-cards', r'PUS|EMP|ATT|DEF|TAC|REA', '능력치 이름'),
    ('league-report', r'0[12]', '구역의 차례 번호'),
    ('over-stats', r'[월화수목금토일]|0[1-5]|쌍의 기록을 한데 모았습니다', '요일 축 · 항목의 차례 번호 · 고정 설명'),
    ('appendix-calendar', r'\d{1,2}|●|—|다음 달,|APPENDIX — 부록', '달력의 날짜 1 ~ 31 · 표식 · 머리글(달력의 자리는 `test_calendar`가 본다)'),
    ('back', r'[0-9]', '호의 연도 · 달을 이루는 숫자 하나씩(2028.06)'),
    ('back', r'(펴낸 곳|사진|서체|계산의 판) · .*|Saira Semi Condensed · Cormorant Garamond', '판권의 고정 줄(계산의 판은 저장된 판 이름)'),
)
# 고정 글자 가운데 수 · 달 · 요일 · 이름이 든 말 - 그달 값에 따라 달라지지 않는 까닭
PHRASES = (
    ('appendix-postcards', r'엽서 크기 184 × 100mm', '지면의 실제 크기'),
    ('break-love', r'.*', '사랑 에세이 지면의 고정 글(화요일 = 그림 속 이야기)'),
    ('colophon-errata', r'두 사람이 직접 쓴 .*|정오는 지난 호에서 .*|한 권에', '정오를 다루는 방침'),
    ('da-close', r'이날을 다시 이야기할 세 물음', '물음이 셋일 때만 틀 그대로 - 하나 · 둘이면 렌더러가 바꾼다(`ClosingTitle`)'),
    ('dna-.*', r'.*두 사람.*|다섯 가지 성향.*|대화에서 보는 것은 두 가지뿐입니다\.|.*0–100|/ 100|100 기준|다섯 문항을 .*|빅5 .*|세 가지 마음', '성격 검사 다섯 문항 · 다섯 축 · 세 마음 · 0 ~ 100은 계산의 꼴이라 달마다 같다'),
    ('dna-hearts', r'두 값의 차이가 10 이하면 닮은 점', '닮은 점을 가르는 상수(R178)'),
    ('guest-open', r'지인들은 두 사람이 .*', '고정 설명'),
    ('league-cards', r'OVR은 .*|게임 속 .*', '고정 설명 · 능력치의 범위'),
    ('league-report', r'23시–2시에 .*|두 사람이 .*', '늦은 밤의 시간대(계산의 상수) · 고정 설명'),
    ('over-opener', r'.*', '고정 설명 · 100쌍과 20쌍은 여는 기준(상수)'),
    ('over-stats', r'\d\d–\d\d|(대화|사진) · 100 기준|.*다른 두 사람들은|이달 각자의 하루를 한 번 이상 .*', '시간대 칸의 이름 · 고정 설명'),
    ('rough-guess', r'두 사람의 성격 검사를 .*', '고정 설명'),
    ('rough-guess-measured', r'04 답장 간격 · 분|— 늘 밝힙니다.*|— 차이가 10%p .*|두 사람이 보낸 이모지를 .*|비슷함', '항목 이름 · 쓰는 법의 상수'),
    ('sponsored', r'이 지면은 협찬입니다\. .*', '협찬 고지'),
    ('sponsored-more', r'협찬 — 위 열 곳은 .*', '두 면이 열 곳을 채웠을 때만 틀 그대로(`SponsorWords`)'),
    ('sweet-words', r'이번 달의 대화에서 두 사람이 나눈', '고정 설명'),
)
# 견본과 같은 자리 값 - 그달 값으로 그리는 것이 아닌 그림
PLACES = (
    ('cover-photo|back', 'rect', r'\d+ 46 \d+ 340', '바코드 장식'),
    ('cover-photo', 'path|rect', r'M128\.69.*|(0|110) 0 \d+ 297', '제호의 글자 윤곽 · 그것을 자르는 틀'),
    ('break-love', 'img', r'.*', '늘 같은 그림(`love-oil.jpg`)'),
    ('interview', 'circle', r'-170 178 230', '바탕의 큰 원'),
    ('guest-.*', 'path', r'M.*', '손으로 그은 선 · 동그라미의 꼴(값 자리는 이름표와 함께 움직인다)'),
    ('dna-hearts', 'polygon|circle', r'55\.00,.*|(90|120) 243 32', '세모 그래프의 눈금 틀 · 애착의 두 원'),
    ('rough-guess(-measured)?', 'line|circle', r'\d+ \d+ \d+ \d+|12 12 11', '모눈 · 시계의 테두리'),
    ('league-cards', 'polygon', r'29\.00,.*', '육각형 눈금'),
    ('sponsored-more', 'circle|path|rect', r'.*', '시험 권이 일부러 쓰는 견본 도형(`icon: template`). 보통 협찬은 `few`의 34쪽이 본다'),
    ('appendix-postcards', 'circle|path', r'.*', '가위 그림'),
)


def reasoned(table: tuple, stem: str, *rest: str) -> bool:
    return any(re.fullmatch(row[0], stem) and all(re.fullmatch(pat, x, re.S) for pat, x in zip(row[1:-1], rest)) for row in table)


class Leftover(unittest.TestCase):
    def test_volumes_share_nothing_by_accident(self):
        """세 권이 지면 꼴을 고루 쓴다."""
        stems = {stem for _n, stem, _s in filled()}
        self.assertEqual({p.stem for p in ip.INK_PAGES_DIR.glob('*.html')} - stems, set())
        self.assertTrue({'chat-pending', 'chat', 'long'} <= {v for _n, sc in other.volumes() for p in t.ink(sc, other.ISSUE_ROW, other.COUPLE_ROW, other.NAMES).pages for v in p.computed['_variants']})

    def test_no_sample_text_in_value_cells(self):
        left = [(stem, x) for stem, got in always(texts).items() for kind, x in sorted(got) if kind != 'const' and not reasoned(FIXED, stem, x)]
        self.assertEqual(left, [])

    def test_fixed_phrases_do_not_depend_on_the_month(self):
        seen = {(stem, x) for _n, stem, soup in filled() for kind, x in texts(soup) & texts(sample(stem)) if kind == 'const' and LOOSE.search(x)}
        self.assertEqual(sorted((stem, x) for stem, x in seen if not reasoned(PHRASES, stem, x)), [])

    def test_no_sample_place_values(self):
        left = [(stem, k, x) for stem, got in always(places).items() for k, x in sorted(got) if not reasoned(PLACES, stem, k, x)]
        self.assertEqual(left, [])

    def test_no_sample_names_anywhere(self):
        for name, stem, soup in filled():
            body = soup.body.get_text(' ')
            for word in ('세준', '서영', '한강', '12월', 'DEC', '넷째 주'):
                self.assertNotIn(word, body, (name, stem))

    def test_no_empty_item_keeps_its_title(self):
        """값이 없는 항목은 제목 · 설명 · 배지 · 폭 0인 막대까지 빠진다."""
        for name, stem, soup in filled():
            for e in soup.body.find_all('div'):
                self.assertNotRegex(e.get('style') or '', r'(^|;)\s*width:\s*0(\.0)?%', (name, stem)) if name != '적은 권' or stem != 'league-report' else None
        few = {stem: soup.body.get_text(' ') for n, stem, soup in filled() if n == '적은 권'}
        self.assertNotIn('한발 먼저 물러서는 쪽', few['rough-guess'])
        self.assertNotIn('이달의 어림짐작', few['rough-guess'])
        for gone in ('답장 간격', '답장 속도', '이모지'):
            self.assertNotIn(gone, few['rough-guess-measured'].replace('두 사람이 보낸 이모지', ''))


if __name__ == '__main__':
    unittest.main()
