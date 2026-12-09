import sys; sys.dont_write_bytecode = True
"""감사 · 미리보기 · 견본이 함께 쓰는 경우 목록. 키 = 경우 이름, 값 = resolve.js 설정(+ page · sides).
견본 글자는 모두 합성(세준 · 서영 · 늘봄 — v1.2.4부터 쓰는 합성 이름). 시안 본문 글 0(R180-4)."""
LONG_QUOTE = '오늘 퇴근길에 비가 너무 많이 와서 우산을 쓰고도 바짓단이 다 젖었어. 그래도 네가 넣어 준 작은 우산 덕분에 끝까지 마음이 놓였어'
CASES = {
 # ── 표지 ──
 'cover-photo': {'text': {'@cover.headlineBy': ''}},
 'cover-photo-quote2': {'page': 'cover-photo', 'text': {'@cover.headlineBy': '', '@cover.quote': LONG_QUOTE[:78], '@cover.temperature': '36.8'}},
 'cover-photo-nomonth': {'page': 'cover-photo', 'text': {'@cover.headline': '천천히 와도 돼 오늘은 내가 갈게', '@cover.quote': '', '@cover.quoteBy': ''}},
 'cover-photo-long': {'page': 'cover-photo', 'text': {'@cover.headlineBy': '', '@cover.headline': '비가 자주 오던 달에 두 사람이 같은 동네를 여러 번 걸었습니다', '@cover.quote': LONG_QUOTE[:78]}},
}

NOTE_W = {'@note.ratioPeopleWidth': 34, '@note.ratioOndologWidth': 66}
NOTE_T = {'@note.ratioPeople': '34%', '@note.ratioOndolog': '66%', '@note.sentencesPeople': '25개', '@note.sentencesOndolog': '49개'}
# 발행 노트 최악(A1) — 재료 9줄(grid) + "다시 실은 사진" 줄 + 목록 10줄(싣지 않은 것 2 + 빠진 코너 8) + 묶은 줄 88자(두 줄로 접힘)
BUNDLED = '재료가 모이지 않아 빠진 코너 — 데이트 아카이브 · 다정한 말들 · 각자의 하루 · 우리 사이 · 특별 게스트 · 어깨너머 · 두 사람의 결 · 어림짐작 · 연애리그 · 부록 · 다음 달'
NOTE10 = {'@note.notUsed': ['데이트 아카이브 — 싣지 않은 데이트 2 · 사진 49장 · 메모 31개 · 장소 27곳', '다정한 말들 — 싣지 않은 말 14 · 지면 상한 초과'],
          '@note.emptyCorners': [BUNDLED[:88], '각자의 하루 — 이번 달에는 셋로그가 없어 싣지 않았습니다', '우리 사이 — 이번 달에는 두 사람이 모두 답한 회차가 없어 싣지 않았습니다',
              '특별 게스트 — 이번 달에는 실을 글이 없어 싣지 않았습니다', '두 사람의 결 — 성격 정보가 아직 없어 싣지 않았습니다', '어림짐작 — 성격 정보가 아직 없어 싣지 않았습니다',
              '연애리그 — 대화가 오간 주가 두 주보다 적어 싣지 않았습니다', '이달의 우리 — 쓸 수 있는 재료가 적어 기사 한 편만 실었습니다']}
CASES.update({
 'contents': {'variant': 'short', 'repeat': {'@toc': 3}, 'src': {'@contents.photo': 1}},
 'contents-8': {'page': 'contents', 'variant': 'short', 'repeat': {'@toc': 8}, 'src': {'@contents.photo': 1}},
 'contents-8-nophoto': {'page': 'contents', 'variant': 'short', 'repeat': {'@toc': 8}},
 'contents-long': {'page': 'contents', 'variant': 'long', 'keep': ['@toc']},
 'contents-long-18': {'page': 'contents', 'variant': 'long', 'repeat': {'@toc': 18}, 'text': {'.desc': '화보 · 9월의 하루 2편 · 그때 그 시절 1편 · 재소환'}},
 'note': {'variant': 'rows', 'repeat': {'@note.materials': 5, '@note.notUsed': 2, '@note.emptyCorners': 1}, 'width': NOTE_W, 'text': NOTE_T},
 'note-grid': {'page': 'note', 'variant': 'grid', 'keep': ['@note.materials', '@note.emptyCorners', '@note.notUsed'], 'width': NOTE_W, 'text': NOTE_T},
 'note-10': {'page': 'note', 'variant': 'grid', 'repeat': {'@note.materials': 9}, 'lists': NOTE10, 'width': NOTE_W, 'text': NOTE_T},
 'note-10-rows': {'page': 'note', 'variant': 'rows', 'repeat': {'@note.materials': 5}, 'lists': NOTE10, 'width': NOTE_W, 'text': NOTE_T},
 # 묶음 8 · 묶은 줄이 실제로 두 줄로 접히는 최악(105자 · 88자 상한보다 김) — garden 폭에서는 88자가 한 줄이라 따로 둔다
 'note-10-fold': {'page': 'note', 'variant': 'grid', 'repeat': {'@note.materials': 9}, 'lists': {**NOTE10, '@note.emptyCorners': [BUNDLED] + NOTE10['@note.emptyCorners'][1:]}, 'width': NOTE_W, 'text': NOTE_T},
 'note-10-fold-rows': {'page': 'note', 'variant': 'rows', 'repeat': {'@note.materials': 5}, 'lists': {**NOTE10, '@note.emptyCorners': [BUNDLED] + NOTE10['@note.emptyCorners'][1:]}, 'width': NOTE_W, 'text': NOTE_T},
 'note-empty': {'page': 'note', 'variant': 'rows', 'repeat': {'@note.materials': 3, '@note.notUsed': 0, '@note.emptyCorners': 0}, 'width': NOTE_W, 'text': {**NOTE_T, '@note.recalledPhotosLine': ''}},
})

TITLE20 = '비가 그친 저녁 골목에서 오래 걸은 날'  # 기사 제목 상한 20자
LONG_ROUTE = '홍대입구역 → 연남동 카페 오월 → 경의선숲길 연남동 구간 → 이름을 남기지 않은 곳 → 망원한강공원 자전거 대여소 → 서울숲 군마상 앞 잔디밭 → 성수동 대림창고 갤러리 앞 골목'
REGION_MANY = '가나다라마바 · 사아자차카타 · 파하가나다라 · 마바사아자차 외 20곳 · 2026년 8월'
MEMO_LONG = '창가 자리에 앉아 오래 이야기했다. 해가 질 때까지 아무 말 없이 있어도 좋았다. 커피가 식는 줄도 모르고 창밖만 한참 바라보았다. 건너편 건물 유리에 노을이 번지는 것을 둘이 같이 보았다.'
DAO = {'src': {'@da.openerPhoto': 1}}
CASES.update({
 'da-opener-spread1': {'page': 'da-opener', 'variants': ['spread-1', 'with-photo'], 'sides': ['L'], **DAO},
 'da-opener-spread2': {'page': 'da-opener', 'variants': ['spread-2', 'with-photo'], 'sides': ['R'], **DAO},
 'da-opener-spread1-type': {'page': 'da-opener', 'variants': ['spread-1', 'type-only'], 'sides': ['L']},
 'da-opener-spread2-type': {'page': 'da-opener', 'variants': ['spread-2', 'type-only'], 'sides': ['R']},
 'da-opener-single': {'page': 'da-opener', 'variants': ['single', 'with-photo'], **DAO},
 'da-opener-single-type': {'page': 'da-opener', 'variants': ['single', 'type-only']},
 'da-opener-many': {'page': 'da-opener', 'variants': ['spread-1', 'with-photo'], 'sides': ['L'], **DAO, 'text': {'@da.regionLine': REGION_MANY, 'payload.articles[featured].title': TITLE20}},
 'da-opener-many2': {'page': 'da-opener', 'variants': ['spread-2', 'type-only'], 'sides': ['R'], 'text': {'@da.route': LONG_ROUTE + ' → ' + LONG_ROUTE}},
 'da-opener-many-type': {'page': 'da-opener', 'variants': ['spread-1', 'type-only'], 'sides': ['L'], 'text': {'@da.regionLine': REGION_MANY, 'payload.articles[featured].title': TITLE20}},
 'da-opener-many-single': {'page': 'da-opener', 'variants': ['single', 'type-only'], 'text': {'@da.regionLine': REGION_MANY, '@da.route': LONG_ROUTE + ' → ' + LONG_ROUTE, 'payload.articles[featured].title': TITLE20}},
 'da-timeline': {'variant': 'photos-3', 'ifs': ['.userNotes'], 'repeat': {'payload.articles[i].stops': 1}, 'src': {'.photos[0].path': 1}},
 'da-timeline-1': {'page': 'da-timeline', 'variant': 'photos-1', 'ifs': ['.aiCaption'], 'repeat': {'payload.articles[i].stops': 2}},
 'da-timeline-2': {'page': 'da-timeline', 'variant': 'photos-2', 'ifs': ['.aiCaption'], 'repeat': {'payload.articles[i].stops': 2}},
 'da-timeline-0': {'page': 'da-timeline', 'variant': 'photos-0', 'ifs': ['.userNotes'], 'repeat': {'payload.articles[i].stops': 5}, 'text': {'@da.route': LONG_ROUTE}},
 'da-timeline-memo': {'page': 'da-timeline', 'variant': 'photos-1', 'ifs': ['.userNotes'], 'repeat': {'payload.articles[i].stops': 1}, 'text': {'.userNotes[0].text': MEMO_LONG, '.placeName': '성수동 대림창고 갤러리 앞 골목'}},
})

QS_LONG = '다음에도 같은 동네에서 만난다면 이번에는 어디에 먼저 가 보고 싶은가요?'
CASES.update({
 'da-places': {'repeat': {'@da.places': 5, 'payload.articles[featured].closingQuestions': 3}},
 'da-places-24': {'page': 'da-places', 'repeat': {'@da.places': 24, 'payload.articles[featured].closingQuestions': 3},
                  'text': {'.placeName': '성수동 대림창고 갤러리 앞 골목', '.text': QS_LONG}},
 'da-article': {'variant': 'hero-photo', 'repeat': {'@da.articlePhotos': 3}, 'src': {'@da.articleHero': 1, '.path': 1}, 'text': {'payload.articles[i].recallReason': ''}},
 'da-article-recall-badge': {'page': 'da-article', 'variant': 'hero-photo', 'ifs': ['payload.articles[i].recalled'], 'repeat': {'@da.articlePhotos': 2}, 'src': {'@da.articleHero': 1, '.path': 1},
                             'text': {'payload.articles[i].title': TITLE20, '.caption': MEMO_LONG[:40]}},
 'da-article-1': {'page': 'da-article', 'variant': 'hero-photo', 'repeat': {'@da.articlePhotos': 1}, 'src': {'@da.articleHero': 1, '.path': 1}, 'text': {'payload.articles[i].recallReason': '', '.caption': MEMO_LONG[:60]}},
 'da-article-none': {'page': 'da-article', 'variant': 'hero-none', 'repeat': {'@da.articleStops': 3}, 'ifs': ['.userNotes'], 'text': {'payload.articles[i].recallReason': ''}},
 'da-article-none-recalled': {'page': 'da-article', 'variant': 'hero-none', 'repeat': {'@da.articleStops': 2}, 'ifs': ['.aiCaption', 'payload.articles[i].recalled'], 'text': {'payload.articles[i].title': TITLE20}},
 'da-article-recalled': {'page': 'da-article', 'variant': 'recalled', 'ifs': ['payload.articles[i].recalled'], 'src': {'@da.articleHero': 1}},
 'da-article-recalled-long': {'page': 'da-article', 'variant': 'recalled', 'ifs': ['payload.articles[i].recalled'], 'text': {'payload.articles[i].title': TITLE20, '@da.articleRoute': LONG_ROUTE[:60], 'payload.articles[i].recallReason': ''}},
})

def body(n):
    s = ('연남동에서 보낸 날은 이번 달 데이트 기록에 한 번 있었고 그 경유지는 세 곳이었습니다. 같은 골목을 다른 날 다시 걸었고 비가 온 날의 대화와 사진이 함께 남았습니다. ' * 4)
    return s[:n - 1].rstrip() + '.'
TM_TITLE = '비가 오던 날 같은 골목을 다시 걸은 기록'
CASES.update({
 'sw-opener': {'variant': 'with-photo', 'src': {'@sw.openerPhoto': 1}},
 'sw-opener-type': {'page': 'sw-opener', 'variant': 'type-only'},
 'sw-opener-nowarm': {'page': 'sw-opener', 'variant': 'with-photo', 'text': {'payload.warmthIndex': ''}},
 'tm-lead': {'repeat': {'payload.theme.signals': 2}},
 'tm-lead-2': {'page': 'tm-lead', 'repeat': {'payload.theme.signals': 2}, 'text': {'.count': '128'}},
 'tm-lead-1': {'page': 'tm-lead', 'repeat': {'payload.theme.signals': 1}, 'text': {'.count': '128', '.value': '이번 달 주고받은 사진'}},
 'tm-lead-3': {'page': 'tm-lead', 'repeat': {'payload.theme.signals': 3}, 'text': {'.count': '128', 'payload.theme.headline': '비가 오던 날 같은 골목을 다시 걸은 달', 'payload.theme.lead': body(120)}},
 'tm-lead-4': {'page': 'tm-lead', 'repeat': {'payload.theme.signals': 4}, 'text': {'.count': '128', '.value': '신규 방문 장소와 다시 간 곳'}},
 'tm-articles-2': {'page': 'tm-articles', 'variant': 'grid-2', 'repeat': {'payload.articles': 2}, 'src': {'.photo': 1}, 'text': {'.body': body(250), '.title': TM_TITLE}},
 'tm-articles-3': {'page': 'tm-articles', 'variant': 'grid-3', 'repeat': {'payload.articles': 3}, 'src': {'.photo': 1}, 'text': {'.body': body(120), '.title': TM_TITLE}},
 'tm-articles-4': {'page': 'tm-articles', 'variant': 'grid-4', 'repeat': {'payload.articles': 4}, 'src': {'.photo': 1}, 'text': {'.body': body(75), '.title': TM_TITLE}},
 'tm-articles-4-nophoto': {'page': 'tm-articles', 'variant': 'grid-4', 'repeat': {'payload.articles': 4}, 'text': {'.body': body(250), '.title': TM_TITLE, '.photoAiCaption': ''}},
 'tm-articles-2-nophoto': {'page': 'tm-articles', 'variant': 'grid-2', 'repeat': {'payload.articles': 2}, 'text': {'.body': body(250), '.title': TM_TITLE, '.photoAiCaption': ''}},
})

B5 = {f'payload.partners[{i}].bigFive.{k}': v for i, vals in enumerate([(60, 70, 80, 50, 40), (55, 40, 20, 50, 45)]) for k, v in zip('ocean', vals)}
ST = {'payload.sternbergOverlap.intimacy.a': 70, 'payload.sternbergOverlap.intimacy.b': 70, 'payload.sternbergOverlap.passion.a': 60,
      'payload.sternbergOverlap.passion.b': 30, 'payload.sternbergOverlap.commitment.a': 80, 'payload.sternbergOverlap.commitment.b': 60}
S40 = '두 사람 모두 약속 시간보다 조금 일찍 도착해 기다리는 편입니다'[:40]
CASES.update({
 'dna-figure': {'variants': ['delta', 'chat'], 'repeat': {'payload.partners': 2}},
 'dna-figure-first-pending': {'page': 'dna-figure', 'variants': ['first', 'chat-pending'], 'repeat': {'payload.partners': 2}},
 'dna-figure-first-chat': {'page': 'dna-figure', 'variants': ['first', 'chat'], 'repeat': {'payload.partners': 2}},
 'dna-figure-delta-pending': {'page': 'dna-figure', 'variants': ['delta', 'chat-pending'], 'repeat': {'payload.partners': 2}},
 'dna-figure-100': {'page': 'dna-figure', 'variants': ['delta', 'chat'], 'repeat': {'payload.partners': 2},
                    'text': {'payload.score.total': '100.0', 'payload.score.previousTotal': '100.0', '@dna.chatDeltaText': '−12.5', '.labelKo': '마음을 먼저 건네고 오래 기다려 주는 사람', 'payload.explain': body(120)}},
 'dna-axes': {'repeat': {'payload.actionTips': 2, 'payload.strengths': 3, 'payload.complements': 3}, 'width': {**B5, **ST}},
 'dna-axes-max': {'page': 'dna-axes', 'lists': {'payload.strengths': [S40] * 4, 'payload.complements': [S40] * 4}, 'repeat': {'payload.actionTips': 2},
                  'width': {**B5, **ST}, 'text': {'payload.attachmentCombo.body': body(120), 'payload.sternbergOverlap.note': body(60), 'payload.attachmentCombo.headline': '서로의 속도를 기다려 주며 각자의 자리를 지키는 짝'}},
 'dna-axes-notips': {'page': 'dna-axes', 'repeat': {'payload.actionTips': 0, 'payload.strengths': 2, 'payload.complements': 2}, 'width': {**B5, **ST}},
})
RG_W = {'payload.measured.talkFirst.a.percent': 58, 'payload.measured.emoji.a.percent': 36}
CASES.update({
 'rough-guess': {'repeat': {'payload.estimates': 3}, 'ifs': [], 'width': RG_W},
 'rough-guess-similar': {'page': 'rough-guess', 'repeat': {'payload.estimates': 3}, 'ifs': ['.similar', 'payload.measured.reply.similar', 'payload.measured.emoji.similar'], 'width': RG_W},
 'rough-guess-nomeasure': {'page': 'rough-guess', 'repeat': {'payload.estimates': 3}, 'ifs': [], 'empty': ['.meas'], 'width': {}},
 'rough-guess-long': {'page': 'rough-guess', 'repeat': {'payload.estimates': 3}, 'ifs': [], 'width': RG_W,
     'text': {'.subject': '가나다라마바사아자차', 'payload.measured.reply.a.name': '가나다라마바사아자차', 'payload.measured.reply.b.name': '가나다라마바사아자차',
              'payload.measured.talkFirst.a.name': '가나다라마바사아자차', 'payload.measured.talkFirst.b.name': '가나다라마바사아자차',
              'payload.measured.emoji.a.name': '가나다라마바사아자차', 'payload.measured.emoji.b.name': '가나다라마바사아자차',
              'payload.measured.reply.a.text': '1시간 12분', 'payload.measured.reply.b.text': '1시간 40분',
              'payload.monthlyTopic.text': '가나다라마바사아자차님이 여행 숙소를 먼저 정하고 예약까지 마칠 확률 89%쯤'}},
})
CASES.update({
 'photo-break-land': {'page': 'photo-break', 'variant': 'land', 'src': {'payload.photo.path': 1}},
 'photo-break-port': {'page': 'photo-break', 'variant': 'port', 'src': {'payload.photo.path': 1}, 'text': {'payload.caption': '09.25 · 성수동 대림창고 갤러리 앞 골목에서 오래 서 있던 곳'}},
 'appendix-calendar': {'keep': ['@calendar.weeks', '.days']},
 'appendix-calendar-6w': {'page': 'appendix-calendar', 'repeat': {'@calendar.weeks': 6, '.days': 7}, 'text': {'@calendar.noStartNote': '사귄 날을 적으면 기념일이 표시됩니다', '@calendar.milestoneLine': '10월 13일 · 500일 · 10월 27일 · 2주년'}},
 'appendix-calendar-nostart': {'page': 'appendix-calendar', 'keep': ['@calendar.weeks', '.days'], 'text': {'@calendar.milestoneLine': ''}},
 'appendix-postcard': {'repeat': {'@appendix.postcards': 2}, 'src': {'.path': 1}},
 'appendix-postcard-1': {'page': 'appendix-postcard', 'repeat': {'@appendix.postcards': 1}, 'src': {'.path': 1}, 'text': {'.caption': '09.12 · 성수동 대림창고 갤러리 앞 골목'}},
 'next': {'repeat': {'payload.milestones': 2, 'payload.openingCorners': 1}, 'text': {'@next.emptyLine': ''}},
 'next-max': {'page': 'next', 'repeat': {'payload.milestones': 4, 'payload.openingCorners': 3}, 'text': {'@next.emptyLine': '', '.label': '함께한 지 1,000일', '.dateText': '10월 27일 화요일'}},
 'next-empty': {'page': 'next', 'repeat': {'payload.milestones': 0, 'payload.openingCorners': 0}, 'text': {'@next.emptyLine': '다음 달에는 표시할 기념일이 없습니다'}},
 'back': {'src': {'@back.photo': 1}},
 'back-nophoto': {'page': 'back', 'text': {'@issue.names': '가나다라마바사아자차 · 가나다라마바사아자차', '@issue.nickname': '가나다라마바사아자차'}},
})
ERR200 = ('8월 12일 대화의 보낸 사람이 바뀌어 실렸습니다. 서영이 보낸 말이 맞습니다. 같은 면의 사진 설명도 다른 날의 장소로 적혀 있었습니다. ' * 3)[:200]
CASES.update({
 'colophon': {'variant': 'one'},
 'colophon-two': {'page': 'colophon', 'variant': 'two', 'text': {'@colophon.names': '가나다라마바사아자차 · 가나다라마바사아자차 · 가나다라마바사아자차', '@colophon.versions': 'dna_v0 · chat_metrics_v0 · league_v0 · norm-synthetic-v3'}},
 'colophon-errata': {'variant': 'list', 'keep': ['payload.errata']},
 'colophon-errata-5': {'page': 'colophon-errata', 'variant': 'list', 'repeat': {'payload.errata': 5}, 'text': {'.where': '8월호 14쪽 · 데이트 아카이브 · 두 번째 기사 사진', '.text': ERR200}},
 'colophon-errata-none': {'page': 'colophon-errata', 'variant': 'none'},
})
LB_W = {f'payload.current.cards[{i}].stats.{k}': v for i, vals in enumerate([(81, 69, 34, 69, 36, 59), (18, 67, 25, 42, 61, 58)]) for k, v in zip(['pus', 'emp', 'att', 'def', 'tac', 'rea'], vals)}
EXC = '퇴근하고 산책 갈래? 오늘은 한강 쪽으로 가서 조금 오래 걷고 싶어. 바람이 좋으면 편의점에서 따뜻한 거 하나 사서 벤치에 앉아 있다가 들어가자. 너무 늦지 않게만.'
CASES.update({
 'league-board': {'variant': 'chat', 'repeat': {'payload.weeklyCards': 4}, 'width': LB_W},
 'league-board-5w': {'page': 'league-board', 'variant': 'chat', 'repeat': {'payload.weeklyCards': 5}, 'width': LB_W, 'text': {'.cards[0].ovr': '100', '.cards[1].ovr': '100'}},
 'league-board-pending': {'page': 'league-board', 'variant': 'chat-pending', 'repeat': {'payload.weeklyCards': 5}, 'width': LB_W,
                          'text': {'payload.current.cards[0].name': '가나다라마바사아자차', 'payload.current.cards[1].name': '가나다라마바사아자차', 'payload.current.cards[0].ovr': '100'}},
 'league-report': {'repeat': {'payload.matchReport.items': 7, 'payload.statChanges': 2, '.evidence': 1, 'payload.statBreakdown': 6}, 'ifs': ['.measured']},
 'league-report-3': {'page': 'league-report', 'repeat': {'payload.matchReport.items': 7, 'payload.statChanges': 3, '.evidence': 1, 'payload.statBreakdown': 6}, 'ifs': ['.measured'],
                     'text': {'.explanation': body(70), '.excerpt': EXC[:30]}},
 'league-report-2max': {'page': 'league-report', 'repeat': {'payload.matchReport.items': 7, 'payload.statChanges': 2, '.evidence': 1, 'payload.statBreakdown': 6}, 'ifs': ['.measured'],
                     'text': {'.explanation': body(120), '.excerpt': EXC[:60]}},
 'league-report-0': {'page': 'league-report', 'repeat': {'payload.matchReport.items': 7, 'payload.statChanges': 0, 'payload.statBreakdown': 6}, 'ifs': []},
})
TURN400 = (LONG_QUOTE + ' ' + MEMO_LONG + ' ' + LONG_QUOTE)[:400]
CASES.update({
 'sw-quotes': {'repeat': {'payload.main': 2, '.turns': 2, 'payload.sub': 3}},
 'sw-quotes-nosub': {'page': 'sw-quotes', 'repeat': {'payload.main': 2, '.turns': 3, 'payload.sub': 0}},
 'sw-quotes-6sub': {'page': 'sw-quotes', 'repeat': {'payload.main': 1, '.turns': 4, 'payload.sub': 6}, 'text': {'.text': LONG_QUOTE[:40]}},
 'sw-quotes-long': {'page': 'sw-quotes', 'repeat': {'payload.main': 1, '.turns': 2, 'payload.sub': 0}, 'text': {'.text': TURN400[:300]}},
})
SL120 = (MEMO_LONG * 2)[:120]
GA100 = (MEMO_LONG * 2)[:100]
CASES.update({
 'cover-type': {'text': {'@cover.headlineBy': ''}},
 'cover-type-quote': {'page': 'cover-type', 'text': {'@cover.headlineBy': '', '@cover.quote': LONG_QUOTE[:78], '@cover.headline': '비가 자주 오던 달에 두 사람이 같은 동네를 걸었다'}},
 'cover-type-nomonth': {'page': 'cover-type', 'text': {'@cover.headline': '천천히 와도 돼 오늘은 내가 갈게', '@cover.quote': '', '@cover.quoteBy': ''}},
 'setlog': {'variant': 'two', 'repeat': {'payload.columns': 2, '.entries': 3}, 'src': {'.photo.path': 1}},
 'setlog-one': {'page': 'setlog', 'variant': 'one', 'repeat': {'payload.columns': 1, '.entries': 3}, 'src': {'.photo.path': 1}, 'text': {'@setlog.overlapLine': ''}},
 'setlog-long': {'page': 'setlog', 'variant': 'two', 'repeat': {'payload.columns': 2, '.entries': 2}, 'src': {'.photo.path': 1}, 'text': {'.text': SL120[:60]}},
 'interview': {'repeat': {'payload.rounds': 1, '.questions': 3, '.answers': 2}},
 'interview-4': {'page': 'interview', 'repeat': {'payload.rounds': 1, '.questions': 4, '.answers': 2}, 'text': {'.own': MEMO_LONG[:24], '.predictedByPartner': MEMO_LONG[:12]}},
 'interview-long': {'page': 'interview', 'repeat': {'payload.rounds': 1, '.questions': 2, '.answers': 2}, 'text': {'.own': MEMO_LONG[:110], '.predictedByPartner': MEMO_LONG[:60]}},
 'interview-2rounds': {'page': 'interview', 'repeat': {'payload.rounds': 2, '.questions': 2, '.answers': 2}},
 'guest': {'repeat': {'payload.questions': 3, 'payload.responses': 4}},
 'guest-long': {'page': 'guest', 'repeat': {'payload.questions': 3, 'payload.responses': 2}, 'text': {'.answers[0].text': GA100, '.answers[1].text': GA100, '.answers[2].text': GA100, '.nickname': '가나다라마바사아자차'}},
 'over-shoulder': {'repeat': {'payload.cells': 6}},
 'over-shoulder-10': {'page': 'over-shoulder', 'repeat': {'payload.cells': 10}, 'text': {'.label': '먼저 말을 건 쪽이 매일 바뀐 커플의 비율', '.valueText': '저녁 7시 ~ 9시'}},
 'over-shoulder-1': {'page': 'over-shoulder', 'repeat': {'payload.cells': 1}, 'text': {'@os.redactedText': ''}},
 'sponsored': {'variant': 'with-image', 'src': {'payload.image.path': 1}},
 'sponsored-type': {'page': 'sponsored', 'variant': 'type-only', 'text': {'@sample.stamp': ''}},
 'sponsored-max': {'page': 'sponsored', 'variant': 'with-image', 'src': {'payload.image.path': 1},
                   'text': {'payload.brand': '가나다라마바사아자차카타파하가나다라마바', 'payload.headline': '가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나', 'payload.body': body(200)}},
 'sponsored-type-max': {'page': 'sponsored', 'variant': 'type-only',
                   'text': {'payload.brand': '가나다라마바사아자차카타파하가나다라마바', 'payload.headline': '가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나', 'payload.body': body(200)}},
})
