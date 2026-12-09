import sys; sys.dont_write_bytecode = True
"""OFL 대체판 숫자 · 영문 서체(좁은 폭) 만들기 — Saira 가변 서체(OFL 1.1)에서 고정 굵기 3개를 뽑는다.

입력: Saira[wdth,wght].ttf (google/fonts ofl/saira · Copyright 2020 The Saira Project Authors · Reserved Font Name 없음)
출력: fonts/SairaGarden-Light.ttf · -Regular.ttf · -Bold.ttf  (폭 112.5 · 굵기 250 / 350 / 480)
까닭: REATIC Narrow의 글자 폭(숫자 열 기준 0.98배)과 획 굵기(Light · Regular · Bold가 모두 가볍다)에 맞춘다.
OFL 1.1 3조 — 고친 판도 OFL로 배포한다. 이름에 "Garden"을 붙여 원본과 가른다.
사용: python3 tools/make_ofl_instances.py <Saira VF 경로> <fonts 폴더>
"""
import pathlib
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SRC, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
WDTH = 112.5
CUTS = {'Light': 250, 'Regular': 350, 'Bold': 480}
for style, wght in CUTS.items():
    f = TTFont(SRC)
    inst = instantiateVariableFont(f, {'wdth': WDTH, 'wght': wght}, updateFontNames=False)
    name = inst['name']
    fam, full, ps = 'Saira Garden', f'Saira Garden {style}', f'SairaGarden-{style}'
    for rec in list(name.names):
        if rec.nameID in (1, 16): rec.string = fam
        elif rec.nameID in (2, 17): rec.string = style
        elif rec.nameID == 4: rec.string = full
        elif rec.nameID == 6: rec.string = ps
        elif rec.nameID == 3: rec.string = f'{ps};instance wdth {WDTH} wght {wght}'
    inst['OS/2'].usWeightClass = {'Light': 300, 'Regular': 400, 'Bold': 700}[style]
    for t in ('STAT',):
        if t in inst: del inst[t]
    inst.save(OUT / f'{ps}.ttf')
    print(ps, wght)
