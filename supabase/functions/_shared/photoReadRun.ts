/**
 * 사진 읽기(I2 다 ②) - 사본을 열 장씩 보내 설명을 받고, 코드 검사를 거친 것만 돌려준다. 코너 밖의 단계다.
 *
 * - 부르는 횟수: 묶음 넷 + 묶음마다 다시 한 번 + 거절을 나눠 부르기 여섯 = 많아야 열넷. 통신 오류로 다시 보내는 것은 클라이언트가 따로 센다.
 * - 보내기 직전마다 동의를 확인한다. 도중에 거짓이 되면 남은 사진을 보내지 않고 받은 설명도 버린다.
 * - 통신 실패 · 시간 · 비용 정지면 멈춘다(`halted`). 거절과 깨진 답은 그 사진만 "읽지 못함"이다.
 * - 아무것도 저장하지 않는다. 운영 기록(`PhotoReadLog`)에는 장수와 까닭의 갈래만 있다.
 */
import { checkPhotoNote, type PhotoNote, type PhotoNoteContext, type PhotoSkip } from '../../../src/engine/corners/photoNote.ts'
import type { LlmClient } from './llmClient.ts'
import type { PromptImage } from './llmRequest.ts'
import { PHOTOS_PER_REQUEST, photoReadRequest, readPhotoRows, type PhotoRow } from './corners/photoPrompts.ts'

export const PHOTO_SPLIT_CALLS_MAX = 6
/** 묶음 넷 + 다시 한 번씩 넷 + 나눠 부르기 여섯. */
export const PHOTO_READ_CALLS_MAX = 4 + 4 + PHOTO_SPLIT_CALLS_MAX

export interface ReadablePhoto extends PromptImage {
  readonly id: string
  readonly takenAt: PhotoNoteContext['takenAt']
}
export interface PhotoReadLog {
  calls: number
  retries: number
  splits: number
  /** 보낸 사진(겹치지 않게 센 장수). */
  sent: number
  read: number
  unread: number
  /** 그 가운데 거절된 것. */
  refused: number
  withSee: number
  withLabel: number
  readonly skips: Partial<Record<PhotoSkip, number>>
  /** 버린 칸의 까닭 갈래 → 수. */
  readonly dropped: Record<string, number>
}
export type PhotoReadResult =
  | { readonly outcome: 'read'; readonly notes: ReadonlyMap<string, PhotoNote>; readonly log: PhotoReadLog }
  /** 보내기 직전 확인이 거짓 - 설명 0. 실패가 아니다. */
  | { readonly outcome: 'no_consent'; readonly log: PhotoReadLog }
  | { readonly outcome: 'halted'; readonly stage: string; readonly detail: string; readonly log: PhotoReadLog }

export const emptyPhotoLog = (): PhotoReadLog => ({ calls: 0, retries: 0, splits: 0, sent: 0, read: 0, unread: 0, refused: 0, withSee: 0, withLabel: 0, skips: {}, dropped: {} })

type Answer = { readonly rows: ReadonlyMap<string, PhotoRow>; readonly complete: boolean } | 'refused'
class Stop extends Error {
  constructor(readonly result: { readonly outcome: 'no_consent' } | { readonly outcome: 'halted'; readonly stage: string; readonly detail: string }) {
    super(result.outcome)
  }
}

export async function readPhotos(photos: readonly ReadablePhoto[], names: readonly string[], consent: () => Promise<boolean>, client: LlmClient): Promise<PhotoReadResult> {
  const log = emptyPhotoLog()
  const sent = new Set<string>()
  const rows = new Map<string, PhotoRow>()

  const call = async (batch: readonly ReadablePhoto[]): Promise<Answer> => {
    if (!(await consent())) throw new Stop({ outcome: 'no_consent' })
    log.calls += 1
    batch.forEach((p) => sent.add(p.id))
    log.sent = sent.size
    const result = await client.call(photoReadRequest(batch))
    if (!result.ok) {
      if (result.stopReason === 'refusal') return 'refused'
      // 답이 잘렸으면 꼴이 깨진 답과 같다
      if (result.stopReason !== undefined) return { rows: new Map(), complete: false }
      throw new Stop({ outcome: 'halted', stage: result.stop ?? 'photo_read_failed', detail: result.detail })
    }
    const read = readPhotoRows(result.text, batch.length)
    return { rows: new Map([...read.rows].map(([n, row]) => [batch[n - 1].id, row] as const)), complete: read.complete }
  }

  /** 거절된 묶음을 반으로 나눈다. 앞 반이 괜찮으면 거절된 것은 뒤 반에 있다 - 통째로 다시 묻지 않고 바로 나눈다. */
  const split = async (batch: readonly ReadablePhoto[]): Promise<void> => {
    if (batch.length === 1) {
      log.refused += 1
      return
    }
    const half = Math.floor(batch.length / 2)
    let earlierRefused = false
    for (const [i, part] of [batch.slice(0, half), batch.slice(half)].entries()) {
      if (i === 1 && !earlierRefused && part.length > 1) {
        await split(part)
        continue
      }
      if (log.splits >= PHOTO_SPLIT_CALLS_MAX) return
      log.splits += 1
      const answer = await call(part)
      if (answer === 'refused') {
        earlierRefused = true
        await split(part)
      } else for (const [id, row] of answer.rows) rows.set(id, row)
    }
  }

  try {
    for (let at = 0; at < photos.length; at += PHOTOS_PER_REQUEST) {
      const batch = photos.slice(at, at + PHOTOS_PER_REQUEST)
      const first = await call(batch)
      if (first === 'refused') {
        await split(batch)
        continue
      }
      for (const [id, row] of first.rows) rows.set(id, row)
      if (first.complete) continue
      log.retries += 1
      const second = await call(batch)
      if (second !== 'refused') for (const [id, row] of second.rows) if (!rows.has(id)) rows.set(id, row)
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error
    return { ...error.result, log }
  }

  const notes = new Map<string, PhotoNote>()
  for (const p of photos) {
    const row = rows.get(p.id)
    if (row === undefined) continue
    const { note, dropped } = checkPhotoNote({ ...row, see: row.see ?? '', label: row.label ?? '' }, { width: p.width, height: p.height, takenAt: p.takenAt, names })
    notes.set(p.id, note)
    if (note.skip !== null) log.skips[note.skip] = (log.skips[note.skip] ?? 0) + 1
    if (note.see !== undefined) log.withSee += 1
    if (note.label !== undefined) log.withLabel += 1
    for (const why of dropped) log.dropped[why] = (log.dropped[why] ?? 0) + 1
  }
  log.read = notes.size
  log.unread = photos.length - notes.size
  return { outcome: 'read', notes, log }
}
