/**
 * 이달의 우리에서 AI가 여는 글이나 맺음을 쓰지 못했을 때 코드가 만드는 문장(R219-8). 말은 PM이 정한다 - 문장의 꼴은 모두 이 파일에 있다. 순수 함수.
 */
import { pickJosa } from '../../utils/josa'
import { countText } from './koreanCount'
import type { FactLedger } from './factLedger'

const monthNo = (ledger: FactLedger): number => Number(ledger.month.slice(5, 7))

/** 센 값 하나. 장부에 없으면(0이거나 셀 수 없음) null. */
function countOf(ledger: FactLedger, key: string): number | null {
  const v = ledger.facts.find((f) => f.key === key)?.value
  return v?.kind === 'count' ? v.n : null
}

/** 가장 자주 간 곳 → 없으면(1등이 둘이거나 두 번 간 곳이 없음) 데이트의 수 → 그것도 없으면 달. */
export function codeLead(ledger: FactLedger): string {
  const month = `${monthNo(ledger)}월`
  const top = ledger.facts.find((f) => f.key === 'topPlace')?.value
  const place = top?.kind === 'place' ? top.name : null
  const days = place === null ? null : countOf(ledger, `visitDays|${place}`)
  if (place !== null && days !== null) {
    const photos = countOf(ledger, `photos|${place}`)
    return `${month}, 두 사람이 가장 자주 간 곳은 ${place}${pickJosa(place, ['이었', '였'])}습니다. ${photos === null ? '' : `${place}에서 찍은 사진 ${photos}장, `}${place}에 간 날 ${days}일.`
  }
  const dates = countOf(ledger, 'dateCount')
  return dates === null ? `${month}의 기록입니다.` : `${month}, 두 사람의 데이트는 ${countText(dates, '번', 'body')}이었습니다.`
}

/** 묻는 문장이라 근거가 필요 없다(R207-7). */
export function codeClosing(ledger: FactLedger): string {
  return `${(monthNo(ledger) % 12) + 1}월의 두 사람은 어디에 가게 될까요.`
}
