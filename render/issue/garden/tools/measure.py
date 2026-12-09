import sys; sys.dont_write_bytecode = True  # tools/ 에 __pycache__ 를 남기지 않는다
"""garden 높이 실측 — measure.json(OFL판) · measure.reatic.json(REATIC판). README §10.

지금 판(v2.2.0) `tools/measure.py`와 **같은 방법 · 같은 키**로 garden 틀을 잰다 — 렌더러가 읽는 모양(키 이름 · 식)이 그대로다.
다른 점 셋:
  1) 렌더 PC 흉내(--grow, 기본 4): 상자 높이를 잴 때마다 글자를 담은 블록 상자에 줄 수 × N px를 더한 뒤 잰다
     → base · perLine에 렌더 PC의 줄 높이 차이가 들어간다(줄 수 표는 줄바꿈만 세므로 흉내와 무관). 흉내 없는 값은 --grow 0
  2) 서체판(--fontset ofl | reatic): REATIC 파일은 압축 밖(--reatic-dir)에서 가로채 건다 — 저장소에는 REATIC 0
  3) 판면 값 · 재단 하한(theme)과 큰 숫자 글자 상자(glyphBoxes)를 함께 적는다(A5 · R171-1)

사용 (저장소 루트에서):
  render/.venv/Scripts/python.exe render/issue/garden/tools/measure.py                 # → render/issue/garden/measure.json
  render/.venv/Scripts/python.exe render/issue/garden/tools/measure.py --fontset reatic --reatic-dir <폴더>   # → measure.reatic.json
산출을 렌더러가 읽는다 — 틀의 활자 · 폭 · 여백을 바꾸면 반드시 다시 잰다
"""
import argparse, json, pathlib, random
from playwright.sync_api import sync_playwright

GARDEN = pathlib.Path(__file__).resolve().parent.parent
RENDER = GARDEN.parent.parent            # render/issue/garden → render/
sys.path.insert(0, str(RENDER))
from slot_fill import fill  # noqa: E402

PAGES = GARDEN / 'pages'
TMP = PAGES / '_measure.html'
SAMPLE = '../images/sample/da_01.jpg'
STEP = 5
MAX_CHARS = 420
SAFETY_LINES = 1
GROW_N = 4

CORPUS = ' '.join([
    '창가 자리에 앉아 오래 이야기했다. 해가 질 때까지 아무 말 없이 있어도 좋았다. 커피가 식는 줄도 모르고 창밖만 한참 바라보았다.',
    '건너편 건물 유리에 노을이 번지는 것을 둘이 같이 보았다. 나가기 전에 한 잔씩 더 시켜서 천천히 마셨다. 계산하고 나오니 비가 그쳐 있었다.',
    '오늘 퇴근길에 비가 너무 많이 와서 우산을 쓰고도 바짓단이 다 젖었어. 그래도 네가 가방에 넣어 준 작은 우산이 있어서 끝까지 마음이 놓였고, 집에 와서야 고맙다는 말이 떠올랐어.',
    'ㅋㅋㅋ 진짜?? 나 지금 버스 탔어! 10분이면 도착해~ 먼저 들어가 있어 ㅎㅎ 아 그리고 우산 꼭 챙겨, 오늘 저녁 7시부터 비 온대.',
    '골목을 따라 걷다가 문 닫은 가게 앞에서 한참을 서 있었다. 셔터에 붙은 오래된 안내문의 글씨가 반쯤 바래 있었다. 그날의 공기가 오래 남았다.',
    '칼국수 좋지, 날씨도 쌀쌀해져서 딱 맞는 메뉴야. 일곱 시쯤 만나서 천천히 먹고, 소화도 시킬 겸 근처 골목을 한 바퀴 돌고 들어가자.',
    '내일 저녁은 어떻게 할까? 요즘 네가 일이 많아서 피곤해 보여서, 멀리 가지 말고 집 근처에서 조용히 먹으면 어떨까 해. 먹고 싶은 게 있으면 편하게 말해 줘.',
    '사진 속 우리는 생각보다 더 많이 웃고 있었다. 문을 열고 나서기 전에 잠깐 입구에 서 있었다. 내일도 비슷한 하루였으면 좋겠다고 적어 둔다.',
])
PLACES = ['홍대입구역', '연남동 카페 오월', '경의선숲길 연남동 구간', '성수동 대림창고 갤러리 앞 골목', '이름을 남기지 않은 곳',
          '망원한강공원 자전거 대여소', '서울숲 군마상 앞 잔디밭', 'CGV 용산아이파크몰 IMAX관']


def samples(n_chars, k=7):
    rnd = random.Random(n_chars * 7919)
    out = []
    for _ in range(k):
        start = rnd.randrange(0, len(CORPUS) - MAX_CHARS - 1)
        out.append(CORPUS[start:start + n_chars].strip() or CORPUS[:n_chars])
    return out


def place_samples(n_chars, k=7):
    rnd = random.Random(n_chars * 104729)
    pool = ' '.join(PLACES * 4)
    return [pool[s:s + n_chars].strip() or pool[:n_chars] for s in (rnd.randrange(0, len(pool) - 60) for _ in range(k))]


# 렌더 PC 흉내 — check.py GROW와 같은 규칙. 다시 걸 때는 앞서 더한 여백을 먼저 되돌린다
GROW_JS = r"""(n) => {
  document.querySelectorAll('[data-gpb]').forEach(e => { e.style.paddingBottom = e.dataset.gpb; e.removeAttribute('data-gpb'); });
  if (!n) return 0;
  const blocks = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let t; while ((t = w.nextNode())) { if (!t.textContent.trim()) continue; let e = t.parentElement;
    while (e && e !== document.body && ['inline', 'contents'].includes(getComputedStyle(e).display)) e = e.parentElement;
    if (e && e !== document.body) blocks.add(e); }
  const add = [...blocks].map(e => { const r = document.createRange(); r.selectNodeContents(e);
    return [e, new Set([...r.getClientRects()].filter(q => q.width >= 1).map(q => Math.round(q.bottom))).size]; });
  add.forEach(([e, l]) => { e.dataset.gpb = e.style.paddingBottom || ''; const cs = getComputedStyle(e);
    e.style.paddingBottom = (parseFloat(cs.paddingBottom) + l * n) + 'px'; });
  return add.length; }"""

LINES_JS = r"""
([sel, texts]) => {
  const el = document.querySelector(sel);
  const cs = getComputedStyle(el);
  let lh = parseFloat(cs.lineHeight);
  if (!Number.isFinite(lh)) { el.textContent = '가'; lh = el.getBoundingClientRect().height; }
  return texts.map(t => { el.textContent = t; const r = document.createRange(); r.selectNodeContents(el);
    return new Set([...r.getClientRects()].filter(q => q.width >= 1).map(q => Math.round(q.bottom))).size || 1; });
}
"""


def box_heights(page, sel, box, texts):
    out = []
    for t in texts:
        page.evaluate("([s, t]) => { document.querySelector(s).innerHTML = t; }", [sel, t])
        page.evaluate(GROW_JS, GROW_N)
        out.append(round(page.evaluate("b => document.querySelector(b).getBoundingClientRect().height", box), 1))
    page.evaluate(GROW_JS, 0)
    return out


def height(page, sel):
    page.evaluate(GROW_JS, GROW_N)
    h = round(page.evaluate("s => document.querySelector(s).getBoundingClientRect().height", sel), 1)
    page.evaluate(GROW_JS, 0)
    return h


def open_filled(page, template, corner, computed, bind, choose):
    html = fill((PAGES / template).read_text(encoding='utf-8'), corner, computed, bind, chooser=choose)
    TMP.write_text(html, encoding='utf-8')
    page.goto(TMP.as_uri(), wait_until='networkidle')
    page.evaluate('document.fonts.ready.then(() => true)')


def open_raw(page, template):
    page.goto((PAGES / template).as_uri(), wait_until='networkidle')
    page.evaluate('document.fonts.ready.then(() => true)')


def line_table(page, sel, sampler=samples, max_chars=MAX_CHARS, step=STEP):
    chars, lines = [], []
    prev = 0
    for c in range(step, max_chars + 1, step):
        texts = [t for n in range(prev + 1, c + 1, max(1, step // 5)) for t in sampler(n, 3)]
        got = page.evaluate(LINES_JS, [sel, texts])
        chars.append(c); lines.append(max(got))
        prev = c
    safe = [l + SAFETY_LINES if (l >= 2 or (i + 1 < len(lines) and lines[i + 1] >= 2)) else l for i, l in enumerate(lines)]
    return {'chars': chars, 'lines': safe, 'sampledLines': lines}


def fit_box(page, sel, box, unit):
    texts = ['<br>'.join([unit] * n) for n in (1, 2, 3, 4)]
    h = box_heights(page, sel, box, texts)
    steps = [h[i + 1] - h[i] for i in range(3)]
    per = round(max(steps), 1)
    straight = max(steps) - min(steps) <= 1
    return {'base': round(h[0] - per, 1), 'perLine': per, 'straight': straight, 'measured1to4': h}


def stop(photos, memo=None, caption=None, place='홍대입구역'):
    return {'seq': 0, 'time': '14:20', 'placeName': place,
            'photos': [{'path': SAMPLE} for _ in range(photos)],
            'photoLabel': f'{photos} / {photos}' if photos else '',
            'userNotes': [{'text': memo, 'authorName': '세준'}] if memo else [],
            'aiCaption': caption}


def tl_choose(names, scope):
    if 'photos-0' in names:
        return f"photos-{min(len(scope.get('photos') or []), 3)}"
    return None


def timeline(page):
    def load(st):
        corner = {'header': {}, 'payload': {'articles': [{'featured': True, 'stops': [st]}]}}
        open_filled(page, 'da-timeline.html', corner, {'da': {}}, {'featured': 0, 'i': 0}, tl_choose)

    load(stop(1, memo='가'))
    geo = page.evaluate("""() => { const s = document.querySelector('.stops'); const it = s.firstElementChild; const cs = getComputedStyle(it);
        return [s.getBoundingClientRect().height, parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop)]; }""")
    out = {'capacity': round(geo[0], 1), 'stopPadding': round(geo[1], 1)}
    out['memoLines'] = line_table(page, '[data-repeat] > * p.mb')
    load(stop(0, caption='가'))
    out['captionLines'] = line_table(page, '[data-repeat] > * [data-slot=".aiCaption"]')
    left = '[data-repeat] > * > div:first-child'
    load(stop(1, memo='가'))
    out['placeLines'] = line_table(page, left + ' [data-slot=".placeName"]', place_samples, 40, 2)
    H = "s => { const d = document.querySelector(s); return d.lastElementChild.getBoundingClientRect().bottom - d.getBoundingClientRect().top; }"

    def left_h():
        page.evaluate(GROW_JS, GROW_N); h = page.evaluate(H, left); page.evaluate(GROW_JS, 0); return h
    hs = []
    for n in (1, 2, 3):
        page.evaluate("([s, n]) => { document.querySelector(s).innerHTML = Array(n).fill('가').join('<br>'); }", [left + ' [data-slot=".placeName"]', n])
        hs.append(left_h())
    per = round(hs[1] - hs[0], 1)
    cfg = {}
    for key, n_ph, place in (('placeLabel', 1, '가'), ('placeNoLabel', 0, '가'), ('noPlaceLabel', 1, ''), ('noPlaceNoLabel', 0, '')):
        load(stop(n_ph, memo='가', place=place))
        cfg[key] = round(left_h(), 1)
    out['left'] = {**cfg, 'placeLine': per,
                   'formula': '왼쪽 단 = (장소 있음/없음 x 사진 라벨 있음/없음의 값) + placeLine x (장소 줄 수 - 1). 사진 0이면 라벨이 빠진다'}
    right = '[data-repeat] > * > div:last-child'
    out['right'] = {}
    for n in range(4):
        load(stop(n, memo='가'))
        memo_box = fit_box(page, '[data-repeat] > * p.mb', right, '가')
        load(stop(n, caption='가'))
        cap_box = fit_box(page, '[data-repeat] > * [data-slot=".aiCaption"]', right, '가')
        load(stop(n))
        out['right'][f'photos-{n}'] = {'memo': memo_box, 'caption': cap_box, 'none': height(page, right)}
    return out


def quotes(page):
    def turn(i, t):
        return {'speaker': '세준' if i % 2 == 0 else '서영', 'text': t, 'at': '2026-09-22T09:20:00+09:00'}

    def conv(texts, ctx='아침 출근길에 오간 대화'):
        return {'context': ctx, 'attribution': {'display': '2026.09.22 09:20, 아침 대화 중', 'at': '09.22 09:20'},
                'turns': [turn(i, t) for i, t in enumerate(texts)]}

    def load(mains, subs=()):
        corner = {'header': {}, 'payload': {'main': mains, 'sub': [{'speaker': '서영', 'text': s, 'attribution': {'at': '09.11 23:40'}} for s in subs]}}
        open_filled(page, 'sw-quotes.html', corner, {}, {}, lambda n, s: None)

    out = {}
    load([conv(['가', '가'])])
    sel_odd = '[data-repeat="payload.main"] > * [data-repeat=".turns"] > *:nth-child(1) p'
    sel_even = '[data-repeat="payload.main"] > * [data-repeat=".turns"] > *:nth-child(2) p'
    out['turnLines'] = {'odd': line_table(page, sel_odd), 'even': line_table(page, sel_even),
                        'note': '홀수 턴은 판면 폭(179mm), 짝수 턴은 18mm 들여써 161mm - 짝수 턴이 더 일찍 꺾인다'}
    ctx_sel = '[data-repeat="payload.main"] > * [data-slot=".context"]'
    out['contextLines'] = line_table(page, ctx_sel, max_chars=160)
    box = '[data-repeat="payload.main"] > *'
    load([conv(['가'])])
    one = fit_box(page, sel_odd, box, '가')
    ctx = fit_box(page, ctx_sel, box, '가')
    load([conv(['가', '가'])])
    two = height(page, box)
    load([conv(['가'])])
    single = height(page, box)
    per_turn = round(two - single, 1)
    out['conversation'] = {'base': round(single - per_turn - ctx['perLine'], 1), 'perTurn': per_turn, 'turnLine': one['perLine'],
                           'contextLine': ctx['perLine'],
                           'formula': '대화 = base + contextLine x 정황 줄 수 + Σ턴(perTurn + turnLine x (그 턴 줄 수 - 1))'}
    caps = {}
    for label, subs in (('sub0', []), ('sub1-3', ['오늘 고생했어 진짜', '잘 자', '사랑해']), ('sub4-6', ['오늘 고생했어 진짜'] * 6)):
        load([conv(['가'])], subs)
        page.evaluate(GROW_JS, GROW_N)
        caps[label] = page.evaluate("""() => {
          const top = document.querySelector('.flow').getBoundingClientRect().top;
          const sub = document.querySelector('.subs'); const note = document.querySelector('.note');
          const limit = sub ? sub.getBoundingClientRect().top : note.getBoundingClientRect().top;
          return Math.floor(limit - 16 - top); }""")
        page.evaluate(GROW_JS, 0)
    out['capacity'] = caps
    out['subLines'] = None
    return out


def article(page):
    def choose_none(names, scope):
        return 'hero-none' if 'hero-none' in names else None

    def choose_photo(names, scope):
        return 'hero-photo' if 'hero-photo' in names else None

    def load(choose, stops, photos=()):
        art = {'featured': False, 'title': '메모만 남은 하루', 'dateOn': '2026-09-20', 'stops': stops, 'recalled': False}
        corner = {'header': {}, 'payload': {'articles': [{'featured': True, 'stops': []}, art]}}
        computed = {'da': {'articleStops': stops, 'articlePhotos': list(photos), 'articleHero': SAMPLE, 'articleNo': '02',
                           'articleRoute': '망원동 → 합정', 'articleStopCount': len(stops) or 1, 'articlePhotoNote': '그날 남은 사진 3장'}}
        open_filled(page, 'da-article.html', corner, computed, {'featured': 0, 'i': 1}, choose)

    out = {}
    load(choose_none, [stop(0, memo='가')])
    out['stopMemoLines'] = line_table(page, '.art-stop p.mb')
    box = '[data-repeat="@da.articleStops"] > *'
    out['stopMemo'] = fit_box(page, '.art-stop p.mb', box, '가')
    load(choose_none, [stop(0, caption='가')])
    out['stopCaption'] = fit_box(page, '.art-stop [data-slot=".aiCaption"]', box, '가')
    load(choose_none, [stop(0, memo='가')])
    out['stopLeft'] = fit_box(page, '.art-stop [data-slot=".placeName"]', '.art-stop-l', '가')
    out['stopPadding'] = round(page.evaluate("""s => { const r = document.querySelector(s); const cs = getComputedStyle(r);
        return parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth); }""", box), 1)
    out['stopsCapacity'] = round(page.evaluate("s => document.querySelector(s).getBoundingClientRect().height", '[data-repeat="@da.articleStops"]'), 1)
    out['photoCaption'] = {}
    for n in (1, 2, 3):
        photos = [{'path': SAMPLE, 'caption': '가', 'authorName': '세준', 'aiCaption': ''}] + \
                 [{'path': SAMPLE, 'caption': '', 'authorName': '', 'aiCaption': ''} for _ in range(n - 1)]
        load(choose_photo, [stop(1)], photos)
        sel = '[data-repeat="@da.articlePhotos"] > *:first-child .cap.memo > span[data-slot=".caption"]'
        lines = line_table(page, sel, max_chars=300)
        memo_box = fit_box(page, sel, '[data-repeat="@da.articlePhotos"] > *:first-child .cap.memo', '가')
        page.evaluate(GROW_JS, GROW_N)
        room = page.evaluate("""() => { const p = document.querySelector('[data-repeat="@da.articlePhotos"] > *:first-child .ph');
            return Math.floor(document.querySelector('.pics').getBoundingClientRect().bottom - p.getBoundingClientRect().bottom); }""")
        page.evaluate(GROW_JS, 0)
        out['photoCaption'][str(n)] = {'memoLines': lines, 'memoBlock': memo_box, 'room': room,
                                       'aiCaptionMax': '3줄(높이 안전망) - 온도록 문장이라 잘려도 기록이다. 항상 들어간다'}
    return out


V2 = {
    'setlog.html': [('entryTwo', '.sl [data-variant="two"] .tx', '.sl [data-variant="two"] .en', 120),
                    ('entryOne', '.sl [data-variant="one"] .tx', '.sl [data-variant="one"] .en', 120)],
    'interview.html': [('question', '.iv .qt [data-slot=".text"]', None, 60),
                       ('own', '.iv .own', None, 200), ('predicted', '.iv .pr', None, 200)],
    'guest.html': [('answer', '.gb .ga', '.gb .gc', 400)],
    'league-report.html': [('explanation', '.lg2 .ch [data-slot=".explanation"]', None, 160), ('excerpt', '.lg2 .ex [data-slot=".excerpt"]', None, 300)],
    'note.html': [('emptyCorner', '.note .lists .li', None, 120)],
    'colophon-errata.html': [('errata', '.ce [data-variant="list"] .et', None, 200), ('where', '.ce [data-variant="list"] .ep', None, 40)],
}
BLOCK = {
    'setlog.html': ('.sl [data-variant="two"] .en', ['.tx']),
    'interview.html': ('.iv .q', ['.qt [data-slot=".text"]', '.own', '.pr > span:last-child']),
    'league-report.html': ('.lg2 .ch', ['[data-slot=".explanation"]', '[data-slot=".excerpt"]', '.cw', '.cv']),
    'colophon-errata.html': ('.ce [data-variant="list"] .er', ['.ep', '.et']),
}
GUEST_JS = """() => { const c = document.querySelector('.gb .gc'); const ga = [...c.querySelectorAll('.ga')];
  ga.forEach(g => g.lastElementChild.textContent = '가');
  const h3 = c.getBoundingClientRect().height; ga[2].remove(); const h2 = c.getBoundingClientRect().height; ga[1].remove();
  const h1 = c.getBoundingClientRect().height; return [h1, h2, h3]; }"""
# 반복 블록이 쓸 수 있는 높이 = 반복 상자 위 끝 ~ 그 흐름 상자의 아래 끝(판면 안 · 바닥 줄 위)
ROOM = {'setlog.html': ('.sl .cols', '.sl .body'), 'interview.html': ('.iv .rounds', '.iv .body'),
        'guest.html': ('.gb .gw', '.gb .body'), 'league-report.html': ('.lg2 .sc', '.lg2 .flow'),
        'colophon-errata.html': ('.ce [data-variant="list"] .ers', '.ce [data-variant="list"]')}
BASIS = ('.iv .q', '.basis', '.basis [data-slot=".basis"]', 60)


def basis(page):
    blk, cells_ = BLOCK['interview.html']
    q, b, slot, mx = BASIS
    open_raw(page, 'interview.html')
    page.evaluate("""([q, cs, slot]) => { const e = document.querySelector(q);
        cs.forEach(c => e.querySelectorAll(c).forEach(x => x.textContent = '가')); e.querySelector(slot).textContent = '가'; }""", [q, cells_, slot])
    with_b = height(page, q)
    page.evaluate("([q, b]) => document.querySelector(q).querySelectorAll(b).forEach(x => x.remove())", [q, b])
    without_b = height(page, q)
    open_raw(page, 'interview.html')
    lines = line_table(page, f'{q} {slot}', max_chars=mx)
    h = round(with_b - without_b, 1)
    return {'withBasis': h, 'withoutBasis': 0, 'lines': {f'upTo{mx}chars': max(lines['sampledLines'])},
            'note': f'문항 블록 = blockBase(근거 없음) + 근거가 있으면 {h} + Σ(줄 수 − 1) × perLine. 근거는 AI 30자 상한이라 60자까지 늘 한 줄'}


def v2(page):
    out = {}
    for tpl, cells in V2.items():
        open_raw(page, tpl)
        o = {}
        for name, sel, box, mx in cells:
            o[name + 'Lines'] = line_table(page, sel, max_chars=mx)
            o[name] = fit_box(page, sel, box or sel, '가')
        open_raw(page, tpl)
        if tpl in BLOCK:
            blk, cells_ = BLOCK[tpl]
            drop = BASIS[1] if tpl == 'interview.html' else None
            page.evaluate("""([b, cs, drop]) => { const e = document.querySelector(b);
                cs.forEach(c => e.querySelectorAll(c).forEach(x => x.textContent = '가'));
                if (drop) e.querySelectorAll(drop).forEach(x => x.remove()); }""", [blk, cells_, drop])
            o['blockBase'] = height(page, blk)
        if tpl == 'guest.html':
            page.evaluate(GROW_JS, GROW_N)
            h1, h2, h3 = page.evaluate(GUEST_JS)
            page.evaluate(GROW_JS, 0)
            o['card'] = {'oneAnswer': round(h1, 1), 'perAnswer': round(h2 - h1, 1), 'measured1to3': [round(h1, 1), round(h2, 1), round(h3, 1)],
                         'columns': 2, 'note': '글 카드는 두 단으로 흐른다 - room은 한 단 높이(두 단 = room x 2)'}
            open_raw(page, tpl)
        if tpl in ROOM:
            top_s, lim_s = ROOM[tpl]
            o['room'] = round(page.evaluate("([t, l]) => document.querySelector(l).getBoundingClientRect().bottom - document.querySelector(t).getBoundingClientRect().top", [top_s, lim_s]), 1)
        if tpl == 'interview.html':
            o['basis'] = basis(page)
        out[tpl.replace('.html', '')] = o
    return out


# 큰 숫자 글자 상자(R171-1) — 지면마다 32px 이상 숫자의 글자 상자(ascent · descent)와 줄 상자, 가장 가까운 위 · 아래 글자까지의 여유.
# 렌더 PC 차이 3px를 위아래에 더한 여유(margin3)도 적는다 — 0보다 커야 겹침 0
BIG = [('dna-figure.html', '.hero', None), ('tm-lead.html', '.sg .num', None), ('next.html', '.big .mo', None),
       ('league-board.html', '.ovr', None), ('contents.html', '.pg', 'long'), ('da-opener.html', '.stats .num', 'single'),
       ('rough-guess.html', '.tile:nth-child(3) .pc', None), ('appendix-calendar.html', '.mo', None), ('league-report.html', '.cv', None),
       ('da-timeline.html', '.stop .t', None)]  # 제호(data-fit 고정 글자)는 렌더러가 크기를 정하므로 감사(check.py)에서 본다
BIG_JS = r"""(sel) => { const el = document.querySelector(sel); if (!el) return null;
  const r = document.createRange(); r.selectNodeContents(el); const g = [...r.getClientRects()].filter(q => q.width >= 1);
  const gt = Math.min(...g.map(q => q.top)), gb = Math.max(...g.map(q => q.bottom)); const lb = el.getBoundingClientRect();
  const others = []; document.querySelectorAll('body *').forEach(e => { if (e === el || el.contains(e) || e.contains(el)) return;
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
    const rr = document.createRange(); rr.selectNodeContents(e); [...rr.getClientRects()].forEach(q => { if (q.width < 1) return;
      if (q.right > lb.left && q.left < lb.right) others.push(q); }); });
  const above = others.filter(q => q.bottom <= gt + 40).map(q => gt - q.bottom); const below = others.filter(q => q.top >= gb - 40).map(q => q.top - gb);
  const up = above.length ? Math.min(...above.filter(v => v > -40)) : null, dn = below.length ? Math.min(...below.filter(v => v > -40)) : null;
  const fs = parseFloat(getComputedStyle(el).fontSize);
  return {fontPx: +fs.toFixed(1), glyph: [+gt.toFixed(1), +gb.toFixed(1)], lineBox: [+lb.top.toFixed(1), +lb.bottom.toFixed(1)],
          gapAbove: up === null ? null : +up.toFixed(1), gapBelow: dn === null ? null : +dn.toFixed(1),
          margin3: [up === null ? null : +(up - 3).toFixed(1), dn === null ? null : +(dn - 3).toFixed(1)]}; }"""


def glyph_boxes(page):
    out = {}
    for tpl, sel, variant in BIG:
        open_raw(page, tpl)
        if variant:
            page.evaluate("v => document.querySelectorAll('[data-variant]').forEach(e => { const sib = [...e.parentElement.children].filter(c => c.hasAttribute('data-variant'));"
                          " if (sib.some(c => c.dataset.variant === v) && e.dataset.variant !== v) e.remove(); })", variant)
        page.evaluate(GROW_JS, GROW_N)
        out[f'{tpl[:-5]} {sel}'] = page.evaluate(BIG_JS, sel)
        page.evaluate(GROW_JS, 0)
    return out


def validate(page, m):
    rnd = random.Random(20261208)

    def lines_of(table, text):
        tot = 0
        for seg in text.split('\n'):
            n = len(seg)
            if n == 0:
                tot += 1; continue
            for c, l in zip(table['chars'], table['lines']):
                if c >= n:
                    tot += l; break
            else:
                tot += table['lines'][-1] + -(-(n - table['chars'][-1]) // 30)
        return tot

    res = {'timeline': [], 'quotes': []}
    tl = m['timeline']
    for _ in range(40):
        n_ph = rnd.randrange(4)
        kind = rnd.choice(['memo', 'memo', 'caption', 'none'])
        text = '\n'.join(samples(rnd.randrange(5, 200), 1)[0] for _ in range(rnd.choice([1, 1, 2])))
        place = rnd.choice(PLACES + [''])
        st = stop(n_ph, memo=text if kind == 'memo' else None, caption=text[:120] if kind == 'caption' else None, place=place)
        corner = {'header': {}, 'payload': {'articles': [{'featured': True, 'stops': [st]}]}}
        TMP.write_text(fill((PAGES / 'da-timeline.html').read_text(encoding='utf-8'), corner, {'da': {}}, {'featured': 0, 'i': 0}, chooser=tl_choose), encoding='utf-8')
        page.goto(TMP.as_uri(), wait_until='networkidle'); page.evaluate('document.fonts.ready.then(() => true)')
        actual = height(page, '[data-repeat] > *')
        pred = predict_stop(tl, n_ph, kind, text if kind == 'memo' else (text[:120] if kind == 'caption' else ''), place, lines_of)
        res['timeline'].append(round(pred - actual, 1))
    for _ in range(30):
        k = rnd.randrange(1, 7)
        texts = [samples(rnd.randrange(5, 400), 1)[0] for _ in range(k)]
        ctx = samples(rnd.randrange(8, 60), 1)[0]
        corner = {'header': {}, 'payload': {'main': [{'context': ctx, 'attribution': {'display': '2026.09.22 09:20, 아침 대화 중'},
                  'turns': [{'speaker': 'A', 'text': t} for t in texts]}], 'sub': []}}
        TMP.write_text(fill((PAGES / 'sw-quotes.html').read_text(encoding='utf-8'), corner, {}, {}, chooser=lambda n, s: None), encoding='utf-8')
        page.goto(TMP.as_uri(), wait_until='networkidle'); page.evaluate('document.fonts.ready.then(() => true)')
        actual = height(page, '[data-repeat="payload.main"] > *')
        pred = predict_conversation(m['quotes'], ctx, texts, lines_of)
        res['quotes'].append(round(pred - actual, 1))
    return {k: {'n': len(v), 'minError': min(v), 'maxError': max(v), 'under': sum(1 for x in v if x < -0.5)} for k, v in res.items()}


def predict_stop(tl, n_ph, kind, text, place, lines_of):
    r = tl['right'][f'photos-{n_ph}']
    if kind == 'memo':
        right = r['memo']['base'] + r['memo']['perLine'] * lines_of(tl['memoLines'], text)
    elif kind == 'caption':
        right = r['caption']['base'] + r['caption']['perLine'] * lines_of(tl['captionLines'], text)
    else:
        right = r['none']
    lf = tl['left']
    key = ('place' if place else 'noPlace') + ('Label' if n_ph else 'NoLabel')
    left = lf[key] + (lf['placeLine'] * (lines_of(tl['placeLines'], place) - 1) if place else 0)
    return max(left, right) + tl['stopPadding']


def predict_conversation(q, ctx, texts, lines_of):
    c = q['conversation']
    h = c['base'] + c['contextLine'] * lines_of(q['contextLines'], ctx)
    for i, t in enumerate(texts):
        table = q['turnLines']['odd' if i % 2 == 0 else 'even']
        h += c['perTurn'] + c['turnLine'] * (lines_of(table, t) - 1)
    return h


THEME = {'name': 'garden', 'safeMm': {'inside': 18, 'outside': 13, 'top': 14, 'bottom': 16},
         'safePx': {'L': {'left': 49.1, 'right': 726.0, 'top': 52.9, 'bottom': 1062.5}, 'R': {'left': 68.0, 'right': 744.9, 'top': 52.9, 'bottom': 1062.5}},
         'floorMm': {'outside': 10, 'top': 10, 'bottom': 10, 'note': '렌더러 상수(재단 안전 하한) - 테마와 무관. 이 안의 글자 · 중요 요소 0'},
         'sides': 'html[data-side="L" | "R"] - 렌더러가 쪽 짝으로 넣는다(H3). L = 왼쪽 면(바깥 = 왼쪽)',
         'allowedOutsideSafe': ['.run', '.folio', '.ph 안', '[data-margin]'],
         'grain': {'file': 'textures/grain.png', 'layer': 'body::before z 0 - 모든 글자 아래', 'gray': [30, 250], 'alphaMax': 33, 'opacity': 0.9,
                   'effectiveMax': round(33 / 255 * 0.9, 4), 'contrastRule': '바탕 = 상자 색과 그라데이션 각 색에 최악 낱알(회색 30 · 250)을 effectiveMax로 섞은 색 - 3.0 이상'}}


def main():
    global GROW_N
    ap = argparse.ArgumentParser()
    ap.add_argument('--fontset', default='ofl', choices=['ofl', 'reatic'])
    ap.add_argument('--reatic-dir', default='')
    ap.add_argument('--grow', type=int, default=4)
    ap.add_argument('--out', default='')
    a = ap.parse_args()
    GROW_N = a.grow
    out = pathlib.Path(a.out) if a.out else GARDEN / ('measure.json' if a.fontset == 'ofl' else 'measure.reatic.json')
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 794, 'height': 1123})
        if a.fontset == 'reatic':
            css = (GARDEN / 'fonts-reatic.css').read_text(encoding='utf-8')
            ctx.route('**/fonts-ofl.css', lambda r: r.fulfill(body=css, content_type='text/css'))
            if a.reatic_dir:
                rd = pathlib.Path(a.reatic_dir)
                ctx.route('**/fonts/REATIC-*.otf', lambda r: r.fulfill(path=str(rd / r.request.url.rsplit('/', 1)[1]), content_type='font/otf'))
        page = ctx.new_page()
        try:
            m = {'version': 'garden v3.0.0', 'fontset': a.fontset, 'theme': THEME, 'conditions': {
                     'engine': 'Chromium (Playwright) · 794x1123 @96dpi · 글꼴 render/issue/garden/fonts + 서체판 ' + a.fontset,
                     'emulation': f'렌더 PC 흉내 - 상자 높이를 잴 때 글자를 담은 블록마다 줄 수 x {GROW_N}px를 더함(줄 수 표는 줄바꿈만 세므로 흉내와 무관). 0이면 흉내 없음',
                     'timelineMemo': '강원교육 현옥샘 16pt / 1.5 · 폭 = 판면 179mm - 왼쪽 단 38mm - 6mm', 'timelineCaption': 'Pretendard 500 9.5pt / 1.7 (AI 정리 표식 포함)',
                     'timelinePlace': 'BM 도현 14pt / 1.3 · 폭 38mm', 'quoteTurn': 'KoPub바탕 Light 15pt / 1.6 · 폭 179mm(홀수 턴) · 161mm(짝수 턴)',
                     'quoteContext': 'Pretendard 500 10pt / 1.55 (AI 정리 표식 포함)', 'articleStopMemo': '강원교육 현옥샘 15pt / 1.5',
                     'articlePhotoMemo': '강원교육 현옥샘 12pt / 1.4 · 폭 = 사진 칸(1 · 2 · 3장)',
                     'samples': '글자 수 칸마다 견본 문장 여러 개의 최대 줄 수(위 덮개) + 여유 1줄(v1.2.4 규칙). 줄바꿈은 줄 하나로 따로 센다',
                     'v2': '매거진 2.0 지면 원문 칸 - 틀의 견본 항목 글자만 바꿔 잼(v2 measure.py와 같은 키)'},
                 'timeline': timeline(page), 'quotes': quotes(page), 'article': article(page), 'v2': v2(page)}
            m['validation'] = validate(page, m)
            m['glyphBoxes'] = glyph_boxes(page)
        finally:
            b.close()
            TMP.unlink(missing_ok=True)
    out.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(out.name, json.dumps(m['validation'], ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
