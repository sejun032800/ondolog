"""운영자 명령 3 - 렌더 (M2-c `55-1` 배관 · `55-2` 지면). 위임: .claude/state/prompts/phase-7/55-2-corner-pipeline-render-binding.md

초안 호 하나를 `render/issue/pages/*.html`(디자인이 넘긴 슬롯 계약 HTML)에 채워 디지털 PDF 1개 + 쪽마다 이미지 1장으로 렌더해
`magazine` 버킷에 올리고, `issues.pdf_digital_path`·`page_count`·`cover_path`(1쪽 이미지)를 채운다. 실행 위치는 운영자 PC(R13-5).

규칙 (MASTER 9-5 · 17-0-10-D)
- Playwright(Chromium): `print_background=True`, margin 0 + CSS padding, `wait_until='networkidle'`, 출력 파일명 ASCII.
- **지면 HTML 구조는 고치지 않는다**(R23-2) - 슬롯 채움 모듈이 `data-*` 표시만 채운다. 어느 지면을 어떤 데이터로 채울지는 `compose.py`.
- **사진은 P7이 복제한 목적지 사본(`magazine` 버킷)을 읽는다**(R21-2). 원본(`entries`)은 읽지 않는다.
- 렌더는 발행 전에 한 번이다. **발행된 호는 다시 렌더하지 않는다.**
- **견본 사진(`render/issue/images/sample/`)은 렌더 작업 폴더에 복사하지 않고, 결과 HTML에 그 경로가 남으면 실패다.**
- 지면 검사(`page_audit.py`)는 렌더 결과에 돌고, 기존 기준 위반은 렌더를 실패시키지 않고 `audit.json`에 남긴다.

service_role 키 (CLAUDE.md 절대 규칙 7): 환경변수 `ONDOLOG_SUPABASE_URL`·`ONDOLOG_SUPABASE_SERVICE_ROLE_KEY`로만 읽는다.
앱 코드는 이 폴더를 import하지 않는다. **값은 화면·파일·로그·보고 어디에도 쓰지 않는다**(출력은 `redact`를 거친다).
접속 대상이 개발 프로젝트가 아니거나 시험 커플이 아니면 쓰기 전에 멈춘다(`scripts/ops/opsGuards.ts`와 같은 확인).

사용 (저장소 루트에서):
    render/.venv/Scripts/python.exe render/render_issue.py --issue-id <uuid>
    render/.venv/Scripts/python.exe render/render_issue.py --local-only --issue-id <uuid> --out <저장소 밖 폴더>   (88-b 읽기 전용 - 아래)

88-b(R150-3 · R150-4):
- 렌더 되받기(`render_feedback.py`): 원문 상자가 넘친 지면이 나오면 그 지면의 항목을 실제로 재어 다시 나눠 다시 그린다(최대 2번). 두 모드 공통.
- `--local-only`: **읽기 전용 로컬 렌더** - 발행된 호도 받는다(이 모드에서만 "이미 발행된 호" 거부를 건너뜀). 업로드 0 · 행 변경 0 · 쓰는 호출 0:
  읽기 함수 셋만 가진 `ReadOnlyApi`만 받고(`render_local`), 업로드 경로(`upload_render`)는 이 모드에서 부르지 않는다. 출력은 `--out`(저장소 밖만).
  화면에는 쪽 수 · 되받기 숫자 · 넘침 0 여부 · 걸린 시간만(호 id · 사용자 · 커플 · 주소 · 키 · 서명 URL 0).
산출은 `render/out/<issue_id>/`(추적 안 함)에 남고, 같은 PDF·이미지가 버킷에도 올라간다.
    issue.pdf · page-NN.jpg · audit.json(지면 검사) · compose.json(지면 구성·문장 출처 근거)
"""

from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import argparse
import io
import json
import os
import re
import shutil
import struct
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Callable, Optional

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
sys.path.insert(0, str(HERE))

from compose import ComposeError, Composition, PageSpec, assert_edition, choose_variant, compose_issue  # noqa: E402
from render_feedback import FeedbackStop, has_items, render_with_feedback  # noqa: E402
from page_audit import (  # noqa: E402
    audit_page, compare_with_design, design_audit_js, mark_original_overset, original_clipped, original_overset, overset_by_page,
    recorded_clipped, route,
)
from slot_fill import fill, optional_times  # noqa: E402
from promise_check import promise_violations  # noqa: E402
from measure_env import env_warnings, env_warnings_for  # noqa: E402
import garden_page  # noqa: E402  (H3 - garden 틀의 렌더러 일. 지금 판 길은 부르지 않는다)
import ink_compose  # noqa: E402  (m20-i1 - 호 번호 셈)
import ink_page  # noqa: E402  (m20-i1 - ink 호만)
import ink_placement  # noqa: E402  (m20-i2d - ink 호만)
import garden_format  # noqa: E402  (H3b - garden 서식 span · 표제 줄. 지금 판 길은 부르지 않는다)
from photo_fit import GRADES, PhotoFitError, fit_photo, load_config as load_render_config, metadata_found, summarize  # noqa: E402

from bs4 import BeautifulSoup  # noqa: E402

DEVELOPMENT_PROJECT_NAME = 'ondolog'
TEST_MARK = 'test'
MAGAZINE_BUCKET = 'magazine'
LINKED_PROJECT_FILE = REPO / 'supabase' / '.temp' / 'linked-project.json'
ISSUE_DIR = HERE / 'issue'
PAGES_DIR = ISSUE_DIR / 'pages'
TOOLS_DIR = ISSUE_DIR / 'tools'
ASSETS = ('base.css', 'themes', 'fonts')  # 작업 폴더로 복사하는 것 - 견본 사진(images/)은 복사하지 않는다
SAMPLE_MARK = 'images/sample'
OUT_ROOT = HERE / 'out'

# 설정값 - 렌더 설정 파일 하나(`render/render_config.json`, R86-2)에서 읽는다. 디지털 DPI만은 `app_config.pdf_profiles.digital.dpi`(R86-1)
try:
    CONFIG = load_render_config()
except PhotoFitError as _e:
    raise SystemExit(f'멈춤: {_e}') from None
IMAGE_WIDTH_PX = int(CONFIG['pageImageWidthPx'])
JPEG_QUALITY = int(CONFIG['pageImageJpegQuality'])
PHOTO_JPEG_QUALITY = int(CONFIG['photoJpegQuality'])
DIGITAL_PDF_MAX_MB = float(CONFIG['digitalPdfMaxMb'])
MB = 1024 * 1024
A4_WIDTH_CSS_PX = 210 / 25.4 * 96
VIEWPORT = {'width': 794, 'height': 1123}


class StopError(Exception):
    """멈춤 - 안전 확인에 걸렸거나 전제가 빠졌다. 고치지 않고 이 지점에서 알린다."""


# ---------------------------------------------------------------------------
# 안전 확인 (opsGuards.ts와 같은 규칙)
# ---------------------------------------------------------------------------

def project_ref_from_url(url: str) -> str:
    m = re.match(r'^https://([a-z0-9]{10,32})\.supabase\.co/?$', url.strip())
    if m is None:
        raise StopError('접속 URL이 https://<프로젝트 ref>.supabase.co 모양이 아니다')
    return m.group(1)


def assert_development_project(url: str, linked_json: Optional[str]) -> str:
    ref = project_ref_from_url(url)
    if linked_json is None:
        raise StopError('supabase/.temp/linked-project.json이 없어 접속 대상이 개발 프로젝트인지 확인할 수 없다')
    try:
        linked = json.loads(linked_json)
        linked_ref, linked_name = linked['ref'], linked['name']
        if not isinstance(linked_ref, str) or not isinstance(linked_name, str):
            raise TypeError
    except (ValueError, KeyError, TypeError):
        raise StopError('supabase/.temp/linked-project.json에 ref·name이 없다') from None
    if linked_name != DEVELOPMENT_PROJECT_NAME:
        raise StopError(f'연결된 프로젝트 이름이 {DEVELOPMENT_PROJECT_NAME}이 아니다 ({linked_name})')
    if linked_ref != ref:
        raise StopError('접속 URL의 프로젝트가 연결된 개발 프로젝트와 다르다')
    return ref


def has_test_mark(name: Optional[str]) -> bool:
    return isinstance(name, str) and TEST_MARK in name.lower()


UUID_RE = re.compile(r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}')


def storage_error_summary(body: bytes) -> str:
    """Storage 오류 응답 본문 -> `code=… error=… message=…`(짧게). 주소 · id는 지운다. 본문이 JSON이 아니면 `본문 해석 불가`."""
    try:
        data = json.loads(body.decode('utf-8', 'replace'))
    except ValueError:
        return '본문 해석 불가'
    if not isinstance(data, dict):
        return '본문 해석 불가'
    parts = []
    for key in ('statusCode', 'error', 'message'):
        v = data.get(key)
        if v is not None:
            text = re.sub(r'https?://\S+', '[주소]', UUID_RE.sub('[id]', str(v)))
            parts.append(f"{'code' if key == 'statusCode' else key}={text[:80]}")
    return ' '.join(parts) or '본문 해석 불가'


def redact(text: str, secrets: list[str]) -> str:
    for s in secrets:
        if len(s) >= 8:
            text = text.replace(s, '[REDACTED]')
    return text


# ---------------------------------------------------------------------------
# 저장소 접근 (REST - service_role, 개발 프로젝트)
# ---------------------------------------------------------------------------

NEW_KEY_PREFIX = 'sb_'


def key_kind(key: str) -> str:
    """키 형태 - 새 API 키(`sb_…`)면 `new`, 그 밖(legacy JWT `eyJ…`)은 `legacy`. 접두어로만 판정하고 값은 돌려주지 않는다(74-k1)."""
    return 'new' if key.startswith(NEW_KEY_PREFIX) else 'legacy'


def auth_headers(key: str) -> dict[str, str]:
    """새 secret key(`sb_secret_…`)는 JWT가 아니라 `apikey` 헤더에만 싣는다 - `Authorization: Bearer`로 보내면 JWT로
    해석돼 거부될 수 있다(Supabase API 키 마이그레이션 문서, R89-3). legacy JWT는 지금 방식 그대로 두 헤더에 싣는다."""
    if key_kind(key) == 'new':
        return {'apikey': key}
    return {'apikey': key, 'Authorization': f'Bearer {key}'}


class Api:
    def __init__(self, url: str, key: str) -> None:
        self.base = url.strip().rstrip('/')
        self.key = key

    def failure_note(self, status: int) -> str:
        """인증 거부(401 · 403)일 때만 붙이는 꼬리 - 키 형태(legacy / new)만 적고 키 글자는 0."""
        return f', 키 형태: {key_kind(self.key)}' if status in (401, 403) else ''

    def _request(self, method: str, path: str, body: Optional[bytes] = None, headers: Optional[dict[str, str]] = None) -> tuple[int, bytes]:
        h = auth_headers(self.key)
        h.update(headers or {})
        req = urllib.request.Request(self.base + path, data=body, method=method, headers=h)
        try:
            with urllib.request.urlopen(req, timeout=120) as res:
                return res.status, res.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def select(self, table: str, query: str) -> list[dict[str, Any]]:
        status, data = self._request('GET', f'/rest/v1/{table}?{query}')
        if status != 200:
            raise RuntimeError(f'{table} 조회 실패 (HTTP {status}{self.failure_note(status)})')
        return json.loads(data)

    def select_all(self, table: str, query: str, page: int = 1000) -> list[dict[str, Any]]:
        """PostgREST 한 번의 행 상한을 넘는 조회는 쪼개 읽는다."""
        rows: list[dict[str, Any]] = []
        while True:
            chunk = self.select(table, f'{query}&limit={page}&offset={len(rows)}')
            rows.extend(chunk)
            if len(chunk) < page:
                return rows

    def update(self, table: str, query: str, patch: dict[str, Any]) -> list[dict[str, Any]]:
        status, data = self._request(
            'PATCH', f'/rest/v1/{table}?{query}', json.dumps(patch).encode(),
            {'Content-Type': 'application/json', 'Prefer': 'return=representation'},
        )
        if status not in (200, 204):
            raise RuntimeError(f'{table} 갱신 실패 (HTTP {status}{self.failure_note(status)})')
        return json.loads(data) if data else []

    def storage_get(self, bucket: str, path: str) -> Optional[bytes]:
        status, data = self._request('GET', f'/storage/v1/object/authenticated/{bucket}/{urllib.parse.quote(path)}')
        if status == 200:
            return data
        if status in (400, 404):
            return None
        raise RuntimeError(f'storage 내려받기 실패 (HTTP {status}{self.failure_note(status)})')

    def storage_put(self, bucket: str, path: str, content: bytes, content_type: str) -> None:
        status, body = self._request(
            'POST', f'/storage/v1/object/{bucket}/{urllib.parse.quote(path)}', content,
            {'Content-Type': content_type, 'x-upsert': 'true'},
        )
        if status not in (200, 201):
            # 74-h5b ⑤: 응답 본문의 오류 분류만 남긴다. 경로 대신 파일 이름(마지막 조각)만 - 커플 · 호 id가 들어가지 않는다
            raise StopError(f'storage 올리기 실패 (HTTP {status}, {storage_error_summary(body)}{self.failure_note(status)}) {path.rsplit("/", 1)[-1]}')

    def storage_list(self, bucket: str, prefix: str) -> list[str]:
        status, data = self._request(
            'POST', f'/storage/v1/object/list/{bucket}', json.dumps({'prefix': prefix, 'limit': 1000}).encode(),
            {'Content-Type': 'application/json'},
        )
        if status != 200:
            raise RuntimeError(f'storage 목록 조회 실패 (HTTP {status}{self.failure_note(status)})')
        return [f['name'] for f in json.loads(data)]

    def storage_remove(self, bucket: str, paths: list[str]) -> None:
        if not paths:
            return
        status, _ = self._request(
            'DELETE', f'/storage/v1/object/{bucket}', json.dumps({'prefixes': paths}).encode(),
            {'Content-Type': 'application/json'},
        )
        if status != 200:
            raise RuntimeError(f'storage 지우기 실패 (HTTP {status}{self.failure_note(status)})')


# ---------------------------------------------------------------------------
# 재료 집계 - 발행 노트의 "모은 양"(CORNER_LAYOUT §3-0 "원재료 수집 단계의 카운트")
# ---------------------------------------------------------------------------

def _in(ids: list[str]) -> str:
    return '(' + ','.join(ids) + ')'


def _chunks(values: list[str], size: int = 100) -> list[list[str]]:
    return [values[i:i + size] for i in range(0, len(values), size)]


class ReadOnlyApi:
    """88-b `--local-only`가 받는 유일한 클라이언트 - **읽기 함수 셋만**(select · select_all · storage_get). 쓰는 함수(update · storage_put ·
    storage_remove · storage_list(목록은 업로드 전에만 씀))는 속성 자체가 없어, 잘못 불려도 쓰기 전에 AttributeError로 멈춘다."""

    READ_METHODS = ('select', 'select_all', 'storage_get')

    def __init__(self, api: Any) -> None:
        self._api = api

    def select(self, table: str, query: str) -> list[dict[str, Any]]:
        return self._api.select(table, query)

    def select_all(self, table: str, query: str, page: int = 1000) -> list[dict[str, Any]]:
        return self._api.select_all(table, query, page)

    def storage_get(self, bucket: str, path: str) -> Optional[bytes]:
        return self._api.storage_get(bucket, path)


def assert_outside_repo(out: Path) -> Path:
    """`--out`은 저장소 밖 폴더만(사진 원본 · PDF · PNG가 git 근처에 남지 않게). 저장소 자체 · 그 안이면 멈춘다."""
    resolved = Path(out).expanduser().resolve()
    repo = REPO.resolve()
    if resolved == repo or repo in resolved.parents:
        raise StopError('--out은 저장소 밖 폴더여야 한다')
    return resolved


def collect_materials(api: Any, issue: dict[str, Any], couple: dict[str, Any]) -> dict[str, int]:
    """호의 기간에 속한 대화·데이트·사진·메모의 수. 입력 조립(`inputAssembly.ts`)과 같은 조건(커플·미삭제·열람 가능)을 건다.

    기간은 KST `[period_start 00:00, period_end 다음 날 00:00)`. 의미 없는 조각(F-2)은 빼지 않는다 - 모은 양이다.
    """
    cid = urllib.parse.quote(str(couple['id']))
    start = str(issue['period_start'])
    end = str(issue['period_end'])
    after_end = (date.fromisoformat(end) + timedelta(days=1)).isoformat()
    lo = urllib.parse.quote(f'{start}T00:00:00+09:00')
    hi = urllib.parse.quote(f'{after_end}T00:00:00+09:00')
    visible = '' if couple.get('subscription_tier') == 'paid' else '&access_locked=eq.false'

    messages = api.select_all('messages', f'select=id&couple_id=eq.{cid}&deleted_at=is.null&body=not.is.null&sent_at=gte.{lo}&sent_at=lt.{hi}')
    dates = api.select_all('dates', f'select=id&couple_id=eq.{cid}&deleted_at=is.null&date_on=gte.{start}&date_on=lte.{end}')
    date_ids = [str(d['id']) for d in dates]
    stop_ids: list[str] = []
    for chunk in _chunks(date_ids):
        stop_ids.extend(str(s['id']) for s in api.select_all('date_stops', f'select=id&couple_id=eq.{cid}&date_id=in.{_in(chunk)}'))

    base = f'select=id,entry_type&couple_id=eq.{cid}&deleted_at=is.null{visible}'
    photos = {str(e['id']) for e in api.select_all('data_entries', f'{base}&entry_type=eq.photo&captured_at=gte.{lo}&captured_at=lt.{hi}')}
    memos: set[str] = set()
    linked: list[dict[str, Any]] = []
    for chunk in _chunks(date_ids):
        linked.extend(api.select_all('data_entries', f'{base}&date_id=in.{_in(chunk)}'))
    for chunk in _chunks(stop_ids):
        linked.extend(api.select_all('data_entries', f'{base}&date_stop_id=in.{_in(chunk)}'))
    for e in linked:  # 데이트·구간에 묶인 항목 - 사진은 촬영 시각 조건과 합집합, 메모는 묶인 것만
        if e['entry_type'] == 'photo':
            photos.add(str(e['id']))
        elif e['entry_type'] == 'memo':
            memos.add(str(e['id']))
    # 만료된 스토리에서 온 사진은 잡지의 재료가 아니다 - 입력 조립과 같이 뺀다
    photos -= {str(s['archived_entry_id']) for s in api.select_all('stories', f'select=archived_entry_id&couple_id=eq.{cid}&archived_entry_id=not.is.null')}
    return {'messages': len(messages), 'dates': len(dates), 'photos': len(photos), 'memos': len(memos)}


def couple_names(api: Any, couple: dict[str, Any]) -> list[str]:
    """두 사람의 표시 이름 - user_a, user_b 순서."""
    names = []
    for key in ('user_a_id', 'user_b_id'):
        uid = couple.get(key)
        if not uid:
            continue
        rows = api.select('profiles', f'select=display_name&id=eq.{urllib.parse.quote(str(uid))}')
        if rows and isinstance(rows[0].get('display_name'), str):
            names.append(rows[0]['display_name'])
    return names


# ---------------------------------------------------------------------------
# 파일 해석
# ---------------------------------------------------------------------------

def jpeg_size(data: bytes) -> tuple[int, int]:
    """JPEG 머리에서 (가로, 세로). SOF 표지를 찾는다."""
    if data[:2] != b'\xff\xd8':
        raise ValueError('JPEG가 아니다')
    i = 2
    while i + 9 < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        (length,) = struct.unpack('>H', data[i + 2:i + 4])
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack('>HH', data[i + 5:i + 9])
            return width, height
        i += 2 + length
    raise ValueError('JPEG 크기를 읽을 수 없다')


def pdf_page_count(pdf: bytes) -> int:
    return len(re.findall(rb'/Type\s*/Page(?![A-Za-z])', pdf))


def ascii_name(name: str) -> str:
    if not re.fullmatch(r'[A-Za-z0-9._-]+', name):
        raise StopError(f'출력 파일명이 ASCII 영문·숫자·-·_·. 가 아니다 ({name})')
    return name


# ---------------------------------------------------------------------------
# 지면 만들기 (채움 -> 작업 폴더)
# ---------------------------------------------------------------------------

GARDEN_THEME = 'garden'   # H3 - 고를 수 있는 테마(기본 아님 · R182-5). 틀 묶음이 따로다(`render/issue/garden/`)


def is_garden(theme: Any) -> bool:
    return theme == GARDEN_THEME


def is_ink(theme: Any) -> bool:
    return theme == ink_page.INK_THEME   # m20-i1 - 고를 수 있는 테마(기본 아님 · 로컬 전용). 채우기 · 재기 · 그리기는 `ink_page` 한 곳


def pages_dir_for(theme: Any) -> Path:
    if is_ink(theme):
        return ink_page.INK_PAGES_DIR
    return garden_page.GARDEN_PAGES_DIR if is_garden(theme) else PAGES_DIR


def load_templates(pages_dir: Path = PAGES_DIR) -> dict[str, str]:
    # 2.0-D: 2.0-A1 임시 틀(`render/temp_pages/`)은 디자인 v2.0.0 틀로 바꾸고 폴더째 지웠다 - 틀은 `render/issue/pages/` 한 곳
    # H3: garden 테마 호는 `pages_dir_for('garden')`(= `render/issue/garden/pages/`)을 넘긴다
    return {p.stem: p.read_text(encoding='utf-8') for p in sorted(pages_dir.glob('*.html'))}


# 디자인 v1.2.3에서 틀이 맡게 된 개발 임시 처리 - 렌더러에서 없앴다(README §10 ① · D7 · D8):
#   - `drop_empty_count_cells`(R50-4 · R51-5, 55-3b/c): 0인 숫자 칸 · `사진 0` 라벨 -> 틀의 칸마다 `data-optional`
#   - `add_note_recalled_line`(R51-2, 55-3c): 발행 노트 재소환 사진 줄 + 블록 36px 내리기 -> 틀의 `@note.recalledPhotosLine` 자리 + 흐르는 한 단
#   - `add_note_ai_notice`(84-c2 R134-5 ②): 발행 노트 끝 AI 안내 줄 끼우기 -> 틀의 `@note.aiNotice` 슬롯(#19). 문장은 그대로 `compose.NOTE_AI_NOTICE` 한 곳


# 2.0-D F5(README v2.0.0 §10 ④) - 약속 문장 금지(R157-7)를 채운 출력에 거는 지면. 뒤표지는 A1부터 같은 규칙
SPONSOR_PATH = re.compile(r'sponsor/\d{4}-\d{2}/[A-Za-z0-9._-]{1,80}')   # 운영자가 올린 협찬 그림(DB CHECK와 같은 꼴) - 같은 버킷에 있어 호마다 복제하지 않는다
PROMISE_CHECKED_STEMS = frozenset({'next', 'colophon', 'colophon-errata', 'note', 'back', 'league-board', 'league-report', 'over-shoulder', 'sponsored'})   # 2.0-A2 - 리그 별지 출력에도(위임 m20-a2 ⑦)
# 2.0-A2(R158-10 · R160-5 · R158-8 ①) - 리그 별지 채운 출력에 0이어야 하는 낱말(질투 · 집착 · 신경성 · 애착 유형 이름)
LEAGUE_STEMS = frozenset({'league-board', 'league-report'})


def output_visible_text(html: str) -> str:
    """채운 지면에서 독자가 보는 글자만(`<style>` · `<title>` · 주석 빼고)."""
    soup = BeautifulSoup(html, 'html.parser')
    for t in soup(['style', 'title', 'script', 'head']):
        t.decompose()
    return ' '.join(soup.get_text(' ').split())


def output_promise_violations(stem: str, html: str) -> list:
    return promise_violations(output_visible_text(html)) if stem in PROMISE_CHECKED_STEMS else []


def fill_page(spec: PageSpec, theme: str, templates: dict[str, str]) -> str:
    """지면 하나를 채운다. 테마는 `<html data-theme>` 값 하나만 바꾼다(README §4)."""
    if spec.stem not in templates:
        raise StopError(f'지면 HTML이 없다 ({spec.stem})')
    template = optional_times(templates[spec.stem], spec.stem, spec.corner, spec.computed)
    html = fill(template, spec.corner, spec.computed, spec.bind,
                chooser=lambda names, scope: choose_variant(spec, names, scope), widths=spec.widths)
    html, n = re.subn(r'(<html\b[^>]*\bdata-theme=")[^"]*(")', rf'\g<1>{theme}\g<2>', html, count=1)
    if n != 1:
        raise StopError(f'지면에 <html data-theme>가 없다 ({spec.stem})')
    if is_garden(theme):
        # H3 ③ - garden 틀은 리그 1면 chat / chat-pending 변형이 문구를 스스로 가진다 - 지금 판 R178-4 대체표(`templateText`)를 쓰지 않는다
        # H3 ② - 쪽 짝(`html[data-side]`) · H3b ① 서체 링크(`fonts.css` 하나 - 확인만) · H3b 서식 span · 표제 줄 · 목차 열쇠 · 면 첫 번호(`garden_format`)
        try:
            html = garden_page.check_fontset(garden_page.set_side(html, spec.side))
            return garden_format.format_page(html, spec.stem, spec.computed)
        except (garden_page.GardenError, ValueError) as e:
            raise StopError(f'garden 지면을 채울 수 없다 ({spec.stem}): {e}') from None
    # 2.0-A2: 틀 고정 문구 대체 - v2.1.0(묶음 6)부터 리그 1면 "채팅 반영 전" 두 줄만(`league20.BOARD_NOTE_PENDING` · `chatApplied` false 시험 경로).
    # ATT · DEF 이름 · OVR 안내는 틀이 스스로 가져 대체표를 지웠다(R170-3). 자리가 없으면 멈춘다(틀이 바뀌었으면 표를 지운다)
    for old, new in (spec.computed.get('templateText') or []):
        if old not in html:
            raise StopError(f'틀 고정 문구 대체 자리가 없다 ({spec.stem}) - 틀이 바뀌었으면 league20 표를 지운다')
        html = html.replace(old, new)
    return html


def league_output_violations(stem: str, html: str) -> list:
    """리그 별지 채운 출력의 금지 낱말(R158-10 · R160-5 · R158-8 ①). 다른 지면은 빈 목록."""
    if stem not in LEAGUE_STEMS:
        return []
    from compose20 import ATTACHMENT_TYPE_NAMES  # noqa: E402
    from league20 import LEAGUE_BANNED_OUTPUT_WORDS  # noqa: E402
    text = output_visible_text(html)
    return [w for w in (*LEAGUE_BANNED_OUTPUT_WORDS, *ATTACHMENT_TYPE_NAMES) if w in text]


# 84-g 개발 임시 수정(작업 폴더 `base.css` 사본 끝에 붙이던 `DEV_TEMP_CSS_84G` - 제목 keep-all · 막대 margin-left .3em)은 88-에서 뺐다:
# 디자인 v1.2.4가 확정판으로 맡는다(README §10 ① a: `base.css` `body{word-break:keep-all; overflow-wrap:break-word}` 모든 글 칸 ·
# ① b: `note.html` 막대 `gap:.35em` - 렌더러가 간격을 또 넣으면 두 번 띄워진다, E2).


# 92- 개발 임시 CSS(`DEV_TEMP_CSS_92` - 덩어리 글 칸에만 `overflow-wrap:anywhere`)는 2.0-D에서 지웠다:
# 디자인 v2.0.0이 `base.css` body를 `overflow-wrap:anywhere`로 바꿔 틀이 스스로 덩어리를 꺾는다(README §10 ① 5 · F2).


# 2.0-A2 개발 임시 CSS(`DEV_TEMP_CSS_A2_LEAGUE` - 리그 1면 주마다 숫자 줄 높이 · OVR 숫자/글자 겹침, R161-2)는 2.0-D6에서 지웠다:
# 디자인 v2.1.0이 리그 1면을 한 흐름으로 다시 짜 주마다 숫자 줄은 틀이 맡는다(README §10-v2.1.0 #4 · R170-3).

# 2.0-D6 개발 임시 CSS(`DEV_TEMP_CSS_V210_LEAGUE_OVR` - 리그 1면 "OVR" 글자 `.ol` margin-top 7px · 렌더 PC 겹침 2.3px, R170-3 정정)는 D7에서 지웠다:
# 디자인 v2.2.0이 "OVR"을 숫자 옆 같은 기준선으로 옮겨(README §10-v2.2.0 G2) 겹칠 자리가 없다(R177-1). 작업 폴더 `base.css`는 틀 그대로다.


def prepare_work(work: Path, theme: Any = None) -> None:
    """작업 폴더에 스타일·테마·폰트를 복사한다. **견본 사진(images/)은 복사하지 않는다.** 틀은 바이트 그대로 복사한다(개발 임시 CSS 0 - D7).
    H3: garden은 `garden.css` · `fonts.css` · `fonts/` · `textures/`(도구 · 견본 0 · H3b v3.1.0)."""
    if work.exists():
        shutil.rmtree(work)
    (work / 'pages').mkdir(parents=True)
    (work / 'photos').mkdir()
    root, assets = (garden_page.GARDEN_DIR, garden_page.GARDEN_ASSETS) if is_garden(theme) else (ISSUE_DIR, ASSETS)
    if is_ink(theme):
        root, assets = ink_page.INK_DIR, ink_page.INK_ASSETS
    for name in assets:
        src = root / name
        if src.is_dir():
            shutil.copytree(src, work / name)
        else:
            shutil.copy2(src, work / name)


COVER_QUOTE_MAX_LINES = 2   # README v1.2.3 §11 ⑫ - 표지 이 달의 말은 두 줄까지(넘으면 줄째 지운다 - 원문을 자르지 않는다, R136-2 ③)
COVER_PROBE_JS = r"""
() => {
  const SAFE = {left: 68 - 0.5, right: 794 - 68 + 0.5, top: 60 - 0.5, bottom: 1123 - 76 + 0.5};
  const out = {headlineClipped: false, quote: null};
  const h = document.querySelector('[data-slot="@cover.headline"]');
  if (h) out.headlineClipped = h.scrollHeight - h.clientHeight > 1;
  const q = document.querySelector('[data-slot="@cover.quote"]');
  if (!q) return out;
  // README v1.2.3 §11 ⑫ - 이 달의 말은 두 줄까지. 판정은 글자 수 어림이 아니라 렌더 결과의 줄 수(인용 글자의 줄 상자 윗변을 센다)
  const tops = [];
  {
    const rg = document.createRange();
    rg.selectNodeContents(q);
    for (const r of rg.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      if (!tops.some(t => Math.abs(t - r.top) < r.height / 2)) tops.push(r.top);
    }
  }
  const row = q.closest('[data-optional]') || q;
  let box = null;
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const rg = document.createRange();
    rg.selectNodeContents(n);
    for (const r of rg.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      box = box ? {left: Math.min(box.left, r.left), top: Math.min(box.top, r.top), right: Math.max(box.right, r.right),
                   bottom: Math.max(box.bottom, r.bottom)} : {left: r.left, top: r.top, right: r.right, bottom: r.bottom};
    }
  }
  if (!box) return out;
  const reasons = [];
  if (box.left < SAFE.left || box.right > SAFE.right || box.top < SAFE.top || box.bottom > SAFE.bottom) reasons.push('safe');
  if (tops.length > COVER_QUOTE_MAX_LINES) reasons.push('lines:' + tops.length);
  const host = row.closest('body > .ab');
  for (const o of document.querySelectorAll('body > .ab')) {
    if (o === host || o.contains(row) || !o.textContent.trim()) continue;
    const r = o.getBoundingClientRect();
    const ox = Math.min(box.right, r.right) - Math.max(box.left, r.left);
    const oy = Math.min(box.bottom, r.bottom) - Math.max(box.top, r.top);
    if (ox > 2 && oy > 2) reasons.push('overlap:' + (o.className || '?'));
  }
  out.quote = {fits: reasons.length === 0, reasons: reasons, lines: tops.length, box: [Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)]};
  return out;
}
"""


COVER_SAFE_LINE = 'const SAFE = {left: 68 - 0.5, right: 794 - 68 + 0.5, top: 60 - 0.5, bottom: 1123 - 76 + 0.5};'


def cover_probe_js(theme: Any = None, side: Any = None) -> str:
    """표지 검사 JS. 지금 판은 지금 그대로(바이트 같음). H3 garden은 판면을 테마 값(measure.json `theme.safePx[side]`)으로."""
    js = COVER_PROBE_JS.replace('COVER_QUOTE_MAX_LINES', str(COVER_QUOTE_MAX_LINES))
    if is_garden(theme):
        sp = garden_page.theme_values()['safePx'][side or 'R']
        js = js.replace(COVER_SAFE_LINE, f"const SAFE = {{left: {sp['left']} - 0.5, right: {sp['right']} + 0.5, top: {sp['top']} - 0.5, bottom: {sp['bottom']} + 0.5}};")
    return js


def settle_cover(composition: Composition, templates: dict[str, str], work: Path, say: Callable[[str], None] = lambda s: None) -> dict[str, Any]:
    """표지를 한 번 열어 보고 원문이 잘리거나 규격에 안 들어가는 자리를 정리한다 (55-3 범위 4-④, README §12). 작업 폴더가 준비된 뒤에 부른다.

    - **이 달의 말**: 자리를 그대로 두고, 판면 밖이거나 다른 글자와 겹치거나 **두 줄을 넘으면**(README v1.2.3 §11 ⑫ · D12) **줄째 지운다**(`computed.cover.quote`·`quoteBy`를 비운다 -> `data-optional`이 줄을 지운다).
    - **표제가 이 달의 말로 바뀐 표지**(표제를 3줄·6자로 못 나눴을 때): 표제 칸이 `clamp`라 원문이 잘리면, 원문을 자르지 않고 나뉘지 않은 `theme.headline`로 되돌린다
      (그것도 없으면 표제를 비운다). 온도록이 쓴 표제는 잘려도 기록이다.
    결과는 `composition.report`에 남긴다(`coverQuoteRemoved` · `coverHeadlineFrom`).
    """
    spec = composition.pages[0]
    outcome: dict[str, Any] = {'quoteRemoved': False, 'headlineReverted': False}
    cover = spec.computed.get('cover')
    if spec.stem not in ('cover-photo', 'cover-type') or not isinstance(cover, dict):
        return outcome
    from playwright.sync_api import sync_playwright

    probe_file = work / 'pages' / '_cover-probe.html'

    def probe(page: Any) -> dict[str, Any]:
        probe_file.write_text(fill_page(spec, composition.theme, templates), encoding='utf-8', newline='\n')
        page.goto(probe_file.as_uri(), wait_until='networkidle')
        page.evaluate('document.fonts.ready.then(() => true)')
        return page.evaluate(cover_probe_js(composition.theme, spec.side))

    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_context(viewport=VIEWPORT).new_page()
            result = probe(page)
            if composition.report.get('coverHeadlineFrom') == 'quote' and result['headlineClipped']:
                unsplit = composition.report.get('coverHeadlineUnsplit') or ''
                cover['headline'] = unsplit
                composition.report['coverHeadlineFrom'] = 'theme.headline-unsplit' if unsplit else 'none'
                # 88- E3(README v1.2.4 §11 ⑭): 표제가 더는 이 달의 말이 아니다 -> 인용 줄을 되살리고 말한 사람 줄(headlineBy)은 비운다
                cover['quote'] = cover.get('heldQuote', '')
                cover['quoteBy'] = cover.get('heldQuoteBy', '')
                cover['headlineBy'] = ''
                outcome['headlineReverted'] = True
                say('표지: 이 달의 말을 표제로 쓰면 잘린다 - 원문을 자르지 않고 표제를 나뉘지 않은 이달의 우리 표제로 되돌렸다')
                result = probe(page)
            quote = result.get('quote')
            if quote is not None and not quote['fits']:
                cover['quote'] = ''
                cover['quoteBy'] = ''
                outcome['quoteRemoved'] = True
                outcome['reasons'] = quote['reasons']
                say(f"표지: 이 달의 말이 규격에 들어가지 않아 줄째 지웠다 ({', '.join(quote['reasons'])})")
        finally:
            browser.close()
    probe_file.unlink(missing_ok=True)
    composition.report['coverQuoteRemoved'] = outcome['quoteRemoved']
    return outcome


def note_measure_env(composition: Composition, say: Callable[[str], None] = print) -> list:
    """84-d2(R138-2 ①) - 높이 표(`measure.json`)를 잰 환경과 지금 환경이 다르면 **경고만** 남긴다(로그 + `composition.report['measureEnvWarnings']`
    -> compose.json · 렌더 결과 요약). 멈추지 않는다 - 넘친 지면은 렌더 뒤 지면 검사(`gate_failure`)가 따로 막는다."""
    warnings = env_warnings_for(composition.theme) if is_garden(composition.theme) else env_warnings()   # H3 - garden은 제 표 · 제 기록
    for w in warnings:
        say(f'경고: {w}')
    composition.report['measureEnvWarnings'] = warnings
    return warnings


def build_pages(composition: Composition, templates: dict[str, str], work: Path, issue: dict[str, Any],
                fetch: Callable[[str], Optional[bytes]]) -> list[Path]:
    """채운 지면을 `work/pages/NN-<stem>.html`로 쓴다. 사진은 목적지 사본을 받아 `work/photos/`에 두고 상대 경로로 잇는다."""
    local: dict[str, str] = {}
    for dest in composition.shown_photos:
        parts = dest.split('/')
        if not SPONSOR_PATH.fullmatch(dest) and (len(parts) != 3 or parts[0] != issue['couple_id'] or parts[1] != issue['id']):
            raise StopError(f'content의 사진 경로가 이 호의 목적지 경로가 아니다 ({dest})')
        data = fetch(dest)
        if data is None:
            raise StopError(f'목적지에 사진이 없다 - 복제(P7)가 먼저다 ({dest})')
        name = ascii_name(parts[2])
        (work / 'photos' / name).write_bytes(data)
        local[dest] = f'../photos/{name}'

    files: list[Path] = []
    for n, spec in enumerate(composition.pages, 1):
        html = fill_page(spec, composition.theme, templates)
        for dest, rel in local.items():
            html = html.replace(f'src="{dest}"', f'src="{rel}"')
        if SAMPLE_MARK in html:
            raise StopError(f'결과 HTML에 견본 사진 경로가 남았다 ({spec.stem}) - 견본은 렌더 결과에 들어가면 안 된다')
        found = output_promise_violations(spec.stem, html)
        if found:   # 2.0-D F5 · R157-7 - 채운 **출력**(틀 고정 문구 포함)에 다음 호 약속 문장이 있으면 멈춘다
            raise StopError(f'약속 문장 금지 - {spec.stem}: {found}')
        found = league_output_violations(spec.stem, html)
        if found:   # 2.0-A2 - 리그 별지 출력에 판정 · 유형 낱말이 있으면 멈춘다
            raise StopError(f'리그 별지 금지 낱말 - {spec.stem}: {found}')
        if spec.stem in ('setlog', 'interview'):   # 2.0-B - 원문을 뺀 출력에 정오 · 개수 · 순위 낱말 · 약속 문장 · 애착 유형 이름이 있으면 멈춘다
            import participation20  # noqa: E402
            visible = output_visible_text(html)
            found = participation20.output_violations(spec.stem, visible, list(spec.computed.get('_originals') or []))
            if found:
                raise StopError(f'2.0-B 지면 금지 낱말 - {spec.stem}: {found}')
            missing = participation20.missing_required(spec.stem, visible, list(spec.computed.get('_required') or []))
            if missing:   # 틀이 칸을 묶지 못해 원문 · Q4 근거가 빠졌다 - 조용히 내보내지 않는다(원문은 로그에 쓰지 않고 개수만)
                raise StopError(f'2.0-B 지면에 실려야 할 원문 · 근거 {len(missing)}개가 출력에 없다 ({spec.stem}) - 틀 결함(디자인 묶음 5.1 · R163-2)')
        if spec.stem in ('guest', 'over-shoulder', 'sponsored'):   # 2.0-C - 견주기 · 순위 낱말 · 협찬 표기 · 게스트 원문 빠짐이면 멈춘다
            import outside20  # noqa: E402
            visible = output_visible_text(html)
            found = outside20.output_violations(spec.stem, visible, [])
            if found:
                raise StopError(f'2.0-C 지면 검사 - {spec.stem}: {found}')
            missing = outside20.missing_required(spec.stem, visible, list(spec.computed.get('_required') or []))
            if missing:
                raise StopError(f'2.0-C 지면에 실려야 할 게스트 원문 {len(missing)}개가 출력에 없다 ({spec.stem})')
        for src in re.findall(r'<img\b[^>]*\bsrc="([^"]*)"', html):
            if not src.startswith('../photos/') or not (work / 'pages' / src).resolve().exists():
                raise StopError(f'채운 지면의 이미지 경로가 작업 폴더의 사진이 아니다 ({spec.stem}: {src})')
        f = work / 'pages' / f'{n:02d}-{ascii_name(spec.stem + ".html")}'
        f.write_text(html, encoding='utf-8', newline='\n')
        files.append(f)
    if (work / 'images').exists():
        raise StopError('작업 폴더에 images/가 있다 - 견본 사진이 복사됐다')
    return files


# ---------------------------------------------------------------------------
# 사진 맞춤 (74-h5b) - 칸 크기 × 디지털 DPI · 메타데이터 0
# ---------------------------------------------------------------------------

def read_digital_dpi(api: Any) -> float:
    """`app_config.pdf_profiles.digital.dpi`를 읽기만 한다(R86-1). 읽지 못하거나 양수가 아니면 멈춘다 - 기본값으로 메우지 않는다.
    인쇄용(`print`) 값은 읽지 않는다 - 이 렌더는 디지털 하나다."""
    try:
        rows = api.select('app_config', 'select=value&key=eq.pdf_profiles')
    except RuntimeError as e:
        raise StopError(f'디지털 DPI를 읽지 못했다 - app_config 조회 실패 ({e})') from None
    value = rows[0].get('value') if rows and isinstance(rows[0], dict) else None
    digital = value.get('digital') if isinstance(value, dict) else None
    dpi = digital.get('dpi') if isinstance(digital, dict) else None
    if isinstance(dpi, bool) or not isinstance(dpi, (int, float)) or dpi <= 0:
        raise StopError(f'디지털 DPI를 읽지 못했다 - app_config.pdf_profiles.digital.dpi가 양수가 아니다 ({dpi!r})')
    return float(dpi)


IMG_BOX_JS = r"""
() => Array.from(document.querySelectorAll('img')).map((img) => {
  const r = img.getBoundingClientRect();
  return {src: img.getAttribute('src') || '', w: r.width, h: r.height, fit: getComputedStyle(img).objectFit, grade: img.getAttribute('data-grade')};
})
"""
IMG_SRC_RE = re.compile(r'(<img\b[^>]*\bsrc=")([^"]*)(")')


def fit_photos(page_files: list[Path], work: Path, dpi: float, quality: int = PHOTO_JPEG_QUALITY, graded: bool = False) -> dict[str, Any]:
    """지면마다 사진이 놓이는 칸을 재고(Chromium, 렌더와 같은 뷰포트), 칸마다 `칸 크기 × DPI`로 줄인 메타데이터 없는 JPEG를 만들어 그 지면의 `src`를 바꾼다.

    같은 사진이 크기가 다른 칸(표지 · 히어로 · 썸네일)에 놓이면 칸마다 다른 파일이 된다(같은 크기면 한 파일). 다 바꾼 뒤 받아 둔 원본 파일은 지운다 -
    PDF와 쪽 이미지에 원본(메타데이터 포함)이 들어갈 길이 남지 않는다. 결과: 보고용 숫자(파일 수 · 바이트 · 가장 큰 파일).

    H2(`graded` - garden 호만): 칸마다 틀의 `data-grade`(grade · gdn · gdnn · none)로 줄인 뒤 보정한다(`photo_fit.apply_grade`).
    같은 사진 · 같은 크기라도 보정 종류가 다르면 다른 파일이다. 사진 id = 작업 폴더의 파일 이름(목적지 경로의 끝 · 이 호 안에서 하나).
    보정본은 이 작업 폴더에만 있다(원본은 지운다 - 지금 판과 같다)."""
    from playwright.sync_api import sync_playwright

    photos = work / 'photos'
    originals = {p.name for p in photos.iterdir() if p.is_file()}
    made: dict[tuple, str] = {}
    sizes: list[tuple] = []
    slots = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_context(viewport=VIEWPORT).new_page()
            for f in page_files:
                page.goto(f.as_uri(), wait_until='networkidle')
                boxes = page.evaluate(IMG_BOX_JS)
                html = f.read_text(encoding='utf-8')
                tags = list(IMG_SRC_RE.finditer(html))
                if [m.group(2) for m in tags] != [b['src'] for b in boxes]:
                    raise StopError(f'지면의 사진 칸을 HTML과 맞출 수 없다 ({f.name})')
                new_srcs = []
                for b in boxes:
                    name = b['src'].rsplit('/', 1)[-1]
                    if not b['src'].startswith('../photos/') or name not in originals:
                        raise StopError(f'채운 지면의 이미지 경로가 작업 폴더의 사진이 아니다 ({f.name}: {b["src"]})')
                    grade = None
                    if graded:
                        grade = b.get('grade')
                        if grade not in GRADES:
                            raise StopError(f'garden 사진 칸의 보정 종류가 틀의 넷 밖이다 ({f.name}: {grade!r})')
                    try:
                        data, (w, h) = fit_photo((photos / name).read_bytes(), (b['w'], b['h']), dpi, quality, b['fit'],
                                                 grade=grade, photo_id=name if graded else '')
                    except PhotoFitError as e:
                        raise StopError(f'사진을 지면에 맞출 수 없다 ({f.name}: {e})') from None
                    if metadata_found(data):
                        raise StopError(f'줄인 사진에 메타데이터가 남았다 ({f.name}: {metadata_found(data)})')
                    key = (name, w, h) if grade is None else (name, w, h, grade)
                    if key not in made:
                        made[key] = ascii_name(f'{name.rsplit(".", 1)[0]}-fit-{w}x{h}.jpg' if grade is None
                                               else f'{name.rsplit(".", 1)[0]}-fit-{w}x{h}-{grade}.jpg')
                        (photos / made[key]).write_bytes(data)
                        sizes.append((w, h, len(data)))
                    new_srcs.append(f'../photos/{made[key]}')
                    slots += 1
                it = iter(new_srcs)
                f.write_text(IMG_SRC_RE.sub(lambda m: m.group(1) + next(it) + m.group(3), html), encoding='utf-8', newline='\n')
        finally:
            browser.close()
    for name in originals:
        (photos / name).unlink()
    return {'dpi': dpi, 'quality': quality, 'slots': slots, 'summary': summarize(sizes)}


def size_report(pdf: bytes, images: list[bytes], photo_report: dict[str, Any]) -> dict[str, Any]:
    """크기 보고(R85-3) - 디지털 PDF · 쪽 이미지 합계 · 가장 큰 쪽 이미지 · 줄인 사진. 숫자만(이름 · id 없음)."""
    page_sizes = [(*jpeg_size(b), len(b)) for b in images]
    return {'pdfMb': round(len(pdf) / MB, 2), 'pdfLimitMb': DIGITAL_PDF_MAX_MB,
            'pageImages': summarize(page_sizes), 'photos': photo_report}


def assert_pdf_within_limit(pdf: bytes, limit_mb: float = DIGITAL_PDF_MAX_MB) -> None:
    """호 단위 검사(74-h5b ④) - 디지털 PDF가 한도를 넘으면 업로드 전에 멈춘다."""
    size_mb = len(pdf) / MB
    if size_mb > limit_mb:
        raise StopError(f'디지털 PDF가 크기 한도를 넘는다 ({size_mb:.2f}MB > 한도 {limit_mb:g}MB) - 올리지 않는다')


# ---------------------------------------------------------------------------
# 렌더 (Playwright)
# ---------------------------------------------------------------------------

def render_pages(page_files: list[Path], image_width: int = IMAGE_WIDTH_PX, jpeg_quality: int = JPEG_QUALITY,
                 with_png: bool = False, sides: Optional[list] = None) -> list[dict[str, Any]]:
    """지면마다: 검사 -> PDF 한 쪽 -> 이미지 한 장. 검사 결과는 렌더를 실패시키지 않는다.

    `with_png`이면 같은 렌더 결과(같은 페이지 · 같은 배율)에서 PNG도 한 장 더 찍는다(R50-7 쪽 그림 - 새 의존성 없이 Playwright 그대로).
    H3 `sides`(garden 호만 - 지면마다 쪽 짝): garden 검사(`garden_page.audit_garden` - 테마 판면 · 하한 10mm · 6.45pt · 질감 대비 · 글자 상자 겹침)
    + 지금 판 검사의 깨진 그림 · 잘림 · 숨김 + 끼임 검사(`leak`). 디자인 대조는 디자인 상수(check.py)로 같은 JS를 한 번 더."""
    from playwright.sync_api import sync_playwright

    if sides is not None:
        return _render_pages_garden(page_files, sides, image_width, jpeg_quality, with_png)
    design_js = design_audit_js(TOOLS_DIR)
    results: list[dict[str, Any]] = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            context = browser.new_context(viewport=VIEWPORT, device_scale_factor=image_width / A4_WIDTH_CSS_PX)
            for f in page_files:
                page = context.new_page()
                page.goto(f.as_uri(), wait_until='networkidle')
                findings = audit_page(page)
                compare = compare_with_design(page, design_js, findings)
                mark_original_overset(page, findings)
                pdf = page.pdf(
                    width='210mm', height='297mm', print_background=True,
                    margin={'top': '0', 'right': '0', 'bottom': '0', 'left': '0'},
                    prefer_css_page_size=True,
                )
                image = page.locator('body').screenshot(type='jpeg', quality=jpeg_quality)
                png = page.locator('body').screenshot(type='png') if with_png else None
                page.close()
                results.append({'file': f.name, 'pdf': pdf, 'image': image, 'png': png, 'findings': findings, 'design': compare})
        finally:
            browser.close()
    return results


GARDEN_EXTRA_KINDS = ('broken-image', 'clipped', 'hidden')   # 지금 판 EXTRA_JS에서 garden에도 거는 것(판면 · 글자 겹침은 garden 검사가 맡는다)


def _render_pages_garden(page_files: list[Path], sides: list, image_width: int, jpeg_quality: int, with_png: bool) -> list[dict[str, Any]]:
    from playwright.sync_api import sync_playwright
    from page_audit import EXTRA_JS

    if len(sides) != len(page_files):
        raise StopError(f'쪽 짝 수({len(sides)})와 지면 수({len(page_files)})가 다르다')
    theme = garden_page.theme_values()
    audit_js = garden_page.designer_audit_js()
    results: list[dict[str, Any]] = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            context = browser.new_context(viewport=VIEWPORT, device_scale_factor=image_width / A4_WIDTH_CSS_PX)
            for f, side in zip(page_files, sides):
                page = context.new_page()
                page.goto(f.as_uri(), wait_until='networkidle')
                findings = garden_page.audit_garden(page, side, theme, audit_js)
                compare = garden_page.compare_with_designer(page, side, audit_js, findings)
                findings += [x for x in page.evaluate(EXTRA_JS) if x['k'] in GARDEN_EXTRA_KINDS]
                fonts = garden_page.leak_check(page)
                findings += [{'k': 'leak', 't': name} for name in fonts['leaks']]
                mark_original_overset(page, findings)
                pdf = page.pdf(width='210mm', height='297mm', print_background=True,
                               margin={'top': '0', 'right': '0', 'bottom': '0', 'left': '0'}, prefer_css_page_size=True)
                image = page.locator('body').screenshot(type='jpeg', quality=jpeg_quality)
                png = page.locator('body').screenshot(type='png') if with_png else None
                page.close()
                results.append({'file': f.name, 'pdf': pdf, 'image': image, 'png': png, 'findings': findings, 'design': compare,
                                'fontsUsed': fonts['used'], 'side': side})
        finally:
            browser.close()
    return results


def merge_pdf(pdfs: list[bytes]) -> tuple[bytes, list[int]]:
    """지면별 PDF의 첫 쪽만 이어 한 권으로. (PDF, 지면별 원래 쪽 수) - 쪽 수가 1이 아니면 호출부가 알린다."""
    from pypdf import PdfReader, PdfWriter

    writer = PdfWriter()
    counts: list[int] = []
    for data in pdfs:
        reader = PdfReader(io.BytesIO(data))
        counts.append(len(reader.pages))
        writer.add_page(reader.pages[0])
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), counts


def clipped_original_slots(composition: Composition) -> tuple:
    """이 호에서 원문이 놓이는 표지 표제 슬롯 - 표제가 이 달의 말(원문)로 바뀐 호만."""
    return ('@cover.headline',) if composition.report.get('coverHeadlineFrom') == 'quote' else ()


def gate_failure(audit: dict[str, Any], issue_id: str) -> Optional[str]:
    """지면 검사 결과가 렌더를 멈춰야 하는가 - 멈춰야 하면 사유(호 · 지면 · 상자 · 넘친 높이), 아니면 None.
    `render_issue`와 로컬 시험 호(`local_volumes.py`)가 **같은 이 함수**로 가른다.

    - 원문이 잘렸다(`originalClipped`, R29-3)
    - 원문 필드가 든 상자가 넘쳤다(`originalOverset`, R49-1)
    - 92-(R152-2): 넘침 · 잘림 · 겹침 중 처리 길이 '실패'인 것(`blocked` - 자리가 정해진 지면의 넘침 · 겹침 · 틀 안전망 밖의 숨김 잘림),
      또는 되받기 뒤에도 '되받기' 길의 결과가 남았다. 사유는 지면 · 칸 종류 · 수뿐(원문 · id 0). 기록만 남는 넘침은 없다.
    """
    reasons: list[str] = []
    if audit['originalClipped']:
        reasons.append(f"원문이 지면에서 잘렸다 (호 {issue_id}): " + '; '.join(
            f"{c['n']}쪽 {c['stem']} 슬롯 {c.get('slot')} 「{c.get('t')}」 (필요 {c.get('need')}px / 가용 {c.get('have')}px)" for c in audit['originalClipped']))
    if audit['originalOverset']:
        reasons.append(f"원문 필드가 든 상자가 판면을 넘었다 (호 {issue_id}): " + '; '.join(
            f"{c['n']}쪽 {c['stem']} 상자 {c.get('t')} (내용 {c.get('need')}px / 상자 {c.get('have')}px, 원문 슬롯 {', '.join(c['originalSlots'])})"
            for c in audit['originalOverset']))
    blocked = audit.get('blocked', [])
    if blocked:
        reasons.append('넘침 · 잘림 · 겹침을 받을 길이 없는 칸이 있다(옮길 수 없는 자리): ' + '; '.join(
            f"{b['n']}쪽 {b['stem']} {b['k']}" + (f" - 글꼴에 없는 글자 {' · '.join(b['chars'])}" if b.get('chars') else '') for b in blocked))
    left = audit.get('feedbackLeft', [])
    if left:
        reasons.append('되받기 길의 넘침 · 겹침이 남았다: ' + '; '.join(f"{b['n']}쪽 {b['stem']} {b['k']}" for b in left))
    return ' | '.join(reasons) if reasons else None


def audit_summary(composition: Composition, results: list[dict[str, Any]], issue_id: str) -> dict[str, Any]:
    pages = []
    totals: dict[str, int] = {}
    originals: list[dict[str, Any]] = []
    recorded: list[dict[str, Any]] = []
    overset_originals: list[dict[str, Any]] = []
    extra = clipped_original_slots(composition)
    routed: list[tuple] = []
    blocked: list[dict[str, Any]] = []
    feedback_pages: set[int] = set()
    feedback_left: list[dict[str, Any]] = []
    for n, (spec, res) in enumerate(zip(composition.pages, results), 1):
        for f in res['findings']:
            totals[f['k']] = totals.get(f['k'], 0) + 1
        originals += [{'n': n, 'stem': spec.stem, **f} for f in original_clipped(res['findings'], extra)]
        recorded += [{'n': n, 'stem': spec.stem, **f} for f in recorded_clipped(res['findings'], extra)]
        overset_originals += [{'n': n, 'stem': spec.stem, **f} for f in original_overset(res['findings'])]
        pages.append({'n': n, 'stem': spec.stem, 'findings': res['findings'], 'designAudit': res['design']})
        # 92- 처리 길 - 원문 잘림 · 원문 상자 넘침은 위 두 목록이 이미 막으므로 여기서 다시 세지 않는다(같은 결과를 두 번 막지 않게)
        movable = has_items(spec)
        routed.append((n, spec.stem, movable, res['findings']))
        for f in res['findings']:
            way = route(f, movable, extra)
            if way == 'fail' and not (f['k'] == 'clipped' or (f['k'] == 'overset' and f.get('originalSlots'))):
                blocked.append({'n': n, 'stem': spec.stem, 'k': f['k'], **({'chars': f['chars']} if f.get('chars') else {})})
            elif way == 'feedback':
                feedback_pages.add(n)
                feedback_left.append({'n': n, 'stem': spec.stem, 'k': f['k']})
    return {
        'issueId': issue_id,
        'theme': composition.theme,
        'note': '넘침 · 잘림 · 겹침은 되받기 · 실패 · 틀 축소로 처리한다(92-, oversetByPage). 그 밖의 기준(대비 · 활자 크기 · 깨진 그림)은 기록한다 - 운영자가 보고 판단한다',
        'totals': totals,
        'designAuditSame': all(p['designAudit'].get('same', True) for p in pages),
        'originalClipped': originals,
        'originalOverset': overset_originals,
        'recordedClipped': recorded,
        # 92-(R152-2) - 넘침 · 잘림 · 겹침의 처리 길. 숫자 · 지면 이름 · 종류만(원문 · id 0)
        'oversetByPage': overset_by_page(routed, extra),
        'blocked': blocked,
        'feedbackPages': sorted(feedback_pages),
        'feedbackLeft': feedback_left,
        'pages': pages,
    }


# ---------------------------------------------------------------------------
# 명령
# ---------------------------------------------------------------------------

def connect() -> tuple[Api, str, list[str]]:
    url = os.environ.get('ONDOLOG_SUPABASE_URL', '')
    key = os.environ.get('ONDOLOG_SUPABASE_SERVICE_ROLE_KEY', '')
    if not url:
        raise StopError('환경변수 ONDOLOG_SUPABASE_URL이 없다')
    if not key:
        raise StopError('환경변수 ONDOLOG_SUPABASE_SERVICE_ROLE_KEY가 없다')
    linked = LINKED_PROJECT_FILE.read_text(encoding='utf-8') if LINKED_PROJECT_FILE.exists() else None
    ref = assert_development_project(url, linked)
    return Api(url, key), ref, [key]


def compose_and_draw(api: Any, issue_id: str, out: Path, allow_published: bool, image_width: int = IMAGE_WIDTH_PX,
                     jpeg_quality: int = JPEG_QUALITY, say=print, theme: Optional[str] = None, placement: Optional[Path] = None) -> dict[str, Any]:
    """읽기 + 지면 짜기 + 그리기(되받기 포함) + 로컬 파일. **원격에 쓰지 않는다**(`api`에서 select · select_all · storage_get만 부른다).
    `allow_published`는 88-b `--local-only`만 참 - 다른 모드의 "이미 발행된 호" 거부는 그대로다."""
    issues = api.select('issues', f'select=*&id=eq.{urllib.parse.quote(issue_id)}')
    if not issues:
        raise StopError(f'없는 호다 ({issue_id})')
    issue = issues[0]
    couples = api.select('couples', f"select=id,status,nickname,magazine_theme,subscription_tier,user_a_id,user_b_id&id=eq.{issue['couple_id']}")
    if not couples:
        raise StopError(f"호의 커플이 없다 ({issue['couple_id']})")
    couple = couples[0]
    if theme is not None:
        # H3 - garden은 고를 수 있는 테마일 뿐(기본 전환은 H4 PM 승인 뒤 · DB `magazine_theme` 값 범위는 바꾸지 않는다 - 마이그레이션 0).
        # 읽기 전용 로컬 렌더(`--local-only --theme garden`)에서만 이 호를 garden으로 짠다(행 변경 0)
        if theme not in (GARDEN_THEME, ink_page.INK_THEME) or not allow_published:
            raise StopError('--theme는 garden · ink만, 읽기 전용 로컬 렌더(--local-only)에서만 받는다')
        couple = {**couple, 'magazine_theme': theme}
    if not has_test_mark(couple.get('nickname')):
        raise StopError(f"렌더 명령은 시험 커플에만 돈다 - couples.nickname에 '{TEST_MARK}'가 없다 (couple {couple['id']})")
    if issue.get('published_at') is not None and not allow_published:
        raise StopError(f'이미 발행된 호다 - 렌더는 발행 전에 한 번이다 ({issue_id})')

    corners = api.select('corners', f'select=*&issue_id=eq.{issue_id}&order=seq.asc')
    if allow_published:
        # 발행된 호의 코너는 status가 published다(022 fn_publish_issue) - 읽기 전용 렌더는 그 내용을 그대로 ready로 보고 짠다(행은 바꾸지 않는다)
        corners = [{**c, 'status': 'ready'} if c.get('status') == 'published' else c for c in corners]
    if not any(c.get('status') == 'ready' for c in corners):
        raise StopError(f'ready 코너가 없어 지면을 만들지 않는다 ({issue_id})')
    try:
        assert_edition(couple.get('magazine_theme'), corners)
    except ComposeError as e:
        raise StopError(str(e)) from None
    dpi = read_digital_dpi(api)   # 74-h5b - 읽지 못하면 여기서 멈춘다(작업 폴더를 만들기 전)
    names = couple_names(api, couple)
    materials = collect_materials(api, issue, couple)

    work = out / 'work'
    if is_ink(couple.get('magazine_theme')):   # m20-i1 ② - ink는 읽기만 하는 로컬 렌더에서만(원격에 올리는 길에 닿지 않는다)
        if not allow_published:
            raise StopError('ink는 읽기 전용 로컬 렌더(--local-only)에서만 그린다')
        return draw_ink_issue(api, issue, couple, names, corners, materials, out, work, dpi, image_width, jpeg_quality, say, placement)
    if placement is not None:
        raise StopError('--placement는 ink 호에서만 받는다')
    templates = load_templates(pages_dir_for(couple.get('magazine_theme')))
    photo_box: dict[str, Any] = {}

    def compose_fn() -> Composition:
        return compose_issue(issue, couple, names, corners, materials)

    def draw(comp: Composition) -> tuple:
        garden = is_garden(comp.theme)
        prepare_work(work, comp.theme)
        settle_cover(comp, templates, work, say)
        files = build_pages(comp, templates, work, issue, lambda dest: api.storage_get(MAGAZINE_BUCKET, dest))
        if garden:
            photo_box['fit'] = garden_page.apply_fit(files, VIEWPORT)   # H3 ④ - data-fit(고정 글자)를 재서 HTML에 쓴다
        photo_box['report'] = fit_photos(files, work, dpi, graded=garden)   # H2 - garden만 보정
        results = render_pages(files, image_width, jpeg_quality, sides=[p.side for p in comp.pages] if garden else None)
        return files, results, audit_summary(comp, results, issue_id)

    try:
        composition, files, results, audit_pre, feedback = render_with_feedback(compose_fn, draw, say=say)
    except ComposeError as e:
        raise StopError(f'지면을 짤 수 없다: {e}') from None
    except FeedbackStop as e:
        raise StopError(f'렌더 되받기로 넘침을 풀지 못했다: {e}') from None
    composition.report['renderFeedback'] = feedback   # 88-b - 숫자만(되받기 횟수 · 종류별 옮김 · 싣지 않음)
    note_measure_env(composition, say)

    return finish_drawing(issue, composition, results, audit_pre, feedback, photo_box.get('report', {}), out, image_width)


def draw_ink_issue(api: Any, issue: dict, couple: dict, names: list, corners: list, materials: dict, out: Path, work: Path, dpi: float,
                   image_width: int, jpeg_quality: int, say=print, placement: Optional[Path] = None) -> dict[str, Any]:
    """ink 호 - 지면에 필요한 두 값(사귄 날 · 이 커플이 발행한 호)을 더 읽고(읽기만) `ink_page.compose_and_draw`로 그린다."""
    more = api.select('couples', f"select=relationship_start_date&id=eq.{issue['couple_id']}")
    issued = api.select('issues', f"select=issue_type,period_start,period_end,published_at&couple_id=eq.{issue['couple_id']}&published_at=not.is.null")
    couple = {**couple, 'relationship_start_date': more[0].get('relationship_start_date') if more else None}
    numbered = {**issue, 'ordinal': ink_compose.issue_ordinal(issue, issued)}
    try:
        book = ink_placement.open_book(issue['id'], placement)
    except ink_placement.PlacementError as e:
        raise StopError(str(e)) from None
    try:
        drawn = ink_page.compose_and_draw(lambda: compose_issue(numbered, couple, names, corners, materials), work, issue,
                                          lambda dest: api.storage_get(MAGAZINE_BUCKET, dest), dpi, image_width, jpeg_quality, PHOTO_JPEG_QUALITY, say, book=book)
    except ComposeError as e:
        raise StopError(f'지면을 짤 수 없다: {e}') from None
    except ink_page.InkError as e:
        raise StopError(f'ink 지면을 그릴 수 없다: {e}') from None
    (out / 'placement.json').write_text(drawn['placement'], encoding='utf-8', newline='\n')   # 다시 찍을 때 `--placement`로 받는다
    if placement is None:
        ink_placement.layout_file(issue['id']).unlink(missing_ok=True)   # 배치가 끝났다 - 사진을 읽은 값은 남기지 않는다
    drawn['composition'].report['ink']['placement']['way'] = book.way
    drawn['composition'].report['renderFeedback'] = drawn['settled']
    result = finish_drawing(issue, drawn['composition'], drawn['results'], drawn['audit'], drawn['settled'], drawn['photos'], out, image_width)
    assert_pdf_within_limit(result['pdf'])
    return result


def finish_drawing(issue: dict, composition: Composition, results: list, audit_pre: dict, feedback: Any, photo_report: dict, out: Path, image_width: int) -> dict[str, Any]:
    """그린 뒤 - 멈춤 판정 · 한 권 PDF · 로컬 파일(모든 테마가 같은 길)."""
    issue_id = issue['id']
    pdf, page_counts = merge_pdf([r['pdf'] for r in results])
    failure = gate_failure(audit_pre, issue_id)   # 원문이 잘리거나 원문 상자가 넘친 지면은 만들지 않는다(R29-3 · R49-1) - 운영자가 본다
    if failure:
        raise StopError(failure)
    extra = [(n, c) for n, c in enumerate(page_counts, 1) if c != 1]
    if extra:
        raise StopError(f'한 지면이 PDF 한 쪽에 들어가지 않는다 (지면, 쪽 수): {extra}')
    counted = pdf_page_count(pdf)
    if counted != len(results):
        raise StopError(f'PDF 쪽 수({counted})와 지면 수({len(results)})가 다르다')
    images = [r['image'] for r in results]
    for i, img in enumerate(images, 1):
        width, _ = jpeg_size(img)
        if width != image_width:
            raise StopError(f'{i}쪽 이미지 가로가 {width}px이다 (기대 {image_width}px)')

    pdf_name = ascii_name('issue.pdf')
    (out / pdf_name).write_bytes(pdf)
    image_names = [ascii_name(f'page-{i:02d}.jpg') for i in range(1, len(images) + 1)]
    for name, img in zip(image_names, images):
        (out / name).write_bytes(img)
    (out / 'audit.json').write_text(json.dumps(audit_pre, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (out / 'compose.json').write_text(json.dumps({
        'issueId': issue_id, 'report': composition.report, 'sentences': composition.sentences,
        'shownPhotos': composition.shown_photos,
    }, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return {'issue': issue, 'composition': composition, 'audit': audit_pre, 'pdf': pdf, 'pdfName': pdf_name, 'images': images,
            'imageNames': image_names, 'photoReport': photo_report, 'feedback': feedback}


def render_issue(api: Api, issue_id: str, image_width: int = IMAGE_WIDTH_PX, jpeg_quality: int = JPEG_QUALITY,
                 say=print) -> dict[str, Any]:
    """초안 호 하나를 렌더하고 올린다(운영자 명령 3). 발행된 호는 거부한다."""
    out = OUT_ROOT / issue_id
    drawn = compose_and_draw(api, issue_id, out, allow_published=False, image_width=image_width, jpeg_quality=jpeg_quality, say=say)
    return upload_render(api, issue_id, out, drawn, say)


def upload_render(api: Api, issue_id: str, out: Path, drawn: dict[str, Any], say=print) -> dict[str, Any]:
    """버킷 업로드 + issues 세 필드 - **쓰는 경로는 여기 한 곳**. `--local-only`는 이 함수를 부르지 않는다."""
    issue, composition, audit = drawn['issue'], drawn['composition'], drawn['audit']
    pdf, pdf_name, images, image_names = drawn['pdf'], drawn['pdfName'], drawn['images'], drawn['imageNames']
    sizes = size_report(pdf, images, drawn['photoReport'])
    say(json.dumps({'sizes': sizes}, ensure_ascii=False))
    assert_pdf_within_limit(pdf)   # 74-h5b ④ - 업로드 전에 멈춘다(로컬 산출물은 위에 남아 운영자가 본다)

    # 업로드 - 먼저 세 필드를 비운다(중간에 멎어도 낡은 값이 남지 않는다)
    folder = f"{issue['couple_id']}/{issue_id}/render"
    api.update('issues', f'id=eq.{issue_id}&published_at=is.null',
               {'pdf_digital_path': None, 'page_count': None, 'cover_path': None})
    api.storage_remove(MAGAZINE_BUCKET, [f'{folder}/{n}' for n in api.storage_list(MAGAZINE_BUCKET, folder)])
    api.storage_put(MAGAZINE_BUCKET, f'{folder}/{pdf_name}', pdf, 'application/pdf')
    for name, img in zip(image_names, images):
        api.storage_put(MAGAZINE_BUCKET, f'{folder}/{name}', img, 'image/jpeg')

    updated = api.update('issues', f'id=eq.{issue_id}&published_at=is.null', {
        'pdf_digital_path': f'{folder}/{pdf_name}',
        'page_count': len(images),
        'cover_path': f'{folder}/{image_names[0]}',
    })
    if len(updated) != 1:
        raise StopError(f'issues 갱신이 한 행이 아니다 ({len(updated)})')

    report = {
        'issueId': issue_id,
        'theme': composition.theme,
        'pdf': str(out / pdf_name),
        'pdfBytes': len(pdf),
        'pageCount': len(images),
        'pages': [{'n': i, 'stem': s.stem, 'image': str(out / n), 'bytes': len(b), 'size': list(jpeg_size(b))}
                  for i, (s, n, b) in enumerate(zip(composition.pages, image_names, images), 1)],
        'audit': {'file': str(out / 'audit.json'), 'totals': audit['totals'], 'designAuditSame': audit['designAuditSame']},
        'compose': {'file': str(out / 'compose.json'), 'sentences': composition.report['sentences'],
                    'cover': composition.report['cover'], 'timelinePages': composition.report['timelinePages'],
                    # R84-1 · R84-2 - 숫자만(날짜 · id · 파일 이름 없음): 뺀 기사 수 · 대표 사진을 대체 규칙으로 정한 기사 수
                    'droppedArticles': composition.report['droppedArticles'],
                    'heroFallbackArticles': composition.report['heroFallbackArticles']},
        'renderFeedback': drawn['feedback'],   # 88-b - 숫자만(92-: 첫 그림의 oversetByPage 포함)
        'oversetByPage': audit['oversetByPage'],   # 92- 마지막 그림의 지면별 넘침 · 잘림 · 겹침 수 -> 처리 길(숫자만)
        'measureEnvWarnings': composition.report.get('measureEnvWarnings', []),   # 84-d2 R138-2 ① - 높이 표를 잰 환경과 다르면 경고(멈춤 아님)
        'sizes': sizes,
        'bucketPaths': [f'{folder}/{pdf_name}'] + [f'{folder}/{n}' for n in image_names],
        'issuesFields': {k: updated[0][k] for k in ('pdf_digital_path', 'page_count', 'cover_path')},
    }
    say(json.dumps(report, ensure_ascii=False, indent=2))
    return report


def local_summary(drawn: dict[str, Any], seconds: float) -> dict[str, Any]:
    """88-b `--local-only` 화면 요약 - 숫자만(호 id · 사용자 · 커플 · 주소 · 키 · 서명 URL · 원문 0). 비교용으로 발행본 쪽 수(issues 행 읽기)도 숫자로."""
    comp, audit = drawn['composition'], drawn['audit']
    stems = [p.stem for p in comp.pages]
    note = next((p.computed.get('note', {}) for p in comp.pages if p.stem == 'note'), {})
    return {
        'pageCount': len(drawn['images']),
        'publishedPageCount': drawn['issue'].get('page_count'),
        'timelinePages': comp.report.get('timelinePages'),
        'quotePages': comp.report.get('quotePages'),
        'quotesShown': sum(len(p.corner['payload']['main']) for p in comp.pages if p.stem == 'sw-quotes'),
        'notUsedLines': len([x for x in note.get('notUsed', []) if x != '모두 실었습니다']),
        'coverHeadlineFrom': comp.report.get('coverHeadlineFrom'),
        'coverQuoteRemoved': comp.report.get('coverQuoteRemoved'),
        'renderFeedback': drawn['feedback'],
        'oversetByPage': audit['oversetByPage'],   # 92- 숫자 · 지면 이름 · 종류만
        'originalOverset': len(audit['originalOverset']),
        'originalClipped': len(audit['originalClipped']),
        'seconds': round(seconds, 1),
    }


def render_local(api: ReadOnlyApi, issue_id: str, out: Path, image_width: int = IMAGE_WIDTH_PX, jpeg_quality: int = JPEG_QUALITY,
                 say=print, theme: Optional[str] = None, placement: Optional[Path] = None) -> dict[str, Any]:
    """88-b 읽기 전용 로컬 렌더 - 발행된 호도 받는다 · 업로드 0 · 행 변경 0 · 출력은 저장소 밖 `out`만. `upload_render`를 부르지 않는다."""
    import time as _time

    if not isinstance(api, ReadOnlyApi):
        raise StopError('읽기 전용 렌더는 ReadOnlyApi만 받는다')
    out = assert_outside_repo(out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = _time.monotonic()
    drawn = compose_and_draw(api, issue_id, out, allow_published=True, image_width=image_width, jpeg_quality=jpeg_quality,
                             say=lambda s: None, theme=theme, placement=placement)   # 중간 줄(표지 정리 등)도 화면에 내지 않는다 - 숫자 요약만
    summary = local_summary(drawn, _time.monotonic() - t0)
    say(json.dumps(summary, ensure_ascii=False))
    placed = drawn['composition'].report.get('ink', {}).get('placement')
    if placed:   # 파일이 없어 조용히 다른 길로 가는 일이 보이게(I2 라)
        say(f"사진 배치 - {ink_placement.WAYS[placed['way']]} (실은 자리 {placed['placed']} · 빈 자리 {len(placed['empty'])})")
    return summary


LOCAL_STOP_KINDS = (
    ('placement.json', '앞서 찍은 배치 파일을 쓸 수 없다'),
    ('배치 임시 파일', '사진을 읽은 값의 임시 파일을 쓸 수 없다'),
    ('되받기 길의 넘침', '되받기 뒤에도 넘침 · 겹침이 남았다'),   # 92- - 아래 '되받기'보다 먼저 본다
    ('되받기', '렌더 되받기로도 원문 상자 넘침을 풀지 못했다'),
    ('원문이 지면에서 잘렸다', '원문이 지면에서 잘렸다'),
    ('원문 필드가 든 상자가', '원문 상자가 판면을 넘었다'),
    ('받을 길이 없는 칸', '옮길 수 없는 칸이 넘치거나 겹쳤다'),
    ('지면을 짤 수 없다', '지면을 짤 수 없다(한 항목이 한 면보다 큼 등)'),
    ('이미 발행된 호', '이미 발행된 호'),
    ('없는 호', '호를 찾지 못했다'),
    ('시험 커플', '시험 커플이 아니다'),
    ('--out', '--out은 저장소 밖 폴더여야 한다'),
)


def local_stop_line(message: str) -> str:
    """`--local-only` 멈춤 한 줄 - 종류만(호 id · 원문 · 장소 · 정황 글 0). 자세한 사유는 `--out`의 audit.json(저장소 밖)에서 사람이 본다."""
    for needle, line in LOCAL_STOP_KINDS:
        if needle in message:
            return line
    return '렌더를 멈췄다'


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description='초안 호를 디지털 PDF + 페이지 이미지로 렌더한다(진짜 지면).')
    parser.add_argument('--issue-id', required=True)
    parser.add_argument('--image-width', type=int, default=IMAGE_WIDTH_PX)
    parser.add_argument('--jpeg-quality', type=int, default=JPEG_QUALITY)
    parser.add_argument('--local-only', action='store_true', help='88-b 읽기 전용 로컬 렌더(발행된 호도 받음 · 업로드 0 · 행 변경 0)')
    parser.add_argument('--out', help='--local-only 출력 폴더(저장소 밖만)')
    parser.add_argument('--theme', choices=[GARDEN_THEME, ink_page.INK_THEME], help='H3 - --local-only에서만: 이 호를 garden · ink 틀로 짠다(행 변경 0 · 기본 테마 전환 아님)')
    parser.add_argument('--placement', help='I2 라 - --local-only의 ink 호에서만: 앞서 찍은 결과 폴더의 placement.json. 사진을 다시 고르지 않는다')
    args = parser.parse_args(argv)
    if args.placement and not args.local_only:
        parser.error('--placement는 --local-only에서만 받는다')
    if args.local_only and not args.out:
        parser.error('--local-only에는 --out(저장소 밖 폴더)이 필요하다')
    if args.theme and not args.local_only:
        parser.error('--theme는 --local-only에서만 받는다(올리는 렌더는 couples.magazine_theme 그대로)')
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    secrets: list[str] = []
    try:
        api, ref, secrets = connect()
        print(redact(f'접속 대상: 개발 프로젝트 {DEVELOPMENT_PROJECT_NAME} - 확인됨 (프로젝트 ref는 출력하지 않는다)', secrets))
        if args.local_only:
            # 88-b - 읽기 함수 셋만 가진 감싸개만 넘긴다(쓰는 경로 `upload_render`는 이 갈래에 없다)
            render_local(ReadOnlyApi(api), args.issue_id, Path(args.out), args.image_width, args.jpeg_quality,
                         say=lambda s: print(redact(s, secrets)), theme=args.theme,
                         placement=Path(args.placement) if args.placement else None)
        else:
            render_issue(api, args.issue_id, args.image_width, args.jpeg_quality, say=lambda s: print(redact(s, secrets)))
    except StopError as e:
        if args.local_only:
            print(redact(f'멈춤: {local_stop_line(str(e))}', secrets), file=sys.stderr)
        else:
            print(redact(f'멈춤: {e}', secrets), file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
