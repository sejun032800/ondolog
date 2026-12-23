import sys; sys.dont_write_bytecode = True
"""틀 40여 장을 훑어 슬롯 표(SLOTS.csv · SLOTS.md)와 용량 표(measure.json)를 만든다 — 12월호 경우(DEC)로 연다.

  python3 tools/slots_measure.py <계약 폴더(docs/magazine-2-0/contracts)>
출처 판정: data-const = 고정 문구 · data-asset = 고정 그림 · data-src = 두 사람의 사진 ·
  payload.* = 계약(계약 파일에 있는 경로) 또는 계약(새 필드 · r187 수락) · @* = 렌더러 계산 · .x = 둘러싼 반복의 항목 칸.
"""
import asyncio, json, pathlib, re, csv
from playwright.async_api import async_playwright
G = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(G / 'tools'))
from cases import DEC  # noqa: E402
import check  # noqa: E402
CON = pathlib.Path(sys.argv[1])
known = set()
for f in CON.glob('*.json'):
    for x in json.loads(f.read_text()).get('fields', []):
        p = re.sub(r'\[\d*\]', '[]', x['path'])
        known.add(p); parts = p.split('.')
        for k in range(2, len(parts)): known.add('.'.join(parts[:k]))
# garden v3.1.0 틀이 이미 받는 이름(지금 렌더러 payload) — 계약으로 센다
GARDEN = ['payload.articles[].evidence', 'payload.articles[].photo', 'payload.articles[].photoAiCaption', 'payload.articles[].title', 'payload.articles[].body',
          'payload.theme.headline', 'payload.theme.lead', 'payload.closing', 'payload.errata', 'payload.questions[].seq', 'payload.cells', 'payload.estimates', 'payload.measured',
          'payload.score', 'payload.partners', 'payload.sternbergOverlap', 'payload.strengths', 'payload.complements', 'payload.statBreakdown', 'payload.statChanges', 'payload.matchReport',
          'payload.current', 'payload.season', 'payload.rounds', 'payload.milestones', 'payload.openingCorners', 'payload.columns', 'payload.dayText', 'payload.overlapLine']
NEW = ['payload.responses[].relation', 'payload.questions[].statement', 'payload.questions[].responses', 'payload.cheers', 'payload.questions[].seq',
       'payload.score.chatDelta.reply', 'payload.score.chatDelta.balance', 'payload.chat.', 'payload.sponsors', 'payload.columns[].relationLabel',
       'payload.articles[].quote', 'payload.articles[].kicker', 'payload.score.chatDelta.']
JS = r"""() => { const out = []; let n = 0;
  const repPath = el => { const ps = []; let p = el.parentElement; while (p) { if (p.dataset && p.dataset.repeat) ps.unshift(p.dataset.repeat); p = p.parentElement; } return ps; };
  document.querySelectorAll('[data-slot],[data-src],[data-const],[data-asset],[data-width]').forEach(el => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize);
    let lh = parseFloat(cs.lineHeight); if (!lh) lh = fs * 1.2;
    const rg = document.createRange(); rg.selectNodeContents(el); const lines = new Set([...rg.getClientRects()].filter(q => q.width > 1).map(q => Math.round(q.top))).size;
    const variant = el.closest('[data-variant]') ? el.closest('[data-variant]').dataset.variant : '';
    out.push({kind: el.dataset.slot ? 'slot' : el.dataset.src ? 'photo' : el.dataset.asset ? 'asset' : el.dataset.width ? 'width' : 'const',
      name: el.dataset.slot || el.dataset.src || el.dataset.asset || el.dataset.width || '', rep: repPath(el), variant,
      opt: !!el.closest('[data-optional]'), text: (el.textContent || '').trim().slice(0, 60), w: r.width, h: r.height, fs, lh, lines,
      chars: (el.textContent || '').trim().length, tag: el.tagName }); });
  // 표시가 없는 글자(슬롯 · 고정 문구 표시 밖) = 고정 문구로 센다
  document.querySelectorAll('.pg *').forEach(el => { if (el.closest('svg') || el.closest('[data-slot]') || el.closest('[data-const]')) return;
    if (![...el.childNodes].some(t => t.nodeType === 3 && t.textContent.trim())) return;
    const cs = getComputedStyle(el); out.push({kind: 'const', name: '', rep: repPath(el), variant: el.closest('[data-variant]') ? el.closest('[data-variant]').dataset.variant : '',
      opt: !!el.closest('[data-optional]'), text: [...el.childNodes].filter(t => t.nodeType === 3).map(t => t.textContent).join('').trim().slice(0, 60), w: 0, h: 0,
      fs: parseFloat(cs.fontSize), lh: 0, lines: 0, chars: 0, tag: el.tagName}); });
  return out; }"""
MM = 25.4 / 96


def src_of(it):
    if it['kind'] == 'const': return '고정 문구'
    if it['kind'] == 'asset': return '고정 그림'
    if it['kind'] == 'photo': return '두 사람의 사진'
    full = it['full']
    if full.startswith('@'): return '렌더러 계산'
    norm = re.sub(r'\[[^\]]*\]', '[]', full.split(' ')[0])
    if norm.startswith('payload.'):
        if any(norm.startswith(k) for k in NEW): return '계약(새 필드)'
        if any(norm.startswith(k) for k in GARDEN): return '계약'
        if norm in known or any(norm.startswith(k + '.') or norm.startswith(k + '[') for k in known if len(k) > 12): return '계약'
        return '계약(새 필드)'
    return '렌더러 계산'


async def main():
    rows, meas = [], {}
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 794, 'height': 1123})
        for page in sorted(x.stem for x in (G / 'pages').glob('*.html')):
            cfg = DEC.get(page, {})
            await pg.goto((G / 'pages' / f'{page}.html').as_uri(), wait_until='networkidle')
            raw = await pg.evaluate(JS)     # 틀 그대로(반복 안 견본 항목 포함 · 변형 둘 다)
            seen = set()
            for it in raw:
                rep = it['rep']; nm = it['name']
                full = nm
                if nm.startswith('.') and rep:
                    base = rep[-1] if not rep[-1].startswith('.') else (rep[-2] if len(rep) > 1 else '') + rep[-1]
                    full = f'{base}[i]{nm}'
                it['full'] = full
                key = (it['kind'], full, it['variant'], it['text'] if it['kind'] == 'const' else '')
                if key in seen: continue
                seen.add(key)
                cap = ''
                if it['kind'] == 'slot' and it['w'] > 2:
                    cpl = max(1, int(it['w'] / (it['fs'] * 0.98)))
                    cap = cpl
                    meas.setdefault(page, {})[full + (f' [{it["variant"]}]' if it['variant'] else '')] = {
                        'box_mm': [round(it['w'] * MM, 1), round(it['h'] * MM, 1)], 'font_pt': round(it['fs'] * .75, 2), 'line_mm': round(it['lh'] * MM, 2),
                        'lines_sample': it['lines'], 'chars_sample': it['chars'], 'chars_per_line_ko': cpl, 'repeat': ' > '.join(rep), 'optional': it['opt']}
                rows.append({'page': page, 'kind': it['kind'], 'source': src_of(it), 'path': full, 'repeat': ' > '.join(rep), 'variant': it['variant'],
                             'optional': 'Y' if it['opt'] else '', 'sample': it['text'], 'font_pt': round(it['fs'] * .75, 2) if it['kind'] in ('slot', 'const') else '',
                             'chars_per_line_ko': cap})
        await b.close()
    out = G / 'slots'; out.mkdir(exist_ok=True)
    with open(out / 'SLOTS.csv', 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.DictWriter(f, list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    import collections
    cnt = collections.Counter(r['source'] for r in rows)
    L = ['# SLOTS — ink v4.1.0 슬롯 표', '', f'틀 {len(meas)}장 · 자리 {len(rows)}개(반복 안 견본 항목은 하나로 셈) · ' + ' · '.join(f'{k} {v}' for k, v in cnt.most_common()), '',
         '- 열: 출처 · 경로(반복 안 칸은 `반복경로[i].칸`) · 반복 · 변형 · 빠짐 가능(data-optional) · 견본 값 · pt · 한 줄 글자(한글)',
         '- 전체는 `SLOTS.csv`(고정 문구 포함). 이 문서는 고정 문구를 뺀 표', '- 계약 = `docs/magazine-2-0/contracts/*.json`에 있는 경로 · 계약(새 필드) = FIELDS_REQUEST.md(r187 수락) · 렌더러 계산 = 식은 README §3', '']
    for page in sorted(set(r['page'] for r in rows)):
        L += [f'## `{page}.html`', '', '| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |', '|---|---|---|---|---|---|---|---|']
        for r in rows:
            if r['page'] != page or r['source'] == '고정 문구': continue
            L.append(f"| {r['source']} | `{r['path']}` | {r['repeat']} | {r['variant']} | {r['optional']} | {r['sample'][:34].replace('|', '／')} | {r['font_pt']} | {r['chars_per_line_ko']} |")
        L.append('')
    (out / 'SLOTS.md').write_text('\n'.join(L), encoding='utf-8')
    (G / 'measure.json').write_text(json.dumps({'env': {'engine': 'Chromium (Playwright)', 'viewport': '794x1123 @96dpi', 'unit': 'mm',
        'note': 'chars_per_line_ko = 상자 폭 ÷ (글자 크기 × 0.98). 넘침 판정은 틀이 흐름이라 렌더러가 그 달 값으로 잰다(check.py와 같은 감사) — 여기 값은 AI 글 상한을 정할 때의 기준',
        'limits': 'README §6-2 표(최악 경우로 감사한 상한)'}, 'pages': meas}, ensure_ascii=False, indent=1), encoding='utf-8')
    print(len(rows), 'rows', cnt)

asyncio.run(main())
