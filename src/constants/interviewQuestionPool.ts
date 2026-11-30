/**
 * 우리 사이(인터뷰) 고정 질문 풀 60 - 승인본 `docs/magazine-2-0/interview-question-pool-r157.md`(ROADMAP R157-9) 원문 그대로.
 * DB 씨앗(`supabase/migrations/20261130120100_m20b_participation.sql` interview_questions)과 같은 값이다 - 시험
 * `__tests__/db/interviewRls20b.test.ts`가 문서 · 이 표 · DB 셋을 대조한다. 문장을 고치려면 셋을 함께(승인 문장만).
 *
 * `season`: 풀 표의 ※ 태그 - 그 계절에만 나간다(봄 3~5 · 여름 6~8 · 가을 9~11 · 겨울 12~2, 회차 시작일 KST 달).
 * 이 파일은 다른 파일을 import하지 않는 leaf다.
 */

export type InterviewCategory = 'taste' | 'observation' | 'relation'
export type InterviewSeason = 'spring' | 'summer' | 'autumn' | 'winter'

export interface PoolQuestion {
  readonly code: string
  readonly category: InterviewCategory
  readonly text: string
  readonly season: InterviewSeason | null
}

export const INTERVIEW_QUESTION_POOL: readonly PoolQuestion[] = [
  { code: 'T01', category: 'taste', text: '요즘 가장 자주 먹고 싶은 음식은 뭐예요?', season: null },
  { code: 'T02', category: 'taste', text: '하루 중 가장 좋아하는 시간대는 언제예요?', season: null },
  { code: 'T03', category: 'taste', text: '가장 좋아하는 계절은 언제예요?', season: null },
  { code: 'T04', category: 'taste', text: '요즘 자주 듣는 노래 한 곡을 고르면요?', season: null },
  { code: 'T05', category: 'taste', text: '쉬는 날 아침에 제일 먼저 하고 싶은 건 뭐예요?', season: null },
  { code: 'T06', category: 'taste', text: '비 오는 날 하고 싶은 일은 뭐예요?', season: null },
  { code: 'T07', category: 'taste', text: '카페에서 거의 늘 시키는 메뉴는 뭐예요?', season: null },
  { code: 'T08', category: 'taste', text: '지금 당장 떠난다면 가고 싶은 곳은 어디예요?', season: null },
  { code: 'T09', category: 'taste', text: '요즘 가장 갖고 싶은 물건은 뭐예요?', season: null },
  { code: 'T10', category: 'taste', text: '기분이 처질 때 먼저 찾는 건 뭐예요?', season: null },
  { code: 'T11', category: 'taste', text: '다시 보고 싶은 영화나 드라마 하나를 고르면요?', season: null },
  { code: 'T12', category: 'taste', text: '좋아하는 간식 하나만 고르면요?', season: null },
  { code: 'T13', category: 'taste', text: '하루가 통째로 비면 무엇을 하고 싶어요?', season: null },
  { code: 'T14', category: 'taste', text: '요즘 가장 마음에 드는 옷은 어떤 거예요?', season: null },
  { code: 'T15', category: 'taste', text: '산과 바다 중에 지금 더 끌리는 곳은 어디예요?', season: null },
  { code: 'T16', category: 'taste', text: '받고 기분 좋았던 작은 선물은 뭐예요?', season: null },
  { code: 'T17', category: 'taste', text: '요즘 빠져 있는 것 하나를 꼽으면요?', season: null },
  { code: 'T18', category: 'taste', text: '가장 좋아하는 우리 동네 가게는 어디예요?', season: null },
  { code: 'T19', category: 'taste', text: '겨울에 꼭 먹고 싶은 음식은 뭐예요?', season: 'winter' },
  { code: 'T20', category: 'taste', text: '여름밤에 하고 싶은 일은 뭐예요?', season: 'summer' },
  { code: 'O01', category: 'observation', text: '요즘 가장 신경 쓰고 있는 일은 뭐예요?', season: null },
  { code: 'O02', category: 'observation', text: '이번 주에 가장 웃겼던 순간은 언제예요?', season: null },
  { code: 'O03', category: 'observation', text: '요즘 새로 생긴 습관이 있어요?', season: null },
  { code: 'O04', category: 'observation', text: '이번 달에 가장 뿌듯했던 일은 뭐예요?', season: null },
  { code: 'O05', category: 'observation', text: '요즘 자기 전에 주로 하는 건 뭐예요?', season: null },
  { code: 'O06', category: 'observation', text: '이번 주에 가장 맛있게 먹은 건 뭐예요?', season: null },
  { code: 'O07', category: 'observation', text: '요즘 가장 기다려지는 일은 뭐예요?', season: null },
  { code: 'O08', category: 'observation', text: '최근에 새로 배운 것이 있어요?', season: null },
  { code: 'O09', category: 'observation', text: '요즘 가장 자주 하는 말버릇은 뭐예요?', season: null },
  { code: 'O10', category: 'observation', text: '이번 주의 나를 날씨로 말하면 어떤 날씨예요?', season: null },
  { code: 'O11', category: 'observation', text: '요즘 휴대폰에서 가장 많이 여는 앱은 뭐예요?', season: null },
  { code: 'O12', category: 'observation', text: '이번 달에 꼭 해 보고 싶은 일 하나는 뭐예요?', season: null },
  { code: 'O13', category: 'observation', text: '요즘 나를 가장 편하게 해 주는 건 뭐예요?', season: null },
  { code: 'O14', category: 'observation', text: '이번 주에 가장 오래 생각한 것은 뭐예요?', season: null },
  { code: 'O15', category: 'observation', text: '요즘 아침에 일어나면 제일 먼저 하는 건 뭐예요?', season: null },
  { code: 'O16', category: 'observation', text: '최근에 누군가에게 고마웠던 일이 있어요?', season: null },
  { code: 'O17', category: 'observation', text: '요즘 가장 자주 가는 장소는 어디예요?', season: null },
  { code: 'O18', category: 'observation', text: '이번 주에 들은 말 중 가장 기억에 남는 말은 뭐예요?', season: null },
  { code: 'O19', category: 'observation', text: '요즘 미뤄 두고 있는 일 하나는 뭐예요?', season: null },
  { code: 'O20', category: 'observation', text: '오늘 하루를 한 단어로 말하면요?', season: null },
  { code: 'R01', category: 'relation', text: '우리가 처음 만난 날, 가장 먼저 눈에 들어온 건 뭐였어요?', season: null },
  { code: 'R02', category: 'relation', text: '우리 데이트 중 가장 다시 가고 싶은 곳은 어디예요?', season: null },
  { code: 'R03', category: 'relation', text: '우리가 같이 가장 많이 웃었던 날은 언제예요?', season: null },
  { code: 'R04', category: 'relation', text: '둘이 같이 해 보고 싶은 일 하나는 뭐예요?', season: null },
  { code: 'R05', category: 'relation', text: '상대에게 들었던 말 중 가장 기억에 남는 말은 뭐예요?', season: null },
  { code: 'R06', category: 'relation', text: '우리 둘만 아는 말이나 별명이 있다면요?', season: null },
  { code: 'R07', category: 'relation', text: '우리 사이를 노래 제목으로 고르면요?', season: null },
  { code: 'R08', category: 'relation', text: '함께 먹은 것 중 가장 맛있었던 건 뭐예요?', season: null },
  { code: 'R09', category: 'relation', text: '우리의 첫 데이트에서 가장 기억나는 장면은요?', season: null },
  { code: 'R10', category: 'relation', text: '상대가 나를 가장 잘 알아준다고 느낀 순간은 언제예요?', season: null },
  { code: 'R11', category: 'relation', text: '우리가 함께 찍은 사진 중 가장 좋아하는 사진은요?', season: null },
  { code: 'R12', category: 'relation', text: '다음 기념일에 하고 싶은 건 뭐예요?', season: null },
  { code: 'R13', category: 'relation', text: '상대와 있을 때 내가 가장 나다워지는 순간은 언제예요?', season: null },
  { code: 'R14', category: 'relation', text: '우리가 자주 하는 일 중 가장 좋아하는 건 뭐예요?', season: null },
  { code: 'R15', category: 'relation', text: '상대에게 배운 것이 있다면 뭐예요?', season: null },
  { code: 'R16', category: 'relation', text: '우리 둘이 닮았다고 느끼는 점은 뭐예요?', season: null },
  { code: 'R17', category: 'relation', text: '함께 걸었던 길 중 가장 좋았던 길은 어디예요?', season: null },
  { code: 'R18', category: 'relation', text: '상대가 해 준 일 중 아직 고맙게 기억나는 일은요?', season: null },
  { code: 'R19', category: 'relation', text: '1년 뒤 우리가 함께 하고 있을 것 같은 일은 뭐예요?', season: null },
  { code: 'R20', category: 'relation', text: '상대를 생각하면 떠오르는 색깔은 뭐예요?', season: null },
]
