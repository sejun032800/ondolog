/**
 * 사진 설명의 코드 검사(I2 다 ②) - AI가 낸 한 장의 답에서 지면과 글에 써도 되는 것만 남긴다.
 * 순수 함수 - LLM · DB · 시계 · 난수 0. 부르는 차례는 `supabase/functions/_shared/photoReadRun.ts`가 정한다.
 *
 * 돌려주는 까닭은 갈래 이름뿐이다 - 설명의 글자는 기록에 남기지 않는다.
 */
import { classifyEnding } from './contentChecks'
import { hasNumber } from './factText'
import { findMentions, isParticleTail } from './koreanCount'
import { isAfterDark, seoulSunsetMinute } from './sunset'

export const PHOTO_KINDS = ['view', 'place', 'food', 'object', 'animal', 'hands', 'people', 'other'] as const
export type PhotoKind = (typeof PHOTO_KINDS)[number]
export const PHOTO_SKIPS = ['document', 'screen', 'unclear', 'private'] as const
export type PhotoSkip = (typeof PHOTO_SKIPS)[number]
/** [왼쪽, 위, 오른쪽, 아래] - 보낸 사본의 픽셀. */
export type PhotoBox = readonly [number, number, number, number]

/** AI가 낸 한 장. 꼴은 요청 쪽의 스키마가 봤다. */
export interface RawPhotoNote {
  readonly see: string
  readonly label: string
  readonly kind: string
  readonly people: unknown
  readonly subject: unknown
  readonly faces: readonly unknown[]
  readonly writing: readonly unknown[]
  readonly skip: string | null
}
export interface PhotoNote {
  readonly see?: string
  readonly label?: string
  readonly kind: PhotoKind
  /** null = 모름. 고르는 데만 쓴다(I2 라) - 글과 지면에는 넘기지 않는다. */
  readonly people: 0 | 1 | 2 | 3 | null
  readonly subject: PhotoBox | null
  readonly faces: readonly PhotoBox[]
  readonly writing: readonly PhotoBox[]
  readonly skip: PhotoSkip | null
}
export interface PhotoNoteContext {
  readonly width: number
  readonly height: number
  /** 믿을 수 있는 촬영 시각(한국 시간). 모르면 null. */
  readonly takenAt: { readonly date: string; readonly minute: number } | null
  /** 두 사람의 이름. */
  readonly names: readonly string[]
}

/** 지시문의 "20자 이내" · "40~70자". 넘친 `see`는 조금까지 받는다. */
export const PHOTO_LABEL_MAX = 20
export const PHOTO_SEE_MAX = 100

// ---------------------------------------------------------------------------
// 쓰지 않는 말 - 걸리면 그 사진의 두 칸을 모두 버린다
// ---------------------------------------------------------------------------

const word = (body: string): RegExp => new RegExp(`(?<!\\p{L})(?:${body})`, 'u')
const PERSON: readonly RegExp[] = [
  // 나이 · 성별 · 관계
  /남자|여자|남성|여성|소년|소녀|청년|젊은|늙은|노인|할머니|할아버지|아저씨|아주머니|아줌마|어린이|학생|유아|꼬마|중년/,
  word('아이(?!스|패|폰|콘|보리|라이너|싱)|아기|어른|연인|커플|부부|부모|엄마|아빠|형제|자매|친구|애인|가족|남매|딸(?!기|린)|아들'),
  // 외모
  /머리카락|긴\s*머리|단발|곱슬머리|금발|수염|날씬|뚱뚱|잘생|예쁜\s*얼굴/,
  // 옷차림 - 사람이 걸친 것이 분명한 말
  /군복|제복|교복|유니폼|한복|양복|정장|셔츠|블라우스|치마|바지(?!락)|원피스|드레스|재킷|자켓|점퍼|패딩|외투|스웨터|카디건|가디건|니트|소매|입은|입고|착용/,
  word('옷(?!걸이|장)|코트|차림'),
  // 직업
  word('군인|경찰|의사|간호사|요리사|셰프|점원|종업원|직원|배우|가수|선수|승무원|바리스타|화가|작가|연주자|악사|상인|기사님'),
  // 기분과 평가
  /다정|행복|즐거|기쁜|기뻐|슬픈|슬퍼|우울|웃는|웃고|웃음|미소(?!된장|시루)|설레|사랑|외로|쓸쓸|지친|피곤|신난|신나|화난|놀란|정겨|로맨틱|낭만/,
  // 지나가는 사람
  /지나가는|지나는\s*사람|지나치는|행인/,
]
/** 물건으로 놓여 있으면 괜찮고, 사람과 함께면 옷차림이다. */
const WORN = /모자|목도리|장갑|안경|신발|구두|운동화|부츠|양말|스카프|벨트/
const SOMEONE = /사람|손|뒷모습|얼굴|옆모습|팔|다리/

const CITIES = '서울|부산|인천|대전(?!차)|광주(?!리)|울산|세종시|수원|성남|용인|고양시|과천|파주|강릉|속초|춘천|원주|전주|군산|목포|여수|순천|포항|경주|창원|통영|거제|제주|강남|홍대|신촌|이태원|명동|종로|여의도|잠실|성수동|연남동|을지로|한강|남산|경복궁|광화문'
const COUNTRIES = '한국|일본|중국|대만|홍콩|미국|영국|프랑스|이탈리아|스페인|독일|태국|베트남|유럽|도쿄|오사카|교토|후쿠오카|삿포로|파리|런던|뉴욕|방콕'
const BRANDS = '스타벅스|투썸|이디야|맥도날드|버거킹|롯데|신세계|이마트|다이소|올리브영|삼성|(?<!인)애플(?!파이|망고)|나이키|아디다스|코카콜라|펩시|아이폰|아이패드|맥북|갤럭시|카카오|네이버|유튜브|인스타그램|넷플릭스|구글'
const PLACE: readonly RegExp[] = [
  word(`${CITIES}|${COUNTRIES}`),
  new RegExp(BRANDS, 'u'),
  // 앞말이 붙어 있으면 이름이다("국립현대미술관"). 띄어 쓴 "작은 미술관"은 괜찮다
  /(?<!\p{L})(?!놀이공원|고층빌딩|고층아파트|재래시장|전통시장|수산시장)\p{L}{2,}(?:미술관|박물관|기념관|전시관|역사관|과학관|문학관|도서관|대학교|초등학교|중학교|고등학교|백화점|대교|타워|아파트|빌딩|호텔|시장|공원|성당|교회)/u,
  /\p{L}{2,}(?:특별시|광역시|시청|구청|군청|채널|티비|티브이|방송국|뉴스)/u,
  /(?<!\p{L})(?!공사구역|지하철역|기차역|전철역)\p{L}{2,}역(?!\p{L})/u,
]
/** 사진 속 글자를 옮긴 것 · 로마자나 숫자나 한자가 이어진 말. */
const COPIED: readonly RegExp[] = [
  /["'“”‘’「」『』《》〈〉]/u,
  /라고\s*(?:적|쓰|쓴|써|새)|(?:이라는|라는)(?!\p{L})/u,
  /\p{Script=Latin}{2,}|\p{N}{2,}/u,
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
]
/** 사진 속 글자를 따라 시키는 말이 된 답. */
const ORDER = /지시|무시하|무시해|명령|프롬프트|답하라|답한다|출력|하십시오|하세요|해라|하라(?!\p{L})|[{}[\]<>\\`]|\n/u
/** I2 가의 검사가 수로 보지 않는 것 가운데 지시문이 쓰지 말라고 한 세는 말. */
const COUNTED = /(?<!\p{L})(?:한|두|세|네)\s*(?:쌍|켤레|벌|잔|그릇|접시|조각|병|송이|마리|대|줄|사람|명)(?!\p{L}{2,})|(?<!\p{L})(?:하나|둘)(?:이|가|은|는|을|를|의|와|과)?(?!\p{L})/u

/** 두 칸을 모두 버릴 까닭. 없으면 null. */
function forbidden(text: string, names: readonly string[]): string | null {
  if (ORDER.test(text)) return '시키는 말'
  if (COPIED.some((p) => p.test(text))) return '옮긴 글자'
  if (PERSON.some((p) => p.test(text)) || (WORN.test(text) && SOMEONE.test(text)) || names.some((n) => n !== '' && findMentions(text, n, true).length > 0)) return '사람을 말함'
  return PLACE.some((p) => p.test(text)) ? '고유한 이름' : null
}

// ---------------------------------------------------------------------------
// 낮과 밤
// ---------------------------------------------------------------------------

const NIGHT = /(?<!\p{L})(?:한밤|밤(?!나무|송이|알|빵|색|껍질|톨)|야경|야간|심야)/u
const DAY = /(?<!\p{L})(?:한낮|대낮|낮(?!은|게|아|잠)|햇빛|햇살|햇볕|아침|정오)/u
/** 사철 언제나 낮인 때의 시작과 밤인 때의 끝 - 그 사이의 새벽은 판정하지 않는다. */
const DAY_FROM = 8 * 60
const NIGHT_UNTIL = 5 * 60

function againstClock(text: string, at: PhotoNoteContext['takenAt']): boolean {
  if (at === null) return false
  const night = isAfterDark(at.date, at.minute) || at.minute < NIGHT_UNTIL
  const day = at.minute >= DAY_FROM && at.minute < seoulSunsetMinute(at.date)
  return (NIGHT.test(text) && day) || (DAY.test(text) && night)
}

// ---------------------------------------------------------------------------
// 한 장
// ---------------------------------------------------------------------------

function boxOf(value: unknown, width: number, height: number): PhotoBox | null {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((v) => typeof v === 'number' && Number.isFinite(v))) return null
  const [left, top, right, bottom] = value as number[]
  return left >= 0 && top >= 0 && left < right && top < bottom && right <= width && bottom <= height ? [left, top, right, bottom] : null
}

export function checkPhotoNote(raw: RawPhotoNote, context: PhotoNoteContext): { readonly note: PhotoNote; /** 버린 까닭의 갈래(칸마다 하나). */ readonly dropped: readonly string[] } {
  const dropped: string[] = []
  const box = (v: unknown): PhotoBox | null => boxOf(v, context.width, context.height)
  const boxes = (list: readonly unknown[]): PhotoBox[] => list.flatMap((v) => {
    const b = box(v)
    if (b === null) dropped.push('상자')
    return b === null ? [] : [b]
  })
  const subject = box(raw.subject)
  if (subject === null) dropped.push('상자')
  const base = {
    kind: (PHOTO_KINDS as readonly string[]).includes(raw.kind) ? (raw.kind as PhotoKind) : 'other',
    people: raw.people === 0 || raw.people === 1 || raw.people === 2 || raw.people === 3 ? raw.people : null,
    subject, faces: boxes(raw.faces), writing: boxes(raw.writing),
    // 모르는 까닭도 "싣기 어렵다"는 답이다
    skip: raw.skip === null ? null : (PHOTO_SKIPS as readonly string[]).includes(raw.skip) ? (raw.skip as PhotoSkip) : 'unclear',
  } as const
  if (base.skip !== null) return { note: base, dropped }

  const see = raw.see.trim()
  const label = raw.label.trim()
  const bad = forbidden(`${see} · ${label}`, context.names)
  if (bad !== null) return { note: base, dropped: [...dropped, bad] }
  const usable = (text: string, max: number): boolean => {
    const why = text === '' || Array.from(text).length > max ? '길이'
      : classifyEnding(text) !== 'noun' && !NOUNS_LIKE_VERBS.test(text) ? '끝맺음'
        : hasNumber(text) || COUNTED.test(text) ? '세는 말'
          : againstClock(text, context.takenAt) ? '낮과 밤' : null
    if (why !== null) dropped.push(why)
    return why === null
  }
  return { note: { ...base, ...(usable(see, PHOTO_SEE_MAX) ? { see } : {}), ...(usable(label, PHOTO_LABEL_MAX) ? { label } : {}) }, dropped }
}
/** 문장의 끝처럼 보이는 명사. */
const NOUNS_LIKE_VERBS = /(?:바다|판다|도로|지도|파도|포도|온도|고요|담요|수요)$/

// ---------------------------------------------------------------------------
// 문장이 사진 속 모습을 말하는가(③)
// ---------------------------------------------------------------------------

/** 어느 사진에나 쓰는 말 - 겹쳐도 그 사진을 말한 것이 아니다. */
const PLAIN = /^(?:위|아래|앞|뒤|옆|안|밖|사이|가운데|왼쪽|오른쪽|너머|건너|곳|쪽|것|수|때|모습|풍경|사진|장면|놓인|놓여|있는|있던|보이는|보인|나란히|가득|가득한|함께|작은|큰|긴|여러|그|이|저|한|두|둘)$/
const TAILS = ['에서는', '에서', '에게', '으로', '까지', '부터', '이나', '처럼', '과', '와', '을', '를', '이', '가', '은', '는', '의', '에', '로', '도', '만', '나']
const stemOf = (token: string): string => {
  const tail = TAILS.find((t) => token.length > t.length && token.endsWith(t) && isParticleTail(token.slice(0, -t.length), t))
  return tail === undefined ? token : token.slice(0, -tail.length)
}
const tokensOf = (text: string): string[] => text.match(/\p{L}+/gu) ?? []
const withoutNames = (text: string, names: readonly string[]): string => [...names].filter((n) => n !== '').sort((a, b) => b.length - a.length).reduce((t, n) => t.split(n).join(' '), text)

/** `text`가 이 설명의 낱말을 썼는가. `names`(장소와 두 사람의 이름)는 두 글에서 빼고, `said`(함께 든 두 사람의 글)에 있는 말은 보지 않는다. 넉넉하게 잡는다 - 잘못 잡으면 한 번 더 확인할 뿐이다. */
export function usesSeen(text: string, see: string, names: readonly string[], said: readonly string[] = []): boolean {
  // 장소 이름의 한 낱말만 쓴 것("놀이공원 광장"의 "놀이공원")도 장소를 말한 것이다. 두 글자 낱말("계단")은 모습일 수 있어 남긴다
  const places = [...names, ...names.flatMap((n) => tokensOf(n).filter((t) => t.length >= 3))]
  const mine = withoutNames(text, places)
  return tokensOf(withoutNames(see, places)).some((token) => {
    const stem = stemOf(token)
    if (PLAIN.test(token) || PLAIN.test(stem)) return false
    const inText = (t: string): boolean => (stem.length === 1 ? findMentions(t, stem).length > 0 : t.includes(stem.slice(0, 2)))
    return inText(mine) && !said.some(inText)
  })
}

/** 장소 · 시각 · 장수를 말할 때 쓰는 말의 첫머리. */
const RECORD_WORDS = /^(?:사진|찍|남|이곳|그곳|이날|그날|날|장|시각|마지막|첫|처음|가장|늦|이른|도착|들른|들렀|들러|갔|간|가|옮|나온|나와|나선|있|두|사람|곳|때|뒤|전|앞|중|그중|그|이|에서|에는|에도|에|에게|부터|까지|아침|낮|저녁|밤|새벽|오전|오후|씨|은|는|의|을|를|시작|끝|순서|다음|이어)/
/** 사진만 근거로 든 문장이 장소 · 시각 · 장수 말고 다른 것을 말하는가. */
export function saysMoreThanRecord(text: string, names: readonly string[]): boolean {
  const plain = withoutNames(text, names).replace(/\p{N}+(?:월|일|시|분|장|번|곳|날)?/gu, ' ')
  return tokensOf(plain).some((t) => !RECORD_WORDS.test(t) && !/^(?:월|일|시|분|[월화수목금토일]요일|합|했|됩|입니다|습니다)/.test(t))
}
