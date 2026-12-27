/**
 * 사진 읽기 단계(I2 다 ②) - 고르기 → 동의 → 사본 → 읽기 → 배치 임시 파일. 데이트나 이달의 우리를 만들기 직전에 한 번만 돈다.
 *
 * - 동의가 거짓이면 원본을 내려받지도 않고 사진 없는 길로 간다. 까닭을 실패와 나누어 적는다(`no_consent`).
 * - 돌려주는 설명과 사본은 메모리에만 있다. 결과 파일에 남는 `PhotoStageReport`는 장수와 갈래뿐이다.
 */
import type { AssembledInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import type { LlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import { inkPhotos, type InkPhotos } from '../../supabase/functions/_shared/inkPhotos.ts'
import { readPhotos, type PhotoReadLog, type ReadablePhoto } from '../../supabase/functions/_shared/photoReadRun.ts'
import { pickPhotosToRead, type PhotoReadSource } from '../../src/engine/corners/photoReadPick.ts'
import type { PhotoNote } from '../../src/engine/corners/photoNote.ts'
import { makePhotoCopies, type PhotoCopies, type RunPhotoCopy } from './photoCopy.ts'
import { photoConsent } from './photoConsent.ts'
import { layoutText, noConsentText, type LayoutFolder, type RunPhotoMeasure } from './photoLayout.ts'
import { assertReplay, type PhotoReplay } from './photoReplay.ts'
import type { MediaStore, OpsStore } from './opsStore.ts'
import { OpsStopError } from './opsGuards.ts'

export interface PhotoDeps {
  readonly run: RunPhotoCopy
  readonly measure: RunPhotoMeasure
  readonly layout: LayoutFolder
  /** 재현용 길에서만 - 지어낸 재료와 "보내도 되는 사진 목록". */
  readonly replay?: PhotoReplay
  readonly consentTimeoutMs?: number
}

export interface PhotoStageReport {
  /** `no_consent` = 확인이 거짓(실패가 아니다) · `no_photos` = 고를 사진이 없음. */
  readonly outcome: 'read' | 'no_consent' | 'no_photos' | 'halted'
  readonly picked: number
  readonly skipped: PhotoCopies['skipped']
  readonly log: PhotoReadLog | null
  /** 두 사람이 직접 붙인 자리(정류장 · 각자의 하루)에 `skip`이 붙은 사진의 수 - 빼지 않고 세기만 한다. */
  readonly skipKept: { readonly stop: number; readonly setlog: number }
  readonly realApiCalls: number
}
export type PhotoStage =
  | {
    readonly outcome: 'ready'; readonly photos: InkPhotos | undefined; readonly report: PhotoStageReport
    /** 확인된 짧은 말을 배치 임시 파일에 더한다(파일을 통째로 다시 적는다). 읽은 사진이 없으면 칸째 없다. */
    readonly addLabels?: (confirmed: ReadonlyMap<string, string>) => Promise<void>
  }
  | { readonly outcome: 'halted'; readonly stage: string; readonly detail: string; readonly report: PhotoStageReport }

/** 온도록이 고르는 자리(표지 · 이달의 우리 · 게스트 · 달력 · 엽서 · 결 · 어림짐작)의 차례 - `skip`이 있으면 쓰지 않고, 여럿이 크게 보이거나 모르면 맨 뒤다. 쓰는 곳은 I2 라. */
export function orderForPicking<T>(photos: readonly T[], noteOf: (photo: T) => PhotoNote | undefined): T[] {
  const usable = photos.filter((p) => noteOf(p)?.skip == null)
  const crowded = (p: T): boolean => { const n = noteOf(p); return n !== undefined && (n.people === 3 || n.people === null) }
  return [...usable.filter((p) => !crowded(p)), ...usable.filter(crowded)]
}

export async function runPhotoStage(o: {
  readonly deps: PhotoDeps
  readonly store: OpsStore
  readonly media: MediaStore
  readonly coupleId: string
  readonly issueId: string
  readonly assembled: Pick<AssembledInput, 'dates' | 'photos' | 'photoTimeKnown'>
  readonly setlog: readonly (PhotoReadSource['setlog'][number] & { readonly path: string })[]
  readonly names: readonly string[]
  readonly openClient: () => { readonly client: LlmClient; readonly attempts: () => number }
}): Promise<PhotoStage> {
  const { deps, assembled } = o
  const none = { picked: 0, skipped: { missing: 0, unreadable: 0 }, log: null, skipKept: { stop: 0, setlog: 0 }, realApiCalls: 0 }
  if (deps.replay !== undefined) assertReplay(deps.replay, o.store, [...assembled.dates, ...assembled.photos].map((r) => r.id).concat(o.setlog.map((e) => e.entryId)))
  const consent = (): Promise<boolean> => photoConsent(o.store, o.coupleId, deps.consentTimeoutMs)
  const file = `${o.issueId}.json`
  // 동의가 없는 실행은 그 폴더의 권한이 없어도 된다 - 못 적으면 렌더가 "임시 파일 없음"으로 알린다
  const markNoConsent = (): Promise<void> => deps.layout.write(file, noConsentText(o.issueId)).catch(() => undefined)
  if (!(await consent())) {
    await markNoConsent()
    return { outcome: 'ready', photos: undefined, report: { ...none, outcome: 'no_consent' } }
  }
  if (!(await deps.layout.ready().then(() => true, () => false))) throw new OpsStopError('배치 임시 폴더를 쓸 수 없다 - --allow-env=USERPROFILE,HOME과 <홈>/.ondolog/layout의 --allow-read · --allow-write를 더한다')

  const allowed = deps.replay
  const may = (id: string): boolean => allowed === undefined || allowed.mayRead(id)
  const setlog = o.setlog.filter((e) => may(e.entryId))
  const ids = pickPhotosToRead({ dates: assembled.dates, photos: assembled.photos.filter((p) => may(p.id)), setlog })
  if (ids.length === 0) return { outcome: 'ready', photos: undefined, report: { ...none, outcome: 'no_photos' } }

  const { copies, skipped } = await makePhotoCopies({ store: o.store, media: o.media, run: deps.run }, o.coupleId, ids)
  const at = new Map([
    ...assembled.photos.filter((p) => assembled.photoTimeKnown[p.id] === true).map((p) => [p.id, p.source.at] as const),
    ...setlog.map((e) => [e.entryId, e.at] as const),
  ])
  const readable: ReadablePhoto[] = copies.map((c) => ({ ...c, takenAt: kstClock(at.get(c.id)) }))
  const opened = o.openClient()
  const result = await readPhotos(readable, o.names, consent, opened.client)
  const base = { picked: ids.length, skipped, log: result.log, skipKept: { stop: 0, setlog: 0 }, realApiCalls: opened.attempts() }
  if (result.outcome === 'halted') return { outcome: 'halted', stage: result.stage, detail: result.detail, report: { ...base, outcome: 'halted' } }
  if (result.outcome === 'no_consent') {
    await markNoConsent()
    return { outcome: 'ready', photos: undefined, report: { ...base, outcome: 'no_consent' } }
  }

  const stopPaths = new Set(assembled.dates.flatMap((d) => d.source.stops.flatMap((s) => s.photos.map((p) => p.path))))
  const setlogIds = new Set(setlog.map((e) => e.entryId))
  const skipIds = [...result.notes].filter(([, n]) => n.skip !== null).map(([id]) => id)
  const pathOf = new Map([...assembled.photos.map((p) => [p.id, p.source.path] as const), ...setlog.map((e) => [e.entryId, e.path] as const)])
  const text = await layoutText(o.issueId, copies, result.notes, pathOf, deps.measure)
  const save = (confirmed?: ReadonlyMap<string, string>): Promise<void> => deps.layout.write(file, text(confirmed))
  await save()
  return {
    outcome: 'ready',
    addLabels: save,
    photos: inkPhotos(result.notes, new Map(copies.map((c) => [c.id, c] as const)), consent),
    report: { ...base, outcome: 'read', skipKept: { stop: skipIds.filter((id) => stopPaths.has(pathOf.get(id) ?? '')).length, setlog: skipIds.filter((id) => setlogIds.has(id)).length } },
  }
}

/** 한국 시간의 날짜와 분. 날짜만 있거나 읽을 수 없으면 null. */
function kstClock(at: string | undefined): ReadablePhoto['takenAt'] {
  if (at === undefined || !/T\d{2}:\d{2}/.test(at)) return null
  const ms = Date.parse(at)
  if (Number.isNaN(ms)) return null
  const k = new Date(ms + 9 * 3_600_000).toISOString()
  return { date: k.slice(0, 10), minute: Number(k.slice(11, 13)) * 60 + Number(k.slice(14, 16)) }
}
