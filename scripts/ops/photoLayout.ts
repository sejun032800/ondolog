/**
 * 배치에 넘기는 임시 파일(I2 다 ②) - 상자 · 종류 · 사람 수 · `skip` · 잰 값, 그리고 사진에서 확인된 짧은 말(`label`)만.
 * 사진 설명(`see`)과 사진, 확인받지 못한 짧은 말은 넣지 않는다.
 *
 * 운영자 PC의 저장소 밖 폴더에 둔다: `<사용자 홈>/.ondolog/layout/<호 id>.json`. DB와 저장소 버킷에는 쓰지 않는다.
 * 렌더(I2 라)가 배치를 마치면 지운다. 생성은 지우지 않고, 새로 읽은 값을 다 쓴 뒤에 바꿔 넣기만 한다 - 끝난 호를 다시 돌려도 남아 있다.
 * 사진 동의가 없으면 읽은 값 대신 그 사실만 적는다(`noConsentText`) - 렌더가 "동의 없음"과 "파일 없음"을 가른다.
 */
import type { PhotoNote } from '../../src/engine/corners/photoNote.ts'
import type { PhotoCopy } from './photoCopy.ts'
import { OpsStopError } from './opsGuards.ts'

export const LAYOUT_FOLDER = ['.ondolog', 'layout'] as const

/** 폴더 하나. 진짜는 `photoLayoutDeno.ts`, 시험은 가짜. */
export interface LayoutFolder {
  /** 쓸 수 있는 폴더인지 - 사진을 보내기 전에 본다. 아니면 던진다. */
  ready(): Promise<void>
  /** 다 쓴 뒤에 한 번에 바꿔 넣는다 - 쓰다 멈추면 앞의 파일이 그대로 남는다. */
  write(name: string, text: string): Promise<void>
}

export interface PixelValues {
  readonly brightness: number
  readonly unevenness: number
  readonly sharpness: number
}
/** 사본의 바이트 + 상자 → 잰 값(`render/photo_values.py`). */
export type RunPhotoMeasure = (input: Uint8Array) => Promise<{ readonly code: number; readonly stdout: Uint8Array }>

export function measureInput(rows: readonly { readonly jpeg: Uint8Array; readonly box: PhotoNote['subject'] }[]): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify(rows.map((r) => ({ bytes: r.jpeg.length, box: r.box }))))
  const out = new Uint8Array(4 + head.length + rows.reduce((n, r) => n + r.jpeg.length, 0))
  new DataView(out.buffer).setUint32(0, head.length)
  out.set(head, 4)
  let at = 4 + head.length
  for (const r of rows) {
    out.set(r.jpeg, at)
    at += r.jpeg.length
  }
  return out
}

/** 사진 동의가 없는 호 - 앞서 읽은 값이 있었으면 이 글이 덮는다. */
export const noConsentText = (issueId: string): string => JSON.stringify({ version: 1, issueId, consent: false })

/** 저장할 글을 만드는 함수 - 칸을 하나씩 골라 적는다. 설명이 섞여 들어갈 자리가 없다. 짧은 말은 확인을 마친 뒤 다시 적을 때 넘긴다. */
export type LayoutText = (confirmed?: ReadonlyMap<string, string>) => string
export async function layoutText(issueId: string, copies: readonly PhotoCopy[], notes: ReadonlyMap<string, PhotoNote>, pathOf: ReadonlyMap<string, string>, measure: RunPhotoMeasure): Promise<LayoutText> {
  const rows = copies.flatMap((c) => {
    const n = notes.get(c.id)
    return n === undefined ? [] : [{ c, n }]
  })
  const { code, stdout } = rows.length === 0 ? { code: 0, stdout: new TextEncoder().encode('[]') } : await measure(measureInput(rows.map(({ c, n }) => ({ jpeg: c.jpeg, box: n.subject }))))
  if (code !== 0) throw new OpsStopError(`사진을 재는 명령이 제대로 돌지 않았다 (끝 코드 ${code})`)
  const values = JSON.parse(new TextDecoder().decode(stdout)) as { all: PixelValues; subject: PixelValues | null }[]
  if (values.length !== rows.length) throw new OpsStopError('잰 값의 수가 사진의 수와 다르다')
  return (confirmed) => JSON.stringify({
    version: 1, issueId,
    photos: rows.map(({ c, n }, i) => ({
      id: c.id, path: pathOf.get(c.id) ?? null, width: c.width, height: c.height,
      kind: n.kind, people: n.people, skip: n.skip, subject: n.subject, faces: n.faces, writing: n.writing, values: values[i],
      ...(confirmed?.has(c.id) ? { label: confirmed.get(c.id) } : {}),
    })),
  })
}
