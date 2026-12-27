/**
 * 사진과 문장을 다시 견주기(I2 다 ③) - 사진 속 모습을 말한 문장과 지면에 실릴 `label`을 그 사진과 직접 견준다.
 *
 * - 이미 읽을 때 보낸 사본만 다시 보낸다. `see`는 보내지 않는다.
 * - 한 번에 열 장, 많아야 이달의 우리 네 번 · 데이트 두 번. 자리가 없어 묻지 못한 것 · "yes"가 아닌 것 · 호출 실패는 모두 확인받지 못한 것이다.
 */
import type { ZodType } from 'zod'
import { saysMoreThanRecord, usesSeen } from '../../../src/engine/corners/photoNote.ts'
import { Halt } from './inkCalls.ts'
import type { InkPhotos } from './inkPhotos.ts'
import type { LlmRequest, PromptImage } from './llmRequest.ts'
import type { RecordBook } from './corners/thisMonthInk.ts'
import { PHOTOS_PER_REQUEST, photoCheckRequest, photoCheckSchema } from './corners/photoPrompts.ts'
import { verdictOf } from './inkSentence.ts'

/** 데이트 아카이브의 상한. */
export const PHOTO_CHECK_CALLS_MAX = 2
/** 이달의 우리의 상한 - 기사의 근거 사진 모두의 짧은 말까지 묻는다(I2 라 00-2). */
export const MONTH_PHOTO_CHECK_CALLS_MAX = 4
const TITLE_PHOTOS = 3
export const NOT_SEEN = '사진에서 확인하지 못함'

/** 견줄 글 하나와 그 근거 사진. */
export interface PhotoClaim {
  readonly text: string
  readonly photos: readonly string[]
}

/** 이 글이 사진 속 모습을 말하는가 - 말하면 견줄 사진, 아니면 null. 함께 든 메시지나 메모에 있는 말은 사진을 본 말이 아니다. */
export function claimOf(book: RecordBook, text: string, evidence: readonly string[], as: 'sentence' | 'title' = 'sentence'): PhotoClaim | null {
  const photos = book.input.photos
  const cited = evidence.filter((id) => book.kindOf(id) === 'photo' && photos?.of(id)?.see !== undefined)
  if (cited.length === 0) return null
  const names = [...book.ledger.placeNames, ...book.input.names]
  const said = evidence.flatMap((id) => book.ledger.texts.get(id)?.text ?? [])
  const used = cited.filter((id) => usesSeen(text, photos?.of(id)?.see as string, names, said))
  // 제목은 기사의 기록 전부가 근거라 그 말이 든 사진이 많을 수 있다
  if (as === 'title') return used.length === 0 ? null : { text, photos: used.slice(0, TITLE_PHOTOS) }
  if (used.length > 0) return { text, photos: used }
  const onlyPhotos = evidence.every((id) => !book.has(id) || book.kindOf(id) === 'photo') && !evidence.some((id) => /^f\d+$/.test(id))
  return onlyPhotos && saysMoreThanRecord(text, names) ? { text, photos: cited } : null
}

type AskChecks = (request: LlmRequest, schema: ZodType<{ checks: { n: number; v: string }[] }>) => Promise<{ checks: { n: number; v: string }[] } | null>

export class PhotoCheck {
  private left: number
  constructor(private readonly ask: AskChecks, private readonly photos: InkPhotos | undefined, callsMax = PHOTO_CHECK_CALLS_MAX) {
    this.left = callsMax
  }
  get callsLeft(): number {
    return this.left
  }

  /** 차례대로 담아 묻는다. 글마다 "yes"를 받았는가 - 묻지 못한 것은 null. */
  async confirm(claims: readonly PhotoClaim[], maxCalls = this.left): Promise<(boolean | null)[]> {
    const ok: (boolean | null)[] = claims.map(() => null)
    let waiting = claims.map((_c, i) => i)
    for (let round = 0; round < maxCalls && this.left > 0 && waiting.length > 0; round += 1) {
      const images = new Map<string, PromptImage>()
      const now: number[] = []
      const later: number[] = []
      for (const i of waiting) {
        const own = [...new Set(claims[i].photos)].map((id) => [id, this.photos?.image(id) ?? null] as const)
        // 보낸 적 없는 사진이 근거면 견줄 수 없다. 한 요청에 다 담을 수 없는 문장도 같다
        if (own.length === 0 || own.some(([, image]) => image === null) || own.length > PHOTOS_PER_REQUEST) continue
        const fresh = own.filter(([id]) => !images.has(id))
        if (images.size + fresh.length > PHOTOS_PER_REQUEST) {
          later.push(i)
          continue
        }
        for (const [id, image] of fresh) images.set(id, image as PromptImage)
        now.push(i)
      }
      if (now.length === 0) return ok
      this.left -= 1
      const ids = [...images.keys()]
      let checks: { n: number; v: string }[] = []
      try {
        checks = (await this.ask(photoCheckRequest([...images.values()], now.map((i) => ({ text: claims[i].text, photos: claims[i].photos.map((id) => ids.indexOf(id) + 1) }))), photoCheckSchema))?.checks ?? []
      } catch (error) {
        // 확인받지 못한 문장을 뺄 뿐이다 - 꼭 있어야 할 기사가 없어지면 부른 쪽이 멈춘다
        if (!(error instanceof Halt)) throw error
      }
      now.forEach((i, k) => { ok[i] = verdictOf(checks, k + 1).ok })
      waiting = later
    }
    return ok
  }
}
