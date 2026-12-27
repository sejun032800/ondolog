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
 'note-list10': {'page': 'note', 'keep': ['@note.materials', '@note.volumes'],  # 첫 호 최악 10줄(R166-3)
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

# ── v4.2.6 · 묶음 12 ── 12월호 견본에는 없지만 실제 호에서 나오는 경우
C['note-list4'] = {'page': 'note', 'keep': ['@note.materials', '@note.volumes'],
                   'lists': {'@note.notUsed': ['데이트 아카이브 — 싣지 않은 데이트 2 · 사진 35장 · 메모 2개 · 장소 2곳', '각자의 하루 — 기록 9건 중 7건 실음'],
                             '@note.emptyCorners': ['특별 게스트 — 기념일이 없는 달이라 열리지 않았습니다', '협찬 — 이달의 협찬이 없습니다']}}
C['note-list3'] = {'page': 'note', 'keep': ['@note.materials', '@note.volumes'],
                   'lists': {'@note.notUsed': ['데이트 아카이브 — 싣지 않은 데이트 2 · 사진 35장 · 메모 2개 · 장소 2곳', '각자의 하루 — 기록 9건 중 7건 실음', '우리 사이 — 4회차 중 2회차 실음']},
                   'repeat': {'@note.emptyCorners': 0}}
M50A = '창가 자리에 앉아 해가 질 때까지 이야기했다. 커피가 식는 줄도 몰랐던 오후였고 좋았다.'       # 50자 안팎
M50B = '돌아가는 길에 같은 노래를 두 번이나 들었다. 다음에도 이 자리에 앉자고 둘이 약속했다.'
M150A = ('창가 자리에 앉아 오래 이야기했다. 해가 질 때까지 아무 말 없이 있어도 좋았다. 커피가 식는 줄도 모르고 창밖만 한참 바라보았다. 건너편 건물 유리에 노을이 번지는 것을 둘이 같이 보았다. '
         '나오는 길에 다음에도 이 자리에 앉자고 약속했고, 정말 그럴 것 같았다.')
M150B = ('나는 사실 그 카페에 들어가기 전부터 배가 고팠다. 그래도 창밖을 보는 옆얼굴이 좋아서 조금 더 참기로 했다. 노을이 다 지고 나서야 배고프다고 말했더니 한참을 웃었다. '
         '결국 골목 끝 국숫집까지 뛰어갔고, 마지막 손님으로 겨우 들어갔다. 그 국수가 올해 제일 맛있었다.')[:150]
def _memo(a, b): return {'.userNotes[0].text': a, '.userNotes[0].authorName': '— 서영의 메모', '.userNotes[1].text': b, '.userNotes[1].authorName': '— 세준의 메모', '.aiCaption': ''}
for _k, _a, _b in (('50', M50A, M50B), ('150', M150A, M150B)):
    C[f'da-opener-memo{_k}'] = {'page': 'da-opener', 'src': {'@da.articleHero': 1}, 'repeat': {'@da.openerStops': 1}, 'memo2': 1, 'text': _memo(_a, _b)}
    C[f'da-stops-memo{_k}'] = {'page': 'da-stops', 'variant': 'photos', 'repeat': {'@da.pageStops': 2, '@da.pagePhotos': 2}, 'src': {'.path': 1}, 'memo2': 1, 'text': _memo(_a, _b)}
    C[f'da-stops-0-memo{_k}'] = {'page': 'da-stops', 'variant': 'photos-0', 'repeat': {'@da.pageStops': 3, '@da.pagePhotos': 0}, 'memo2': 1, 'text': _memo(_a, _b)}
    C[f'da-night-memo{_k}'] = {'page': 'da-night', 'repeat': {'@da.nightStops': 1}, 'src': {'@da.nightPhoto': 1}, 'memo2': 1, 'text': _memo(_a, _b)}
    C[f'da-close-memo{_k}'] = {'page': 'da-close', 'variant': 'photos', 'repeat': {'@da.closeStops': 1, '@da.lastStops': 1}, 'keep': ['payload.articles[i].closingQuestions'], 'src': {'@da.closePhotos[0]': 1, '@da.closePhotos[1]': 1}, 'memo2': 1, 'text': _memo(_a, _b)}
    C[f'da-close-0-memo{_k}'] = {'page': 'da-close', 'variant': 'photos-0', 'repeat': {'@da.closeStops': 2, '@da.lastStops': 1}, 'keep': ['payload.articles[i].closingQuestions'], 'memo2': 1, 'text': _memo(_a, _b)}
# AI 표시가 물음마다 — 셋 다 AI / 셋 다 고정 물음
C['da-close-ai3'] = {**C['da-close'], 'page': 'da-close', 'keep': ['@da.closeStops', '@da.lastStops'], 'repeat': {'payload.articles[i].closingQuestions': 3}, 'ai2': 1, 'text': {'.aiMark': 'AI', '.text': '공방에 두고 온 두 그림, 찾아오면 어디에 걸어 둘까요?'}}
C['da-close-ai0'] = {**C['da-close'], 'page': 'da-close', 'keep': ['@da.closeStops', '@da.lastStops'], 'repeat': {'payload.articles[i].closingQuestions': 3}}
# 정오가 긴 달 — 8건 · 1,204자
_ER = ['“세 번째 질문”의 답 둘이 서로 바뀌어 실렸습니다. 세준 → 서영, 서영 → 세준이 맞습니다. 두 답의 원문은 그대로이고 이름표만 바뀌었습니다.',
       '데이트 날짜가 11월 8일로 실렸습니다. 11월 9일이 맞습니다. 같은 쪽 아래 “이날의 기록”의 요일도 토요일이 아니라 일요일입니다. 사진이 찍힌 시각과 들른 순서는 맞게 실렸습니다.',
       '두 번째 정류장의 이름이 “연남 책방”으로 실렸습니다. “연희 책방”이 맞습니다. 6쪽 사진 설명과 목차의 한 줄 소개에도 같은 이름이 잘못 들어가 있었습니다.',
       '사진 두 장의 순서가 바뀌어 실렸습니다. 위가 낮, 아래가 저녁 사진입니다.']
_EW = ['11월호 5쪽', '11월호 6쪽', '11월호 12쪽', '11월호 16쪽', '11월호 18쪽', '11월호 21쪽', '11월호 26쪽', '11월호 31쪽']
def _errata(total, n=8):
    ts, i = [_ER[k % 4] for k in range(n)], 0
    while sum(map(len, ts)) + sum(len(w) for w in _EW[:n]) < total: ts[i % n] += ' ' + _ER[(i + 1) % 4]; i += 1
    over = sum(map(len, ts)) + sum(len(w) for w in _EW[:n]) - total
    if over: ts[(i - 1) % n] = ts[(i - 1) % n][:-over - 1] + '.'
    return ts
C['colophon-errata-long'] = {'page': 'colophon-errata', 'variant': 'long', 'repeat': {'payload.errata': 8}, 'textSeq': {'.where': _EW, '.text': _errata(1204)}}
C['colophon-errata-long2'] = {'page': 'colophon-errata', 'variant': 'long', 'repeat': {'payload.errata': 2}, 'textSeq': {'.where': _EW, '.text': _errata(1204, 2)}}  # 두 건이 긴 경우
# 겹친 원 — 긴 이름 · 0개 · 다섯 개 몰림
_T = ['개방성', '성실성', '외향성', '친화성', '정서 안정성', '친밀', '열정', '헌신']
_N = "font-family: 'Saira Semi Condensed', Pretendard, sans-serif; font-weight: 300; font-size: 10pt"
def _josa(n):
    if n[-1].isascii(): return '이' if n[-1].lower() in 'bgklmnpt' else '가'  # 영문 — 견본용 어림(렌더러 규칙을 따름)
    c = ord(n[-1]) - 0xAC00
    return '이' if 0 <= c < 11172 and c % 28 else '가'
def _side(name, items):
    return (f'<div style="font-size: 8.5pt; font-weight: 700; margin-bottom: 2mm; text-wrap: balance; word-break: keep-all">{name}{_josa(name)} 높은 값</div>'
            + ''.join(f'<div style="margin-bottom: 1.4mm; text-align: center; line-height: 1.15"><div style="font-size: 8.5pt; font-weight: 700">{t}</div><div style="{_N}">{v}</div></div>' for t, v in items))
def _mid(items):
    return ('<div style="font-size: 8.5pt; font-weight: 700; margin-bottom: 2mm">닮은 점</div>'
            + ''.join(f'<div style="margin-bottom: 1.3mm; font-size: 8.5pt; line-height: 1.3; white-space: nowrap"><b style="font-weight: 700">{t}</b> <span style="{_N}">{v}</span></div>' for t, v in items))
def _hearts(a, b, A, B, mid):
    d = {'.vside-a': _side(a, A), '.vside-b': _side(b, B), '[data-sid="p27.041"]': '닮은 점', '[data-sid="p27.060"]': a, '[data-sid="p27.061"]': b,
         '[data-sid="p27.008"]': f'<span style="width: 2.4mm; height: 2.4mm; border-radius: 50%; background: #141414"></span>{a}',
         '[data-sid="p27.009"]': f'<span style="box-sizing: border-box; width: 2.4mm; height: 2.4mm; border-radius: 50%; border: 0.35mm solid #141414"></span>{b}',
         '.vmid': _mid(mid)}
    for k in ('015', '023', '031'): d[f'[data-sid="p27.{k}"]'] = f'● {a}'
    for k in ('017', '025', '033'): d[f'[data-sid="p27.{k}"]'] = f'○ {b}'
    return d
_P = lambda ks, v: [(_T[k], v) for k in ks]
C['dna-hearts-ko5'] = {'page': 'dna-hearts', 'dom': _hearts('제갈하늘빛', '남궁아름별', _P([1, 7], '81 · 58'), _P([2], '44 · 69'), _P([0, 3, 4, 5, 6], '72 · 78'))}
C['dna-hearts-en10'] = {'page': 'dna-hearts', 'dom': _hearts('Alexandria', 'Maximilian', _P([1, 7], '81 · 58'), _P([2, 5], '44 · 69'), _P([0, 3, 4, 6], '100 · 100'))}
C['dna-hearts-zero'] = {'page': 'dna-hearts', 'dom': _hearts('세준', '서영', _P([1, 4, 7], '81 · 58'), [], _P([0, 2, 3, 5, 6], '72 · 78'))}
C['dna-hearts-five'] = {'page': 'dna-hearts', 'dom': _hearts('세준', '서영', _P([0, 1, 2, 7, 4], '81 · 58'), _P([5], '70 · 88'), _P([3, 6], '72 · 78'))}
C['dna-hearts-five-en'] = {'page': 'dna-hearts', 'dom': _hearts('Alexandria', 'Maximilian', [], _P([4, 1, 2, 7, 0], '58 · 100'), _P([3, 5], '72 · 78'))}
# "같은 시간대" 표시가 모든 줄에서 같은 크기 · 자리
C['setlog-table-marks'] = {**C['setlog-table'], 'page': 'setlog-table', 'textSeq': {'.overlapMark': ['같은 시간대'] * 7}}

# ── v4.2.7 · 묶음 12b ──
def _n3(first): return {'page': 'note', 'keep': ['@note.materials', '@note.volumes'], 'repeat': {'@note.emptyCorners': 0},
                        'lists': {'@note.notUsed': [first, '각자의 하루 — 기록 9건 중 7건 실음', '우리 사이 — 4회차 중 2회차 실음']}}
C['note-list3-wrap'] = _n3('데이트 아카이브 — 싣지 않은 데이트 10 · 사진 35장 · 메모 7개 · 장소 9곳')
C['note-list3-wrap2'] = _n3('데이트 아카이브 — 싣지 않은 데이트 28 · 사진 288장 · 메모 28개 · 장소 38곳')
C['dna-hearts-mid6'] = {'page': 'dna-hearts', 'dom': _hearts('세준', '서영', _P([2], '81 · 58'), _P([5], '44 · 69'), _P([0, 1, 3, 4, 6, 7], '72 · 78'))}
C['dna-hearts-mid7'] = {'page': 'dna-hearts', 'dom': _hearts('세준', '서영', _P([2], '81 · 58'), [], _P([0, 1, 3, 4, 5, 6, 7], '72 · 78'))}
C['dna-hearts-mid8'] = {'page': 'dna-hearts', 'dom': _hearts('세준', '서영', [], [], _P(range(8), '72 · 78'))}
C['dna-hearts-mid8-100'] = {'page': 'dna-hearts', 'dom': _hearts('Alexandria', 'Maximilian', [], [], _P(range(8), '100 · 100'))}
