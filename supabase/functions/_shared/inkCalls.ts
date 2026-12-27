/** ink의 여러 단계 부르기 - 한 번 부르고 JSON으로 읽는다. 이달의 우리와 데이트가 함께 쓴다. 호출은 받은 `LlmClient`로만 한다. */
import type { ZodType } from 'zod'
import type { LlmClient } from './llmClient.ts'
import type { LlmRequest } from './llmRequest.ts'
import { INPUT_TOKEN_STOP_BAND, INPUT_TOKEN_STOP_LIMIT, estimateRequestTokens } from './tokenEstimate.ts'
import { ConsentLost, type InkPhotos } from './inkPhotos.ts'
import { readJson } from './inkSentence.ts'

/** 호를 멈추는 까닭 - 호출부가 경보를 남긴다. */
export class Halt extends Error {
  constructor(readonly stage: string, readonly detail: string) {
    super(`${stage}: ${detail}`)
  }
}

export type Ask<Step extends string> = <T>(step: Step, request: LlmRequest, schema: ZodType<T>) => Promise<T | null>

/** 호출 실패는 `Halt`, 응답의 꼴이 틀리면 null. 부른 횟수를 `calls`에 센다. 사진이나 사진 설명이 든 요청은 보내기 직전에 동의를 다시 확인한다(`ConsentLost`). */
export function askWith<Step extends string>(client: LlmClient, calls: Partial<Record<Step, number>>, photos?: InkPhotos): Ask<Step> {
  return async (step, request, schema) => {
    const tokens = estimateRequestTokens(request, INPUT_TOKEN_STOP_BAND)
    if (tokens > INPUT_TOKEN_STOP_LIMIT) throw new Halt('input_token_limit', `${step}: 추정 입력 토큰 ${tokens}이(가) 상한 ${INPUT_TOKEN_STOP_LIMIT}을 넘음`)
    if ((request.aboutPhotos === true || request.user.some((b) => b.image !== undefined)) && (photos === undefined || !(await photos.allow()))) throw new ConsentLost()
    calls[step] = (calls[step] ?? 0) + 1
    const result = await client.call(request)
    if (!result.ok) throw new Halt(result.stop ?? `${step}_failed`, result.detail)
    return readJson(result.text, schema)
  }
}
