import sys; sys.dont_write_bytecode = True
"""ink 감사 · 견본이 함께 쓰는 경우 목록(garden cases.py 꼴). 키 = 경우 이름, 값 = resolve.js 설정(+ page · sides · widthSeq).
견본 글자는 12월호 견본(세준 · 서영 — 가상 커플)과 합성 문장뿐. `keep` = 틀 안 견본 항목을 그대로 둔다(12월호 재현)."""
import pathlib
PAGES = sorted(p.stem for p in (pathlib.Path(__file__).resolve().parent.parent / 'pages').glob('*.html'))

# ── 합성 긴 글(최악) ──
MEMO_LONG = ('창가 자리에 앉아 오래 이야기했다. 해가 질 때까지 아무 말 없이 있어도 좋았다. 커피가 식는 줄도 모르고 창밖만 한참 바라보았다. '
             '건너편 건물 유리에 노을이 번지는 것을 둘이 같이 보았다. 나오는 길에 다음에도 이 자리에 앉자고 약속했다.')          # 약 190자
ANS150 = ('주말 아침마다 같이 가던 동네 빵집이 문을 닫았을 때, 둘 다 아무 말 없이 같은 골목을 한 바퀴 더 걸었다. 그때 말하지 않아도 같은 마음이라는 걸 알았다. '
          '그 뒤로 새 빵집을 같이 찾는 게 작은 일이 됐다.')[:150]
GUEST100 = '두 사람을 처음 봤을 때부터 이상하게 잘 어울린다고 생각했어요. 말투도 걸음도 닮았는데 서로 모르는 척하는 게 제일 웃겼습니다. 오래오래 지금처럼요.'[:100]
SW_LONG = '오늘 하루 정말 길었지? 집에 가는 길에 네가 좋아하는 붕어빵 사 갈게. 팥이랑 슈크림 반반으로.'
CHEER40 = '오래오래 지금처럼, 서로의 편이 되어 주는 두 사람으로'[:40]
EXPL120 = ('넷째 주에 세준님의 연애 추진력이 오른 것은, 먼저 말을 건 비율이 첫째 주 46에서 넷째 주 53으로 늘었기 때문입니다. '
           '같은 주에 답장 간격도 짧아졌습니다.')[:120]
TITLE20 = '비가 그친 저녁 골목에서 오래 걸은 날'

C = {}
# 12월호 재현(견본 그대로)
DEC = {
 'cover-photo': {'src': {'@cover.photo': 1}},
 'contents': {'variant': 'with-photo', 'keep': ['@toc'], 'src': {'@cover.photo': 1}},
 'note': {'keep': ['@note.materials', '@note.volumes'], 'repeat': {'@note.notUsed': 0, '@note.emptyCorners': 0}},
 'da-opener': {'src': {'@da.articleHero': 1}, 'keep': ['@da.openerStops']},
 'da-stops': {'variant': 'photos', 'keep': ['@da.pageStops', '@da.pagePhotos'], 'src': {'.path': 1}},
 'da-night': {'keep': ['@da.nightStops'], 'src': {'@da.nightPhoto': 1}},
 'da-close': {'variant': 'photos', 'keep': ['@da.closeStops', '@da.lastStops', 'payload.articles[i].closingQuestions'], 'src': {'@da.closePhotos[0]': 1, '@da.closePhotos[1]': 1}},
 'sweet-words': {'variant': 'many', 'keep': ['@sw.items']},
 'tm-opener': {'src': {'@tm.openerPhoto': 1}},
 'tm-story': {'keep': ['@tm.bodyParasA', '@tm.bodyParasB'], 'src': {'payload.articles[i].photo': 1}},
 'tm-story-dark': {'keep': ['@tm.bodyParasA', '@tm.bodyParasB'], 'src': {'payload.articles[i].photo': 1}},
 'tm-story-pair': {'keep': ['@tm.pairArticles'], 'src': {'@tm.pairPhotos[0]': 1, '@tm.pairPhotos[1]': 1}},
 'break-love': {},
 'setlog-opener': {'src': {f'@setlog.openerPhotos[{k}].path': 1 for k in range(3)}},
 'setlog-side-a': {'keep': ['@setlog.col.entries'], 'src': {'@setlog.col.photos[0].path': 1}},
 'setlog-table': {'keep': ['@setlog.timeline'], 'src': {'@setlog.tablePhoto.path': 1}},
 'setlog-side-b': {'keep': ['@setlog.col.entries'], 'src': {'@setlog.col.photos[0].path': 1, '@setlog.col.photos[1].path': 1}},
 'interview': {'variants': ['r4', 'normal'], 'keep': ['payload.rounds', '.questions', '.answers']},
 'guest-open': {'keep': ['@guest.qResponses', '@guest.lineTags'], 'src': {'@guest.photos[0].path': 1, '@guest.photos[1].path': 1}, 'width': {'.positionPct': 50}, 'widthSeq': {'.positionPct': [0.0, 16.7, 50.0, 83.3]}},
 'guest-q': {'keep': ['@guest.qResponses', '@guest.lineTags', 'payload.cheers'], 'src': {'@guest.photos[0].path': 1, '@guest.photos[1].path': 1}, 'width': {'.positionPct': 50}, 'widthSeq': {'.positionPct': [16.7, 33.3, 66.7, 83.3]}},
 'guest-q-b': {'keep': ['@guest.qResponses', '@guest.lineTags', 'payload.cheers'], 'src': {'@guest.photos[0].path': 1, '@guest.photos[1].path': 1}, 'width': {'.positionPct': 50}, 'widthSeq': {'.positionPct': [0.0, 16.7, 33.3, 50.0]}},
 'dna-opener': {'src': {'@dna.openerPhoto': 1}},
 'break-days': {'variant': 'd3'},
 'dna-match': {'variant': 'chat', 'width': {'@dna.initiationA': 52, '@dna.receivedA': 49}},
 'dna-traits': {}, 'dna-hearts': {},
 'rough-guess': {}, 'rough-guess-measured': {'src': {'@guess.photo': 1}},
 'league-cards': {}, 'league-report': {'keep': ['payload.statBreakdown', 'payload.statChanges']},
 'over-opener': {}, 'over-stats': {},
 'sponsored': {}, 'sponsored-more': {},
 'appendix-calendar': {'keep': ['@calendar.weeks', '.days'], 'src': {'@calendar.photo': 1}},
 'appendix-postcards': {'keep': ['@appendix.postcards'], 'src': {'.path': 1}},
 'next': {'keep': ['@next.dates', 'payload.openingCorners'], 'repeat': {'payload.milestones': 0}},
 'colophon-errata': {'repeat': {'payload.errata': 0}},
 'back': {'keep': ['@issue.barcodeDigits']},
}
C.update(DEC)

# 변형 · 최악 · 최소
SP = {f'payload.sponsors[{n}].{k}': '' for n in range(1, 5) for k in ('name', 'nameEn', 'category · .area', 'body', 'benefit')}
C.update({
 'break-days-1000': {'page': 'break-days', 'variant': 'd4', 'text': {'@breakDays.number': '1000'}, 'sides': ['R']},  # v4.2.3 — 4자리 날수(PE 11d)
 'break-days-9999': {'page': 'break-days', 'variant': 'd4', 'text': {'@breakDays.number': '9999'}, 'sides': ['R']},  # 4자리 최악 폭
 'break-days-37': {'page': 'break-days', 'text': {'@breakDays.number': '37'}, 'sides': ['R']},
 'cover-type': {'page': 'cover-photo', 'sides': ['R']},
 'contents-type': {'page': 'contents', 'variant': 'type-only', 'repeat': {'@toc': 8}, 'sides': ['L']},
 'contents-15': {'page': 'contents', 'variant': 'with-photo', 'repeat': {'@toc': 15}, 'src': {'@cover.photo': 1},
                 'text': {'.desc': '데이트 아카이브 · 12월의 하루 2편 · 정류장 9곳 · 사진 21장'}, 'sides': ['L']},
 'note-max': {'page': 'note', 'repeat': {'@note.materials': 6, '@note.volumes': 4},
              'lists': {'@note.notUsed': ['다정한 말들 — 지면 상한을 넘은 말 4개', '함께한 하루 — 싣지 않은 데이트 2편 · 사진 31장'],
                        '@note.emptyCorners': ['어깨너머 — 활성 커플이 100쌍보다 적어 싣지 않았습니다', '연애리그 — 대화가 오간 주가 두 주보다 적어 싣지 않았습니다',
                                               '특별 게스트 — 기념일이 없는 달이라 열리지 않았습니다', '협찬 — 이달의 협찬이 없습니다']}},
 'note-list10': {'page': 'note', 'repeat': {'@note.materials': 6, '@note.volumes': 4},  # 첫 호 최악 10줄(R166-3)
              'lists': {'@note.notUsed': ['다정한 말들 — 지면 높이를 넘은 말 4개', '함께한 하루 — 싣지 않은 데이트 2편 · 사진 31장', '이달의 우리 — 싣지 않은 이야기 1편'],
                        '@note.emptyCorners': ['어깨너머 — 활성 커플이 100쌍보다 적어 싣지 않았습니다', '연애리그 — 대화가 오간 주가 두 주보다 적어 싣지 않았습니다',
                                               '특별 게스트 — 기념일이 없는 달이라 열리지 않았습니다', '협찬 — 이달의 협찬이 없습니다', '각자의 하루 — 두 사람 모두의 기록이 있는 날이 없습니다',
                                               '우리 사이 — 두 사람이 함께 답한 회차가 없습니다', '두 사람의 결 — 성격 검사를 한 사람만 마쳤습니다']}},
 'note-empty': {'page': 'note', 'repeat': {'@note.materials': 3, '@note.volumes': 2, '@note.notUsed': 0, '@note.emptyCorners': 0}},
 'da-opener-type': {'page': 'da-opener', 'keep': ['@da.openerStops'], 'text': {'payload.articles[featured].title': TITLE20}},
 'da-opener-long': {'page': 'da-opener', 'src': {'@da.articleHero': 1}, 'repeat': {'@da.openerStops': 1}, 'text': {'.userNotes[0].text': MEMO_LONG + ' ' + MEMO_LONG[:60], '.aiCaption': ''}},
 'da-stops-1': {'page': 'da-stops', 'variant': 'photos', 'repeat': {'@da.pageStops': 1, '@da.pagePhotos': 1}, 'src': {'.path': 1}, 'text': {'.userNotes[0].text': MEMO_LONG, '.aiCaption': ''}},
 'da-stops-2long': {'page': 'da-stops', 'variant': 'photos', 'repeat': {'@da.pageStops': 2, '@da.pagePhotos': 2}, 'src': {'.path': 1}, 'text': {'.userNotes[0].text': MEMO_LONG, '.aiCaption': ''}},
 'da-stops-0': {'page': 'da-stops', 'variant': 'photos-0', 'repeat': {'@da.pageStops': 4, '@da.pagePhotos': 0}},  # v4.2.2: 정류장 글이 든 견본(메모 없는 정류장 = AI 글)
 'da-stops-ai': {'page': 'da-stops', 'variant': 'photos-0', 'repeat': {'@da.pageStops': 3, '@da.pagePhotos': 0}, 'text': {'.userNotes[0].text': '', '.userNotes[0].authorName': '', '.aiCaption': '창가 자리에서 오래 머문 오후, 사진 한 장을 남겼습니다.'}},
 'da-night-type': {'page': 'da-night', 'keep': ['@da.nightStops'], 'text': {'.userNotes[0].text': MEMO_LONG}},
 'da-close-0': {'page': 'da-close', 'variant': 'photos-0', 'repeat': {'@da.closeStops': 2, '@da.lastStops': 1}, 'keep': ['payload.articles[i].closingQuestions'], 'text': {'.userNotes[0].text': MEMO_LONG[:120], '.aiCaption': ''}},
 'sw-1': {'page': 'sweet-words', 'variant': 'few', 'repeat': {'@sw.items': 1}},
 'sw-2': {'page': 'sweet-words', 'variant': 'few', 'repeat': {'@sw.items': 2}, 'text': {'.text': SW_LONG}},
 'sw-13': {'page': 'sweet-words', 'variant': 'many', 'repeat': {'@sw.items': 13}, 'text': {'.text': SW_LONG[:30]}},  # 두 줄짜리 13개 — 카메라 윗면(169mm) 안(R190-6)
 'sw-9long': {'page': 'sweet-words', 'variant': 'many', 'repeat': {'@sw.items': 9}, 'text': {'.text': SW_LONG[:46]}},  # 세 줄짜리는 9개까지 — 넘는 말은 렌더러가 통째로 빼고 발행 노트에 적음
 'tm-opener-type': {'page': 'tm-opener'},
 'tm-story-type': {'page': 'tm-story', 'keep': ['@tm.bodyParasA', '@tm.bodyParasB'], 'text': {'payload.articles[i].quote.text': '', 'payload.articles[i].photoAiCaption': ''}},
 'tm-story-dark-type': {'page': 'tm-story-dark', 'keep': ['@tm.bodyParasA', '@tm.bodyParasB']},
 'tm-story-pair-1': {'page': 'tm-story-pair', 'repeat': {'@tm.pairArticles': 1}, 'src': {'@tm.pairPhotos[0]': 1}},
 # v4.2.5 — 면 주인 바꿈(기록이 많은 사람이 side-a) · 영문 줄 빈 값 · 1~2명일 때 안내 둘째 문장(PM 11f-3 · 4)
 'setlog-side-a-her': {'page': 'setlog-side-a', 'keep': ['@setlog.col.entries'], 'src': {'@setlog.col.photos[0].path': 1}, 'text': {'@setlog.col.dayEn': 'HER DAY', '@setlog.col.relationLabel': '— 여자친구편'}},
 'setlog-side-b-his': {'page': 'setlog-side-b', 'keep': ['@setlog.col.entries'], 'src': {'@setlog.col.photos[0].path': 1, '@setlog.col.photos[1].path': 1}, 'text': {'@setlog.col.dayEn': 'HIS DAY', '@setlog.col.relationLabel': '— 남자친구편'}},
 'setlog-side-a-noen': {'page': 'setlog-side-a', 'keep': ['@setlog.col.entries'], 'src': {'@setlog.col.photos[0].path': 1}, 'text': {'@setlog.col.dayEn': ''}},
 'setlog-side-b-noen': {'page': 'setlog-side-b', 'keep': ['@setlog.col.entries'], 'src': {'@setlog.col.photos[0].path': 1, '@setlog.col.photos[1].path': 1}, 'text': {'@setlog.col.dayEn': ''}},
 'guest-open-few': {'page': 'guest-open', 'repeat': {'@guest.qResponses': 2, '@guest.lineTags': 2}, 'src': {'@guest.photos[0].path': 1, '@guest.photos[1].path': 1}, 'width': {'.positionPct': 50},
                    'text': {'@guest.howLine2': '주변인들에게 ‘우리’에 대해 궁금한 점을 선택해 주셨고, 지인이 답변을 남겼습니다.'}},
 'setlog-side-a-6': {'page': 'setlog-side-a', 'repeat': {'@setlog.col.entries': 6}, 'text': {'.text': '출근 전에 샌드위치를 직접 만들었다. 베이컨이 조금 탔지만 바나나로 덮었다.'}},
 'setlog-side-a-1': {'page': 'setlog-side-a', 'repeat': {'@setlog.col.entries': 1}, 'text': {'payload.overlapLine': ''}},
 'setlog-side-b-2': {'page': 'setlog-side-b', 'repeat': {'@setlog.col.entries': 2}},
 'setlog-table-8': {'page': 'setlog-table', 'repeat': {'@setlog.timeline': 8}, 'src': {'@setlog.tablePhoto.path': 1}},
 'setlog-table-one': {'page': 'setlog-table', 'repeat': {'@setlog.timeline': 5}, 'text': {'payload.columns[1].name': '', '@setlog.cols[1].rangeLabel': ''}},
 'interview-long': {'page': 'interview', 'variants': ['r4', 'long'], 'keep': ['payload.rounds'], 'repeat': {'.questions': 2, '.answers': 2},
                    'text': {'.own': ANS150, '.predictedByPartner': ANS150}},
 'interview-r5': {'page': 'interview', 'variants': ['r5', 'normal'], 'repeat': {'payload.rounds': 5}, 'keep': ['.questions', '.answers']},
 'interview-1q': {'page': 'interview', 'variants': ['r4', 'normal'], 'repeat': {'payload.rounds': 1, '.questions': 1}, 'keep': ['.answers']},
 'guest-open-1': {'page': 'guest-open', 'repeat': {'@guest.qResponses': 1, '@guest.lineTags': 1}, 'width': {'.positionPct': 50}},
 'guest-q-max': {'page': 'guest-q', 'variants': ['grid'], 'repeat': {'@guest.qResponses': 4, '@guest.lineTags': 1, 'payload.cheers': 2}, 'text': {'.text': GUEST100, '.message': CHEER40},
                 'width': {'.positionPct': 50}, 'widthSeq': {'.positionPct': [50]},
                 'textSeq': {'.nickname': ['수아 · 지현 · 민호 · 하린'], '.relation': ['고등학교 친구 · 대학 동기 · 회사 동료 · 동아리 선배']}},  # 넷이 같은 칸 → 이름표 하나
 'guest-q-b-type': {'page': 'guest-q-b', 'repeat': {'@guest.qResponses': 3, '@guest.lineTags': 2, 'payload.cheers': 1}, 'width': {'.positionPct': 50}, 'widthSeq': {'.positionPct': [0, 100]},
                   'textSeq': {'.nickname': ['수아 · 지현 · 민호', '하린'], '.relation': ['고등학교 친구 · 대학 동기 · 회사 동료', '동아리 선배']}},  # 같은 칸 셋 → 렌더러가 한 이름표로 합침
 'guest-q-merge': {'page': 'guest-q', 'repeat': {'@guest.lineTags': 3}, 'width': {'.positionPct': 50}, 'widthSeq': {'.positionPct': [0, 16.7, 33.3]},
                   'textSeq': {'.nickname': ['수아 · 지현', '민호 · 하린 · 서진', '다온'], '.relation': ['고등학교 친구 · 대학 동기', '회사 동료 · 동아리 선배 · 사촌', '이웃']}},  # 이웃 칸 셋 · 합친 이름표
 'dna-opener-type': {'page': 'dna-opener'},
 'dna-match-pending': {'page': 'dna-match', 'variant': 'chat-pending', 'text': {'payload.score.chatDelta.reply': '', 'payload.score.chatDelta.balance': '', '@dna.matchTitle': '성격에서 71', 'payload.score.total': '71'}},
 'rough-guess-measured-type': {'page': 'rough-guess-measured'},
 'league-report-0': {'page': 'league-report', 'repeat': {'payload.statBreakdown': 0, 'payload.statChanges': 0}},
 'league-report-2': {'page': 'league-report', 'variants': ['compact'], 'repeat': {'payload.statBreakdown': 2, 'payload.statChanges': 2}, 'text': {'.explanation': EXPL120}},
 'sponsored-1': {'page': 'sponsored', 'text': SP},
 'calendar-6w': {'page': 'appendix-calendar', 'repeat': {'@calendar.weeks': 6, '.days': 7}, 'src': {'@calendar.photo': 1}, 'textSeq': {'.day': ['', '', '', '', '', '', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31', '', '', '', '', ''], '.holiday': ['']*20+['광복절']+['']*21, '.mark': ['']*42, '.dayCount': [(f'{727+i-6}일' if d else '') for i,d in enumerate(['', '', '', '', '', '', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31', '', '', '', '', ''])]}},
 'calendar-type': {'page': 'appendix-calendar', 'keep': ['@calendar.weeks', '.days']},
 'postcards-1': {'page': 'appendix-postcards', 'repeat': {'@appendix.postcards': 1}, 'src': {'.path': 1}},
 'next-max': {'page': 'next', 'repeat': {'@next.dates': 5, 'payload.milestones': 4, 'payload.openingCorners': 3}, 'text': {'.label': '600일 · 3월 22일 월요일'}},
 'next-empty': {'page': 'next', 'repeat': {'@next.dates': 1, 'payload.milestones': 0, 'payload.openingCorners': 0}, 'text': {'@next.milestoneNote': '', '@next.nextMilestoneLine': ''}},
 'colophon-errata-5': {'page': 'colophon-errata', 'repeat': {'payload.errata': 5}, 'text': {'@errata.firstIssueLine': ''}},
})
IV2 = {"text": {"@iv.roundTitle": "둘째 주의<br/>질문들.", "@iv.roundRange": "2회차 · 12월 8일 화요일 — 12월 14일 월요일"}, "textSeq": {".seq": ["01", "02", "03", "04"], ".typeLabel": ["취향형 · 겨울 질문", "관찰형 · 고정 질문", "관계형 · 고정 질문", "AI 맞춤 질문"], ".text": ["올겨울 꼭 먹고 싶은 간식은?", "상대가 요즘 가장 많이 하는 말은?", "다음 기념일에 꼭 하고 싶은 것 하나는?", "전시를 보고 나와 강까지 걸어간 이유는?"], ".aiMark": ["AI"], ".basis": ["", "", "", "12.14 전시장 사진 14장 · 세준의 메모 “진짜 노을 보러 나왔어”"], ".name": ["세준", "서영", "세준", "서영", "세준", "서영", "세준", "서영"], ".own": ["붕어빵. 무조건 팥으로.", "군고구마.", "“이거 봐 봐.” 사진 보여 줄 때마다.", "“잠깐만, 이것만 하고.”", "처음 만난 카페에 다시 가기.", "서로에게 편지 쓰기.", "화면 속 노을이 너무 진짜 같아서.", "세준이가 먼저 손 잡고 나가서."], ".predictedByPartner": ["호떡이라고 할 것 같은데.", "붕어빵 슈크림.", "“배고파.”", "“잠깐만” 아니면 “테스트 중.”", "한강 피크닉.", "사진관에서 같이 사진 찍기.", "그냥 걷고 싶어서라고 할 듯.", "노을 보고 싶어서."], ".partnerName": ["— 서영", "— 세준", "— 서영", "— 세준", "— 서영", "— 세준", "— 서영", "— 세준"]}}
C['interview-w2'] = {'page': 'interview', 'variants': ['r4', 'normal'], 'keep': ['payload.rounds', '.questions', '.answers'], 'html': {**IV2['text'], '@iv.introLine': '4회차 중 2회차를 실었습니다. 한 사람만 답한 3·4회차는 다음 호로 넘어갑니다.'},
                     'textSeq': {**IV2['textSeq'], '.currentMark': ['', '●', '', '']}}
CASES = C
