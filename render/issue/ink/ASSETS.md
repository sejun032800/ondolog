# ASSETS — ink v4.2.7

> v4.2.6: 새 그림 0 · 새 서체 0. `colophon-galaxy.jpg`를 39쪽 변형 `long`에서도 쓴다(생성 도구 표식은 여기서도 자르는 칸 밖).

> **v4.2.5(묶음 11f · r200):** 23쪽 = 후보 2 Herr Von Muellerhoff로 확정하고 다시 짬(두 줄 모두 판 폭 3/4 이상 · "you"는 왼쪽에서 시작 · y 꼬리는 아래 글자보다 9mm 위). 38쪽은 따옴표 · 낱말 사이 · 물음표 간격만 고침. 쓰지 않는 후보 1 · 3의 그림 · 서체 · 라이선스는 틀에서 뺌.
> **v4.2.4(묶음 11e · ROADMAP r198):** 23 · 28 · 38쪽 글자 그림을 OFL 서체로 새로 만들었다. 32 · 33쪽은 합성 그림을 쓰고, 13 · 24 · 39쪽은 그대로 둔다.
> 틀 · 새 캔버스 · 견본 PDF · iPhone PDF · 인쇄 PDF 어디에도 12/16 원본 그림 다섯 장(23 · 28 · 32 · 33 · 38쪽)이 없다.
> **출처 칸 규칙(PM 11e-7):** 근거(누가 · 언제 · 무엇이라고 했는지, 또는 어느 파일인지)를 함께 적는다. 근거가 없으면 "확인 안 됨"으로 둔다.

저장소 `assets/`에는 **9개**가 있다. 견본 사진 29장은 저장소에 넣지 않는다(검토 묶음 `samples/images`).

## 1. 고정 그림

| 파일 | 쪽 | 무엇 | 출처 · 권리 | 근거 |
|---|---|---|---|---|
| `love-oil.jpg` | 13 | LOVE 유화 | **AI 생성(Gemini) · Proteur.** "LOVE" 문구가 없는 부분을 씀 | Proteur 12/16 "내가 ai로 생성한 거라 괜찮아"(v4.0 ASSETS §1) · 도구는 Proteur 12/22 답(ROADMAP R194-1 · R198-5) · 12/16 디자이너 세션 첨부(01:37 · 01:41) |
| `dna-sky.jpg` | 24 | 두 사람의 결 여는 그림(밤하늘) | **AI 생성(Gemini) · Proteur** | Proteur 12/16 "내가 ai로 바꿔서 너한테 준거야"(v4.0 ASSETS §1) · 도구 12/22(R194-1 · R198-5) · 첨부 12/16 18:44 |
| `colophon-galaxy.jpg` | 39 | 은하수 | **AI 생성(Gemini) · Proteur.** 생성 도구 표식은 자르는 칸 밖에 있음 | Proteur 12/16 "ai에게 맡긴거라 원본 그대로"(v4.0 ASSETS §1) · 도구 12/22(R194-1 · R198-5) · 첨부 12/16 18:44 |
| `sw-camera.png` | 08 | 위에서 본 필름 카메라 연필 그림 | **AI 생성(Gemini) · Proteur** — 렌즈 제조사 각인과 본체 일련번호를 지운 판(`camera_original_no_marks.png`) | Proteur 12/22 답 — Gemini로 생성(ROADMAP R194-1) · 각인 지운 판 확정(R194-2) · 첨부 12/16 00:46 · 지운 판 12/22 |
| `love-you-script.png` | 23 | 필기체 "Love / you" 두 줄 | **디자이너가 새로 만듦 — OFL 서체 Herr Von Muellerhoff**(Alejandro Paul · Sudtipos, SIL OFL 1.1)로 쓴 글자를 그림으로 바꿈. 그림 상자 210×222mm(쪽 위 30mm부터) | Proteur가 후보 2를 고름 · PM r200(묶음 11f-1). 만드는 법 `art/script/make.py` + `layout.json`(원본을 밑에 깔지 않음 — 줄마다 잉크 폭 · 자리를 mm로 정함). 서체 · 라이선스는 `art/script/` |
| `guesstimate-letters.png` | 28 | 세로 띠에 삐뚤게 쌓인 GUESSTIMATE | **v4.2.4 디자이너가 새로 짬 — OFL 서체 Archivo Black**(Omnibus-Type, SIL OFL 1.1). 글자마다 좌우로 밀고 기울임(정해 둔 값) | 만드는 법 `art/letters/make.py` · 서체 · 라이선스는 `art/letters/`. 원본을 밑에 깔지 않음 — 다 만든 뒤 원본과 겹쳐 확인(잉크 겹침률 0.28 · 윤곽 다름). PM 11e-1 · R196-1 |
| `whats-next.png` | 38 | 가로로 크게 붙어 출렁이는 What's Next? | **v4.2.4 디자이너가 새로 짬 — OFL 서체 Archivo Black.** 기준선을 물결(사인)로 출렁이게 함 · v4.2.5: 따옴표를 s에 붙이고 낱말 사이 · t와 ? 사이를 넓힘(PM 11f-2) | 같은 `art/letters/make.py`. 원본과 겹쳐 확인(잉크 겹침률 0.32 · 윤곽 다름). PM 11e-1 · R196-1 |
| `os-hall.jpg` | 32 | 빈 열람실 복도(창 빛 · 문) | **합성**(코드로 그린 그림 · 사진 0 · 사람 0) | `art/hall.py`로 다시 만들 수 있음(v4.1). Proteur가 글로만 생성한 사진을 주면 바꿈(R196-2 · PM 11e-3) |
| `os-bench.jpg` | 33 | 위 그림의 창 빛 부분 확대 | 위와 같음 | 위와 같음 |

### 쓰지 않는 그림(기록)

아래 다섯 장은 Proteur가 12/16 디자이너 세션에 올린 그림이다. 어느 판에도 넣지 않는다.

| 쪽 | 그림 | 쓰지 않는 까닭 | 근거 |
|---|---|---|---|
| 23 | 포스터에서 오려 낸 "Love You" 필기체 | 포스터에 "B.J.D DESIGN" 제작자 표기가 있음 | 첨부 12/16 19:03 · R196-1 |
| 28 | 이력서 서식 견본의 GUESSTIMATE 세로 글자 | 남의 서식 견본 | 첨부 12/16 17:43 · R196-1 |
| 38 | 행사 포스터 "Graphic Dialogue"(2013 · 런던)의 What's Next? | 원본과 겹치면 글자가 일치함. Proteur의 12/16 말("내가 ai 돌려서 만든거")과 다름 | 첨부 12/16 18:55 · R196-1 |
| 32 · 33 | 필름 사진(날짜 도장 지움)의 복도 · 벤치 | 출처를 증명할 수 없음 | 첨부 12/16 18:07 · R196-2 |

## 2. 두 사람의 사진 — 견본 전용 · 저장소 0

v4.0 ASSETS §3과 같다(29장). 출처는 Proteur가 견본용으로 준 사진이다(v4.0 ASSETS §3 · 12/16 디자이너 세션). 사진마다 자리 조건은 `slots/PHOTO_SLOTS.md`에 있다.

## 3. 장식 SVG
- 표지 제호 = Anton 윤곽 경로(글자가 아니라 OFL 서체에서 뽑은 모양)
- 바코드 막대 · 협찬 기하 마크 · O—X 선 · 그래프(렌더러가 그린다)

## 4-0. 틀에 넣은 서체 가운데 디자인 압축에 없는 것

| 서체 | 쓴 곳 | 라이선스 | 받은 곳 |
|---|---|---|---|
| Noto Color Emoji (`fonts/NotoColorEmoji.woff2`) | 두 사람 · 게스트의 글에 든 이모지 | SIL OFL 1.1 (`fonts/LICENSES/NotoColorEmoji_OFL.txt`) | npm `@fontsource/noto-color-emoji` 6.0.1의 파일 |

## 4. 서체(그림을 만드는 데만 씀 · 틀에는 넣지 않음)

| 서체 | 쓴 곳 | 라이선스 | 받은 곳 |
|---|---|---|---|
| Herr Von Muellerhoff | 23쪽 | SIL OFL 1.1 | npm `@fontsource/herr-von-muellerhoff` |
| Archivo Black | 28 · 38쪽 | SIL OFL 1.1 | npm `@fontsource/archivo-black` |

v4.2.4의 후보 1(Mr Dafoe) · 후보 3(Water Brush)은 쓰지 않아 그림 · 서체 · 라이선스를 모두 뺐다.
