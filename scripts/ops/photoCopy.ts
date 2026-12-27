/**
 * 읽힐 사진의 사본 만들기(위임 m20-i2c ①) - 원본을 내려받아 파이썬 명령(`render/photo_copy.py`)에 넘기고 사본을 받는다.
 *
 * - 원본도 사본도 메모리에만 있다. 디스크 · 저장소 버킷 · 로그에 쓰지 않는다.
 * - 열지 못하는 사진(깨짐 · HEIC)과 사라진 원본은 그 사진만 뺀다. 명령이 돌지 못하면 멈춘다.
 * - 오류에는 종류만 적는다 - 사진의 id · 경로 · 명령이 낸 글은 싣지 않는다.
 * - 부르는 곳은 `photoStage.ts` 하나이고, 동의를 확인한 뒤에만 부른다.
 */
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import type { PromptImage } from '../../supabase/functions/_shared/llmRequest.ts'
import { OpsStopError } from './opsGuards.ts'
import type { MediaStore, OpsStore } from './opsStore.ts'

/** `render/photo_copy.py`의 값과 같다(시험이 견준다). */
export const PHOTO_LONG_EDGE = 1000
export const PHOTO_UNREADABLE = 3

/** 파이썬 명령 한 번 - 바이트를 받아 바이트를 낸다. 진짜는 `photoCopyDeno.ts`, 시험은 가짜. */
export type RunPhotoCopy = (photo: Uint8Array) => Promise<{ readonly code: number; readonly stdout: Uint8Array }>

export interface PhotoCopy extends PromptImage {
  readonly id: string
}
export interface PhotoCopies {
  readonly copies: readonly PhotoCopy[]
  /** 뺀 사진의 수. */
  readonly skipped: { readonly missing: number; readonly unreadable: number }
}

/** JPEG 머리(SOF)에 적힌 크기. JPEG가 아니면 null. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const u16 = (i: number): number => bytes[i] * 256 + bytes[i + 1]
  for (let i = 2; i + 9 <= bytes.length && bytes[i] === 0xff; i += 2 + u16(i + 2)) {
    const marker = bytes[i + 1]
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { height: u16(i + 5), width: u16(i + 7) }
  }
  return null
}

export async function makePhotoCopies(
  deps: { readonly store: Pick<OpsStore, 'entrySourcePaths'>; readonly media: Pick<MediaStore, 'download'>; readonly run: RunPhotoCopy },
  coupleId: string,
  /** `pickPhotosToRead`의 결과. */
  ids: readonly string[],
): Promise<PhotoCopies> {
  // 고른 뒤에 지운 사진은 여기서 빠진다(지워지지 않은 이 커플의 항목만 돌려준다)
  const paths = await deps.store.entrySourcePaths(coupleId, ids)
  const copies: PhotoCopy[] = []
  const skipped = { missing: 0, unreadable: 0 }
  for (const id of ids) {
    const path = paths.get(id)
    const original = path === undefined ? null : await deps.media.download(ENTRIES_BUCKET, path)
    if (original === null) {
      skipped.missing += 1
      continue
    }
    const { code, stdout } = await deps.run(original)
    if (code === PHOTO_UNREADABLE) {
      skipped.unreadable += 1
      continue
    }
    const size = code === 0 ? jpegSize(stdout) : null
    if (size === null || Math.max(size.width, size.height) > PHOTO_LONG_EDGE) throw new OpsStopError(`사진 사본 명령이 제대로 돌지 않았다 (끝 코드 ${code})`)
    copies.push({ id, jpeg: stdout, ...size })
  }
  return { copies, skipped }
}
