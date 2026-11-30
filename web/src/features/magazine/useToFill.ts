/**
 * K01 "두 사람이 채울 것 N"(위임 `m20-b` 0-1) - 지금 내 차례인 코너 수. 각자의 하루는 늘 열려 있고, 우리 사이는 이번 주에 내가 아직 보내지 않았으면 센다.
 * 회차를 만들지 않는다(읽기만 - `weekInterviewState`). 못 읽으면 null(수를 그리지 않는다). 상대 진행 여부는 쓰지 않는다.
 */
import { useEffect, useState } from 'react'
import { productionRows, toFillCount } from './productionStatus'
import { weekInterviewState } from './ProductionScreen'

export function useToFill(coupleId: string | null, me: string | null): number | null {
  const [n, setN] = useState<number | null>(null)
  useEffect(() => {
    if (!coupleId || !me) return
    let off = false
    weekInterviewState(coupleId, me, new Date())
      .then((interview) => {
        if (off) return
        const rows = productionRows({ interview, setlogMonthCount: 0, counts: null, personality: { me: false, partner: false }, chatWeeks: null })
        setN(toFillCount(rows))
      })
      .catch(() => { if (!off) setN(null) })
    return () => { off = true }
  }, [coupleId, me])
  return n
}
