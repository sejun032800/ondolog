/**
 * 사진 설명을 글쓰기에 넘기는 자리(I2 다 ② ③). 설명은 한 번 도는 동안만 여기 있고 어디에도 저장하지 않는다(R192-7).
 *
 * - `see`와 `label`만 내준다. 상자 · 사람 수 · `skip`은 글쓰기에 넘기지 않는다.
 * - 보내기 직전마다 `allow()`를 부른다. 한 번이라도 거짓이면 받은 설명과 사본을 모두 버리고 다시 참이 되지 않는다.
 */
import type { PhotoNote } from '../../../src/engine/corners/photoNote.ts'
import type { PromptImage } from './llmRequest.ts'

export interface InkPhotos {
  /** 이 사진의 설명. 없거나 버렸으면 null. */
  readonly of: (id: string) => { readonly see?: string; readonly label?: string } | null
  /** `see`가 하나라도 있는가 - 지시문을 고른다. */
  readonly any: () => boolean
  /** 이미 보낸 사본. */
  readonly image: (id: string) => PromptImage | null
  readonly allow: () => Promise<boolean>
}

export function inkPhotos(notes: ReadonlyMap<string, PhotoNote>, images: ReadonlyMap<string, PromptImage>, consent: () => Promise<boolean>): InkPhotos {
  const kept = new Map([...notes].filter(([, n]) => n.see !== undefined || n.label !== undefined))
  const copies = new Map([...images].filter(([id]) => kept.has(id)))
  let allowed = true
  return {
    of: (id) => {
      const n = kept.get(id)
      return n === undefined ? null : { ...(n.see === undefined ? {} : { see: n.see }), ...(n.label === undefined ? {} : { label: n.label }) }
    },
    any: () => [...kept.values()].some((n) => n.see !== undefined),
    image: (id) => copies.get(id) ?? null,
    allow: async () => {
      if (allowed && !(await consent())) {
        allowed = false
        kept.clear()
        copies.clear()
      }
      return allowed
    },
  }
}

/** 쓰는 도중에 동의가 거짓이 됐다 - 부른 쪽이 그 코너를 사진 없이 처음부터 다시 쓴다. 설명에서 나온 글을 하나도 남기지 않는다. */
export class ConsentLost extends Error {
  constructor() {
    super('photo_consent_lost')
  }
}
