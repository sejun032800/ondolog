/**
 * 재현용 길(I2 다 ②) - 지어낸 재료 + 운영자 PC의 사진 폴더로만 돈다. DB를 읽는 저장소는 이 길을 쓸 수 없다.
 *
 * - 저장소는 여기서 만든 것만 받는다(`assertReplay`). 재료에 없는 기록이나 DB가 매긴 id(UUID)가 하나라도 섞이면 거절한다.
 * - 사진은 "보내도 되는 사진 목록"(파일 이름만 적은 글 · 저장소 밖)에 있는 것만 읽는다. 목록이 없으면 0장이다.
 * - 재료에 파일 이름이 비어 있는 사진은 사진 id가 이름이다(`p02.jpg`).
 */
import type { AssemblyRow } from '../../supabase/functions/_shared/inputAssembly.ts'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { OpsStopError } from './opsGuards.ts'
import { memoryMedia, memoryStore, type MemoryStore } from './opsMemoryStore.ts'
import type { CoupleInfo, MediaStore, OpsStore } from './opsStore.ts'

/** 한 줄에 파일 이름 하나. `#` 줄과 빈 줄은 무시한다. 경로가 섞이면 멈춘다. */
export function parsePhotoList(text: string | null): ReadonlySet<string> {
  const names = new Set<string>()
  ;(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) return
    if (/[\\/:]|\.\./.test(line)) throw new OpsStopError(`보내도 되는 사진 목록에는 파일 이름만 적는다 (${i + 1}번째 줄)`)
    names.add(line)
  })
  return names
}

export interface ReplayMaterial {
  readonly tables: Readonly<Record<string, readonly AssemblyRow[]>>
  readonly couple: CoupleInfo
  /** `data_entries`의 id → 견본 파일 이름. null이면 id가 이름이다. */
  readonly fileOf: ReadonlyMap<string, string | null>
}
export interface PhotoReplay {
  readonly store: MemoryStore
  readonly media: MediaStore
  readonly recordIds: ReadonlySet<string>
  readonly mayRead: (entryId: string) => boolean
}

const made = new WeakSet<OpsStore>()
const EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp']
/** 기록이 든 표 - 이 표들의 id는 지어낸 것이어야 한다. */
const RECORD_TABLES = ['messages', 'dates', 'date_stops', 'data_entries']
const DB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function photoReplay(material: ReplayMaterial, listText: string | null, readPhoto: (name: string) => Promise<Uint8Array | null>): PhotoReplay {
  const listed = parsePhotoList(listText)
  const rows = RECORD_TABLES.flatMap((t) => material.tables[t] ?? [])
  if (rows.some((r) => DB_ID.test(String(r.id)))) throw new OpsStopError('재현용 재료에 DB에서 온 기록이 섞여 있다')
  const nameOf = (id: string): string | null => {
    const file = material.fileOf.get(id)
    if (file === undefined) return null
    const names = file === null ? EXTENSIONS.map((x) => `${id}.${x}`) : [file]
    return names.find((n) => listed.has(n)) ?? null
  }
  const nameAt = new Map<string, string>((material.tables.data_entries ?? []).flatMap((e) => {
    const name = typeof e.storage_path === 'string' ? nameOf(String(e.id)) : null
    return name === null ? [] : [[`${ENTRIES_BUCKET}/${String(e.storage_path)}`, name] as const]
  }))
  const store: MemoryStore = memoryStore({ tables: material.tables, couple: material.couple, llmProvider: { provider: 'anthropic', model: 'claude-sonnet-5-5' } })
  // 이 길의 동의는 목록이다 - 목록 밖의 사진은 `mayRead`가 막는다
  store.photoConsent = async () => listed.size > 0
  made.add(store)
  const memory = memoryMedia((material.tables.data_entries ?? []).flatMap((e) => (typeof e.storage_path === 'string' ? [`${ENTRIES_BUCKET}/${e.storage_path}`] : [])))
  return {
    store,
    media: {
      ...memory,
      download: async (bucket, path) => {
        const name = nameAt.get(`${bucket}/${path}`)
        return name === undefined ? null : readPhoto(name)
      },
    },
    recordIds: new Set(rows.map((r) => String(r.id))),
    mayRead: (id) => nameOf(id) !== null,
  }
}

/** 이 저장소와 기록이 모두 재현용 재료의 것인가. 아니면 사진을 읽기 전에 멈춘다. */
export function assertReplay(replay: PhotoReplay, store: OpsStore, ids: readonly string[]): void {
  if (store !== replay.store || !made.has(store)) throw new OpsStopError('재현용 길은 지어낸 재료의 저장소로만 돈다')
  if (ids.some((id) => !replay.recordIds.has(id))) throw new OpsStopError('재현용 재료에 없는 기록이 섞여 있다')
}
