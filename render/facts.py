"""호의 사실 - 지면에 찍히는 모든 수치와 목록을 **한 곳에서 한 번** 계산한다 (위임: 55-3b, ROADMAP R50-2 · R50-3 · R50-4).

네트워크·파일을 모른다. 입력은 이미 읽어 온 코너 content와 타임라인 분할 결과(실린 구간 · 못 실은 구간)이고, 출력은 `IssueFacts`다.
오프너 · 목차 · 발행 노트 · 타임라인 라벨 · 기사 칸 · 경로 지면이 **모두 이 값을 읽는다.** 지면 쪽에 따로 세는 코드를 두지 않는다.

규칙 (R50-2)
  - 이번 기간 데이트(모은 양) · 실은 기사(이번 기간) · 재소환 기사는 **따로** 센다. 재소환 기사의 사진 · 메모 · 장소는 이번 기간 수치에 섞지 않는다.
  - 발행 노트의 각 줄은 `모은 양 - 실제 게재 = 싣지 않은 것의 합`이 맞는다. 맞지 않으면(게재가 모은 양보다 크다) `FactsError` - 거짓 숫자를 찍지 않는다.
  - 이름 없는 경유지는 빈 줄이 아니라 `UNNAMED_PLACE`로 싣고 센다 (R50-3). 재소환 장소는 이번 달 경로에서 뺀다.
  - AI 캡션 수는 **지면에 실린 수**만 센다 (R50-4).
  - 재소환 기사로 실린 사진은 이번 기간 게재에 섞지 않고 따로 센다 (R51-2) - `이번 기간 게재 + 재소환 = 지면에 실린 사진 전체`.
  - 이달의 우리 리드의 숫자 칸은 생성 콘텐츠가 준 `count`가 아니라 여기서 계산한다 (R51-4, `IssueFacts.signal`). 지역 칸은 그 지역에서 보낸 날(데이트) 수이고 라벨도 여기서 만든다 (R52-2).

없는 값을 만들지 않는다 - 입력에 없는 것은 세지 않는다. 이 파일의 숫자 상수(`PHOTOS_PER_STOP` 등)는 `compose.py`가 문서에서 가져온 값과 같은 것이다(출처는 compose 쪽에 적었다).
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field
from typing import Any, Optional

sys.dont_write_bytecode = True

from heights import ARTICLE_STOPS_CAPACITY, article_stop_height, photo_caption_fits  # noqa: E402
import measured  # noqa: E402  (88-b 렌더 되받기 - 그린 결과로 잰 높이)

UNNAMED_PLACE = '이름을 남기지 않은 곳'   # R50-3
PHOTOS_PER_STOP = 3                       # CORNER_LAYOUT §3-1 "4 이상은 상위 3장만"
ARTICLE_PHOTOS = 3                        # README §9-② `@da.articlePhotos` 상위 3장
REGION_DAYS_SUFFIX = '에서 보낸 날'            # R52-2 - 이달의 우리 지역 칸의 라벨 `{지역}에서 보낸 날`
PLACES_CAP = 8                            # 장소 목록 상한 - README 쓸기 검사가 통과를 확인한 최대 항목 수


class FactsError(ValueError):
    """호의 사실이 서로 맞지 않는다 - 예: 발행 노트 한 줄의 게재 수가 모은 양보다 크다. 고치지 않고 알린다."""


# ---------------------------------------------------------------------------
# 작은 도구 (compose.py 가 가져다 쓴다)
# ---------------------------------------------------------------------------

def as_list(v: Any) -> list:
    return v if isinstance(v, list) else []


def as_dict(v: Any) -> dict:
    return v if isinstance(v, dict) else {}


def is_blank(v: Any) -> bool:
    return v is None or (isinstance(v, str) and v.strip() == '') or (isinstance(v, (list, dict)) and len(v) == 0)


def ymd_dot(value: Any) -> str:
    """`2026-08-19`(또는 ISO 시각) -> `2026.08.19`. 모양이 아니면 빈 값."""
    if isinstance(value, str):
        m = re.match(r'^(\d{4})-(\d{2})-(\d{2})', value)
        if m:
            return f'{m.group(1)}.{m.group(2)}.{m.group(3)}'
    return ''


def mmdd_dot(value: Any) -> str:
    s = ymd_dot(value)
    return s[5:] if s else ''


def memo_notes(stop: dict) -> list:
    """지면에 놓을 수 있는 메모 - 글이 있는 메모만. 그림 메모는 이 지면에 놓지 못한다."""
    return [n for n in as_list(stop.get('userNotes'))
            if isinstance(n, dict) and n.get('type', 'memo') == 'memo' and not is_blank(n.get('text'))]


def valid_photos(stop: dict) -> list:
    return [p for p in as_list(stop.get('photos')) if isinstance(p, dict) and isinstance(p.get('path'), str)]


def shown_photos_of_stop(stop: dict) -> list:
    return valid_photos(stop)[:PHOTOS_PER_STOP]


def stop_photo_counts(stop: dict) -> tuple:
    """(실린 수, 전체 수) - 한 구간의 사진. 타임라인 라벨 `사진 3 / 4`의 원천이다 (기사의 `그날 남은 사진 5장 중 3장`과 같은 규칙)."""
    return len(shown_photos_of_stop(stop)), len(valid_photos(stop))


def ratio_label(shown: int, total: int) -> str:
    """`3 / 4`(일부만 실림) 또는 `3`(전부 실림)."""
    return f'{shown} / {total}' if shown < total else str(shown)


def place_label(stop: dict) -> str:
    """경유지 이름 - 이름을 남기지 않았으면 `UNNAMED_PLACE`(R50-3)."""
    name = stop.get('placeName')
    return name if isinstance(name, str) and name.strip() else UNNAMED_PLACE


def first_photo_path(article: dict) -> Optional[str]:
    """첫 구간의 첫 사진(74-h5 전 히어로 규칙 R48-3 ①). 이제는 `hero_photo_path`가 히어로를 정하고, 이 값은 대체 규칙이 쓰였는지 세는 데만 쓴다."""
    stops = as_list(article.get('stops'))
    if stops and isinstance(stops[0], dict):
        photos = as_list(stops[0].get('photos'))
        if photos and isinstance(photos[0], dict) and isinstance(photos[0].get('path'), str):
            return photos[0]['path']
    return None


def hero_stop_index(article: dict) -> Optional[int]:
    """기사 히어로가 나오는 구간의 자리(R84-1) - 구간을 순서대로 보다가 사진이 있는 첫 구간. 사진이 하나도 없으면 None.

    순서는 content의 구간 순서(seq) 그대로다. 앱이 seq를 도착 시각(날짜 포함) 순으로 매기고(`src/services/dateRecordApi.ts` `resequenceStops`),
    생성도 seq로 정렬해 싣는다. 구간 시각(`time`, `HH:mm`)으로 다시 줄 세우지 않는다 - 자정을 넘긴 데이트에서 순서가 뒤집힌다. 시각이 없는 구간도 같은 규칙이다.
    """
    for i, stop in enumerate(as_list(article.get('stops'))):
        if isinstance(stop, dict) and valid_photos(stop):
            return i
    return None


def hero_photo_path(article: dict) -> Optional[str]:
    """기사 히어로(R84-1) = 사진이 있는 첫 구간의 첫 사진 = 그 데이트 안 가장 이른 사진. 대표 기사 오프너 사진(`first_photo_any`)과 같은 사슬이다."""
    i = hero_stop_index(article)
    return None if i is None else valid_photos(as_list(article.get('stops'))[i])[0]['path']


def has_photo(article: dict) -> bool:
    return hero_stop_index(article) is not None


def first_photo_any(article: dict) -> Optional[str]:
    """README §10 `@da.openerPhoto` - 기사의 **전체 stop**을 순서대로 편 뒤 첫 사진(§3-1 폴백). 하나도 없으면 None -> `type-only`."""
    for stop in as_list(article.get('stops')):
        for photo in as_list(as_dict(stop).get('photos')):
            if isinstance(photo, dict) and isinstance(photo.get('path'), str):
                return photo['path']
    return None


def _caption_of(stop: dict) -> str:
    """구간의 AI 캡션 - 그 구간에 글 있는 메모가 있으면 빈 값(메모와 AI 캡션은 함께 싣지 않는다, README §5)."""
    c = stop.get('aiCaption')
    return c.strip() if (not memo_notes(stop) and isinstance(c, str) and c.strip()) else ''


def article_photo_view(article: dict) -> tuple:
    """README v1.2.3 §10 ① · §9-② `@da.articlePhotos` - 그 기사의 사진을 구간 순서대로 편 뒤 상위 3장과, 칸에 들어가지 않아 싣지 않은 메모 수.

    캡션 칸은 사진마다 하나다. **그 사진이 속한 구간의 첫 사진**에만 그 구간의 첫 메모(원문 · 쓴 사람 이름) 또는 메모가 없으면 그 구간의 AI 캡션.
    다른 구간의 메모를 끌어오지 않는다(D4). 메모는 사진 아래 칸(README §12 `article.photoCaption`)에 들어가는지 미리 재고,
    넘으면 싣지 않는다 - 원문을 자르지 않는다(D5). 그 메모는 발행 노트 '싣지 않은 것'에 적힌다(`build_facts`).
    항목: path · caption · authorName · aiCaption. 반환: (항목 목록, 칸에 들어가지 않은 메모 수).
    """
    out = []
    for stop in as_list(article.get('stops')):
        if not isinstance(stop, dict):
            continue
        memos = memo_notes(stop)
        caption = _caption_of(stop)
        for k, photo in enumerate(valid_photos(stop)):
            item = {'path': photo['path'], 'caption': '', 'authorName': '', 'aiCaption': '', '_memo': None,
                    '_fbKey': f'ph:{measured.article_key(article)}:{len(out)}'}   # 88-b 되받기 열쇠(지면에 그리지 않는 칸)
            if k == 0 and memos:
                item['_memo'] = memos[0]
            elif k == 0 and caption:
                item['aiCaption'] = caption
            out.append(item)
    out = out[:ARTICLE_PHOTOS]
    overflow = 0
    for item in out:
        memo = item.pop('_memo')
        if memo is None:
            continue
        # 88-b: 그린 결과 칸에 들어가지 않았던 메모는 기존 길(D5)로 - 싣지 않고 발행 노트에(옮길 수 없는 칸 · 원문을 자르지 않는다)
        if photo_caption_fits(memo['text'], len(out)) and not measured.unfit(item['_fbKey']):
            item['caption'] = memo['text']
            author = memo.get('authorName')
            item['authorName'] = author if isinstance(author, str) else ''
        else:
            overflow += 1
    return out, overflow


def article_photos(article: dict) -> list:
    """`article_photo_view`의 항목 목록 - 지면이 받는 `@da.articlePhotos`."""
    return article_photo_view(article)[0]


def article_stops_view(article: dict) -> tuple:
    """README v1.2.3 `@da.articleStops` - 사진이 0인 기사(`hero-none`)의 구간 목록과 싣지 못한 구간 (D2).

    항목: time(`14:20`) · placeName · userNotes(글 있는 메모, 원문 그대로) · aiCaption(메모가 없을 때만).
    §12 `article.stopsCapacity`에 들어가는 데까지 **구간 순서대로** 싣는다. 하나라도 들어가지 않으면 그 뒤 구간은 모두 싣지 않는다(순서를 건너뛰지 않는다).
    반환: (실린 구간 보기 목록, 싣지 못한 원본 구간 목록).
    """
    shown, dropped, used = [], [], 0.0
    akey = measured.article_key(article)
    for n_s, s in enumerate(as_list(article.get('stops'))):
        if not isinstance(s, dict):
            continue
        memos = memo_notes(s)
        caption = _caption_of(s)
        if dropped:
            dropped.append(s)
            continue
        place = place_label(s)   # 84-d2(R138-4) - 이름 없는 경유지도 줄을 빼지 않고 UNNAMED_PLACE로 싣는다(README v1.2.3 §10 ① 확정). 높이도 그 글자로 잰다
        key = f'as:{akey}:{n_s}'
        h = measured.bump(key, article_stop_height(memos[0]['text'] if memos else None, caption, place))   # 88-b 되받기
        if used + h > ARTICLE_STOPS_CAPACITY:
            dropped.append(s)
            continue
        used += h
        shown.append({'time': hhmm_of(s.get('time')), 'placeName': place, 'userNotes': memos,
                      'aiCaption': caption or None, '_fbKey': key})
    return shown, dropped


def hhmm_of(value: Any) -> Any:
    """시각 표기(README §11 ③) `14:20` - compose.hhmm과 같은 규칙. 모양이 아니면 있는 그대로."""
    if isinstance(value, str):
        m = re.match(r'^\s*(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*$', value) or re.match(r'^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})', value)
        if m and int(m.group(1)) < 24 and int(m.group(2)) < 60:
            return f'{int(m.group(1)):02d}:{m.group(2)}'
    return value


def caption_memo_count(articles: list) -> int:
    """기사들의 사진 아래에 실린 유저 메모 수."""
    return sum(1 for a in articles for p in article_photos(a) if p['caption'])


def this_month_photo(evidence: list) -> str:
    """README v1.2.3 §11 ② - 이달의 우리 소기사의 사진 = evidence 중 `type: 'photo'`인 **첫 항목의 `photoPath`**. 없으면 빈 값(남는 사진으로 채우지 않는다)."""
    for ev in as_list(evidence):
        if isinstance(ev, dict) and ev.get('type') == 'photo' and isinstance(ev.get('photoPath'), str) and ev['photoPath'].strip():
            return ev['photoPath']
    return ''


def _distinct(paths: list) -> list:
    return list(dict.fromkeys(p for p in paths if p))


# ---------------------------------------------------------------------------
# 결과
# ---------------------------------------------------------------------------

@dataclass
class ArticleFacts:
    index: int
    recalled: bool
    featured: bool
    date_on: str
    stop_count: int
    region: str                  # 기사의 지역(`region`) - 없으면 빈 글자
    place_names: list            # 전체 경유지 이름 - 이름 없는 곳은 UNNAMED_PLACE
    route: str                   # `A → B → C`
    photos_total: int
    photos_shown_paths: list     # 이 기사로 지면에 실린 사진(경로, 중복 없음)
    memos_total: int             # 글 있는 메모
    memos_shown: int
    ai_captions_shown: int       # 지면에 실린 AI 캡션 (R50-4)
    timeline_photos_shown: int = 0   # 대표 기사만 - 타임라인에 실린 구간들의 사진
    caption_overflow_memos: int = 0  # 대표가 아닌 기사 - 사진 아래 칸에 들어가지 않아 싣지 않은 메모 (v1.2.3 D5)
    dropped_stops: int = 0           # 대표가 아닌 글만 있는 기사(hero-none) - 한 면에 들어가지 않아 싣지 않은 구간 (v1.2.3 D2)
    dropped_stop_memos: int = 0      # 그 구간들의 글 있는 메모

    @property
    def photos_shown(self) -> int:
        return len(self.photos_shown_paths)


@dataclass
class IssueFacts:
    articles: list                         # [ArticleFacts] - 기사 순서
    featured: int
    period_dates: int                      # 이번 기간 데이트 (모은 양) - 오프너가 읽는다
    period_dates_source: str               # 'materials' | 'summary.dateCount' | 'articles'
    articles_period: int                   # 실은 기사 (이번 기간)
    articles_recalled: int                 # 재소환 기사 (따로)
    recalled_days: set                     # 재소환 기사의 dateOn
    places: list                           # 이번 달 경로 목록(재소환 제외, 이름 없는 곳 포함, 상한 전) [{'date','placeName'}]
    place_count: int
    regions: list
    region_count: int
    photos_shown_period: list              # 이번 기간 기사로 실린 사진(경로)
    memos_shown_period: int
    chat_used: int
    this_month_articles: int
    photos_shown_recalled: list = field(default_factory=list)   # 재소환 기사로 실린 사진(경로) - 이번 기간 게재와 겹치지 않는다 (R51-2). 이달의 우리 소기사 사진 중 재소환 기사의 것도 여기
    this_month_photos: list = field(default_factory=list)       # 이달의 우리 소기사에 실린 사진(경로, 중복 없음) - 근거가 사진인 소기사만 (v1.2.3 D6 · R44-9)
    photos_shown_issue_period: list = field(default_factory=list)   # 호 전체에 실린 이번 기간 사진 = 데이트 아카이브 기사 + 이달의 우리 소기사(재소환 제외). 발행 노트 '실제 게재'
    rows: list = field(default_factory=list)   # 발행 노트 표 - [{'key','collected','used','items','residual'}]
    info: list = field(default_factory=list)   # 줄에 묶이지 않는 안내 - [{'kind','n'}]
    dropped_stops: int = 0

    def article(self, index: int) -> ArticleFacts:
        return self.articles[index]

    def signal(self, kind: Any, value: Any) -> Optional[tuple]:
        """이달의 우리 리드의 숫자 칸 하나 - 생성 콘텐츠가 신호(`kind` · `value`)만 고르고 **숫자와 라벨은 여기서 만든다** (R51-4 · R52-2). `(숫자, 라벨)` 또는 None.

        정의 (장소 신호 `kind == 'place'`만), **이번 기간(재소환 제외) 기사들 중**
          - `value`가 기사의 지역(`region`)과 같으면 **그 지역 데이트(날) 수** - 데이트 단위 지역 속성으로 센다(경유지 이름으로 세지 않는다). 라벨 `"{지역}에서 보낸 날"`,
          - 아니면 `value`가 경유지 이름과 같은 경유지의 수 - 라벨은 그 이름 그대로(장소 칸의 정의는 그대로다).
        기록에서 셀 수 없는 신호(`keyword` · `activity`, 이번 기간 기록에 없는 지역 · 장소)는 None - 호출부가 그 칸을 보이지 않는다(없는 숫자를 만들지 않는다).
        """
        if kind != 'place' or not isinstance(value, str) or not value.strip():
            return None
        name = value.strip()
        period = [f for f in self.articles if not f.recalled]
        days_in_region = len([f for f in period if f.region == name])
        if days_in_region:
            return days_in_region, f'{name}{REGION_DAYS_SUFFIX}'
        by_name = sum(f.place_names.count(name) for f in period)
        return (by_name, name) if by_name > 0 else None

    def signal_count(self, kind: Any, value: Any) -> Optional[int]:
        found = self.signal(kind, value)
        return found[0] if found else None

    def signal_label(self, kind: Any, value: Any) -> Optional[str]:
        found = self.signal(kind, value)
        return found[1] if found else None

    @property
    def lead(self) -> ArticleFacts:
        return self.articles[self.featured]   # 데이트 아카이브가 없으면(articles 비어 있음) 부르지 않는다

    def to_report(self) -> dict:
        return {
            'periodDates': self.period_dates, 'periodDatesSource': self.period_dates_source,
            'articlesPeriod': self.articles_period, 'articlesRecalled': self.articles_recalled,
            'placeCount': self.place_count, 'regionCount': self.region_count,
            'photosShownPeriod': len(self.photos_shown_period), 'photosShownRecalled': len(self.photos_shown_recalled),
            'photosShownIssuePeriod': len(self.photos_shown_issue_period), 'thisMonthPhotos': len(self.this_month_photos),
            'memosShownPeriod': self.memos_shown_period,
            'chatUsed': self.chat_used,
            'noteRows': [{'key': r['key'], 'collected': r['collected'], 'used': r['used'],
                          'notUsed': sum(i['n'] for i in r['items']) + r['residual'], 'balanced': True} for r in self.rows],
        }


# ---------------------------------------------------------------------------
# 계산
# ---------------------------------------------------------------------------

def build_facts(*, articles: list, fi: int, kept_stops: list, dropped_stops: list, materials: Optional[dict] = None,
                summary: Optional[dict] = None, sweet_payload: Optional[dict] = None, this_month_payload: Optional[dict] = None) -> IssueFacts:
    """호의 사실을 계산한다. `kept_stops` / `dropped_stops`는 대표 기사 타임라인에 실린 구간 / 실리지 못한 구간(`compose.split_timeline`의 결과)이다."""
    mats = materials or {}
    summary = as_dict(summary)
    afs: list = []
    for i, a in enumerate(articles):
        stops = [s for s in as_list(a.get('stops')) if isinstance(s, dict)]
        names = [place_label(s) for s in stops]
        photos_total = sum(len(valid_photos(s)) for s in stops)
        memos_total = sum(len(memo_notes(s)) for s in stops)
        timeline_shown = 0
        overflow = dropped_n = dropped_memos = 0
        if i == fi:
            opener = first_photo_any(a)
            kept_paths = [p['path'] for s in kept_stops for p in shown_photos_of_stop(s)]
            shown_paths = _distinct(([opener] if opener else []) + kept_paths)
            memos_shown = sum(1 for s in kept_stops if memo_notes(s))
            ai_shown = sum(1 for s in kept_stops if not is_blank(s.get('aiCaption')))
            timeline_shown = len(kept_paths)
        else:
            if has_photo(a):                 # hero-photo - 사진 캡션 칸의 메모 / AI 캡션(라벨 줄) (v1.2.3 D4)
                a_photos, overflow = article_photo_view(a)
                hero = hero_photo_path(a)
                shown_paths = _distinct(([hero] if hero else []) + [p['path'] for p in a_photos])
                memos_shown = sum(1 for p in a_photos if p['caption'])
                ai_shown = sum(1 for p in a_photos if p['aiCaption'])
            else:                            # hero-none - 구간 목록이 메모 · AI 캡션을 싣는다 (v1.2.3 D2 · D3)
                shown_v, dropped_v = article_stops_view(a)
                shown_paths = []
                memos_shown = sum(1 for v in shown_v if v['userNotes'])
                ai_shown = sum(1 for v in shown_v if v['aiCaption'])
                dropped_n, dropped_memos = len(dropped_v), sum(len(memo_notes(x)) for x in dropped_v)
        afs.append(ArticleFacts(
            index=i, recalled=a.get('recalled') is True, featured=(i == fi), date_on=str(a.get('dateOn') or ''),
            stop_count=len(stops), region=(a.get('region').strip() if isinstance(a.get('region'), str) else ''), place_names=names, route=' → '.join(names),
            photos_total=photos_total, photos_shown_paths=shown_paths, memos_total=memos_total, memos_shown=memos_shown,
            ai_captions_shown=ai_shown, timeline_photos_shown=timeline_shown,
            caption_overflow_memos=overflow, dropped_stops=dropped_n, dropped_stop_memos=dropped_memos))

    period = [f for f in afs if not f.recalled]
    recalled = [f for f in afs if f.recalled]
    lead = afs[fi] if afs else None      # 데이트 아카이브가 없으면 None - 기사에서 오는 줄은 게재 0이다
    lead_in_period = lead is not None and not lead.recalled

    # 이번 기간 데이트 (R50-2) - 모은 양이 있으면 그것, 없으면 코너의 요약 수, 그것도 없으면 이번 기간 기사 수
    collected_dates = mats.get('dates')
    if isinstance(collected_dates, int) and not isinstance(collected_dates, bool) and collected_dates > 0:
        period_dates, source = collected_dates, 'materials'
    elif isinstance(summary.get('dateCount'), int) and not isinstance(summary.get('dateCount'), bool):
        period_dates, source = summary['dateCount'], 'summary.dateCount'
    else:
        period_dates, source = len(period), 'articles'

    # 이번 달 경로 (R50-3) - 재소환 장소는 뺀다, 이름 없는 곳은 싣고 센다
    places = []
    for f in period:
        date = mmdd_dot(f.date_on)
        # H3b(R184-5 ③) - 'region' = 그 데이트 기사의 지역(garden 장소 도식이 지역별로 묶는다 · 지금 판 틀은 읽지 않음)
        places.extend({'date': date, 'placeName': n, 'region': f.region} for n in f.place_names)
    regions = [r for r in as_list(summary.get('regions')) if isinstance(r, str) and r.strip()]
    region_count = summary.get('regionCount') if isinstance(summary.get('regionCount'), int) else len(regions)

    shown_period = _distinct([p for f in period for p in f.photos_shown_paths])
    # 이달의 우리 소기사 사진(v1.2.3 D6) - 재소환 기사의 사진이면 재소환 줄로, 아니면 이번 기간으로 센다(호 전체 게재 = 이번 기간 + 재소환, R51-2)
    tm_photos = _distinct([this_month_photo(as_dict(a).get('evidence')) for a in as_list(as_dict(this_month_payload).get('articles'))])
    recalled_all = {p['path'] for f in recalled for s in as_list(articles[f.index].get('stops')) if isinstance(s, dict) for p in valid_photos(s)}
    shown_issue_period = _distinct(shown_period + [p for p in tm_photos if p not in recalled_all])
    shown_recalled = [p for p in _distinct([p for f in recalled for p in f.photos_shown_paths] + [p for p in tm_photos if p in recalled_all])
                      if p not in set(shown_issue_period)]
    memos_shown_period = sum(f.memos_shown for f in period)

    sw = as_dict(sweet_payload)
    chat_used = sum(len(as_list(as_dict(m).get('turns'))) for m in as_list(sw.get('main'))) + len(as_list(sw.get('sub')))
    tm = as_dict(this_month_payload)
    tm_articles = as_list(tm.get('articles'))

    facts = IssueFacts(
        articles=afs, featured=fi, period_dates=period_dates, period_dates_source=source,
        articles_period=len(period), articles_recalled=len(recalled), recalled_days={f.date_on for f in recalled},
        places=places, place_count=len(places), regions=regions, region_count=region_count,
        photos_shown_period=shown_period, photos_shown_recalled=shown_recalled, memos_shown_period=memos_shown_period, chat_used=chat_used,
        this_month_photos=tm_photos, photos_shown_issue_period=shown_issue_period,
        this_month_articles=len(tm_articles), dropped_stops=len(dropped_stops) if lead_in_period else 0)

    # --- 발행 노트 표 (R50-2) - 줄마다 모은 양 - 실제 게재 = 싣지 않은 것의 합
    others = [f for f in period if not f.featured]

    def row(key: str, used: int, items: list) -> Optional[dict]:
        collected = mats.get(key)
        if not (isinstance(collected, int) and not isinstance(collected, bool) and collected > 0):
            return None
        explained = sum(i['n'] for i in items)
        residual = collected - used - explained
        if residual < 0:
            raise FactsError(f'발행 노트 정합 실패 - {key}: 모은 양 {collected} < 게재 {used} + 싣지 않은 것 {explained}')
        return {'key': key, 'collected': collected, 'used': used, 'items': [i for i in items if i['n'] > 0 or i.get('stops')], 'residual': residual}

    # 데이트 - 이번 기간 기사만 센다 (재소환은 따로)
    dates_row = row('dates', len(period), [])
    # 사진 - 실린 것은 호 전체(데이트 아카이브 + 이달의 우리 소기사). 싣지 않은 것은 경로로 세고, 이달의 우리가 실은 사진은 빼고 센다
    on_pages = set(shown_issue_period)
    over_cap_paths = ({p['path'] for s in kept_stops for p in valid_photos(s)[PHOTOS_PER_STOP:]} - on_pages) if lead_in_period else set()
    lead_all = {p['path'] for s in as_list(articles[fi].get('stops')) if isinstance(s, dict) for p in valid_photos(s)} if lead_in_period else set()
    dropped_paths = lead_all - on_pages - over_cap_paths
    other_paths = {p['path'] for f in others for s in as_list(articles[f.index].get('stops')) if isinstance(s, dict) for p in valid_photos(s)} - on_pages
    photo_items = [{'kind': 'over_cap', 'n': len(over_cap_paths)},
                   {'kind': 'dropped_stops', 'n': len(dropped_paths), 'stops': len(dropped_stops) if lead_in_period else 0},
                   {'kind': 'other_cap', 'n': len(other_paths)}]
    photos_row = row('photos', len(shown_issue_period), photo_items)
    # 메모
    lead_extra = sum(max(0, len(memo_notes(s)) - 1) for s in kept_stops) if lead_in_period else 0
    lead_dropped = sum(len(memo_notes(s)) for s in dropped_stops) if lead_in_period else 0
    caption_overflow = sum(f.caption_overflow_memos for f in others)
    article_dropped_memos = sum(f.dropped_stop_memos for f in others)
    article_dropped_stops = sum(f.dropped_stops for f in others)
    other_memos = sum(f.memos_total - f.memos_shown for f in others) - caption_overflow - article_dropped_memos
    memo_items = [{'kind': 'extra_in_stop', 'n': lead_extra}, {'kind': 'dropped_stops', 'n': lead_dropped},
                  {'kind': 'other_cap', 'n': other_memos}, {'kind': 'caption_overflow', 'n': caption_overflow},
                  {'kind': 'article_dropped_stops', 'n': article_dropped_memos, 'stops': article_dropped_stops}]
    memos_row = row('memos', memos_shown_period, memo_items)
    # 대화
    messages_row = row('messages', chat_used, [])

    for r in (dates_row, photos_row, memos_row, messages_row):
        if r is not None:
            if r['residual'] > 0:
                r['items'].append({'kind': 'unpicked', 'n': r['residual']})
                r['residual'] = 0
            facts.rows.append(r)

    drawings = sum(1 for f in period for s in as_list(articles[f.index].get('stops')) if isinstance(s, dict)
                   for n in as_list(s.get('userNotes')) if isinstance(n, dict) and n.get('type') == 'drawing')
    if drawings:
        facts.info.append({'kind': 'drawings', 'n': drawings})
    # 글만 있는 기사에서 싣지 못한 구간(D2) - 메모 줄이 없는 호(모은 양 없음)에서도 구간 수는 '싣지 않은 것'에 남긴다
    if article_dropped_stops and not any(r['key'] == 'memos' for r in facts.rows):
        facts.info.append({'kind': 'article_dropped_stops', 'n': article_dropped_stops})
    omitted = max(0, len(places) - PLACES_CAP)
    if omitted:
        facts.info.append({'kind': 'omitted_places', 'n': omitted})
    return facts
