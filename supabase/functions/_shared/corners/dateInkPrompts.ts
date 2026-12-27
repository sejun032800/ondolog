/** ink 데이트 아카이브의 지시문(I2 나 11절). 글은 위임서 그대로이고, 길이 값만 `src/engine/corners/dateInk.ts`의 상수를 읽는다. 앞에는 ink 공통(8-1)이 붙는다. */
import type { PromptBlock } from '../llmRequest.ts'
import { CAPTION_LIMIT, CAPTION_SEEN_LIMIT, OPENING_LIMIT, QUESTION_LIMIT } from '../../../../src/engine/corners/dateInk.ts'
import { DATE_TITLE_LINE } from '../../../../src/engine/corners/monthInk.ts'

export const DATE_BLOCK: PromptBlock = {
  text: `코너: 데이트 아카이브

하루의 데이트를 한 편의 기사로 연다. 두 사람이 남긴 글이 있는 곳의 주인공은 그 글이다. 그곳에는 캡션을 쓰지 않고, 그 글을 옮겨 적거나 풀어 쓰거나 평하지 않는다.
아는 것은 날짜, 지역, 들른 곳의 순서와 이름, 시각, 사진 장수, 두 사람이 남긴 글뿐이다. 사진 속 모습, 음식, 날씨, 기분, 걸은 시간, 머문 시간은 모른다. 두 사람의 글에 적혀 있을 때만 말할 수 있다.

- title: 시작 장면에서 끝 장면으로 이어지는 제목. 두 줄로 나눠 배열로 낸다. 한 줄 ${DATE_TITLE_LINE.max}자 이내. 명사로 끝낸다. 조사만 다음 줄로 보내지 않는다. 평가하는 말과 한 사람을 주어로 한 말은 쓰지 않는다.
- opening(${OPENING_LIMIT.goal}자 안팎, 합니다체 한두 문장): 어디서 시작해 어디까지 갔는지, 몇 곳인지. 제목을 되풀이하지 않는다.
- captions: 두 사람의 글이 없는 곳에만. ${CAPTION_LIMIT.goal}자 안팎, 합니다체. 앞의 곳에서 이리로 온 순서 -> 그곳의 시각이나 사진 장수. 장소 이름이 없거나 쓸 사실이 없으면 그곳은 뺀다.
- question(${QUESTION_LIMIT.goal}자 안팎): 그날 있었던 일에서 이어지는, 다음에 함께할 일을 해요체로 묻는다. basis에는 어떤 기록에서 나왔는지 짧게 적는다. 점수, 가장 좋았던 것, 까닭, 한 사람의 행동은 묻지 않는다.

recalled가 true인 날은 지난 데이트다. 같은 방식으로 쓰고 "추억", "그때" 같은 말을 더하지 않는다.
문장마다 e(근거 기록 id와 사실 번호)를 적는다. title에도 적는다. question의 e는 비워도 된다.

예 (다른 커플. 말투만 본다. 낱말을 가져오지 않는다)
title: ["수목원 온실에서", "막차 버스까지"]
opening: {"x":"온실 문 앞에서 시작해 버스 정류장까지, {f1}을 들렀습니다.","e":["f1"]}
caption: {"x":"온실을 나와 {t3}에 호숫가로 옮겼습니다. 이곳에서 사진 {f4}을 남겼습니다.","e":["t3","f4"]}

출력(JSON 하나)
{"title":{"lines":["...","..."],"e":["..."]},"opening":[{"x":"...","e":["..."]}],"captions":[{"stopId":"...","s":[{"x":"...","e":["..."]}]}],"question":{"x":"...","basis":"...","e":["..."]}}`,
}

/** 첫 글자로 찾은 줄 하나를 바꾼다. 그 줄이 하나가 아니면 요청을 만들기 전에 멈춘다. */
function swapLine(text: string, start: string, next: string): string {
  const lines = text.split('\n')
  if (lines.filter((l) => l.startsWith(start)).length !== 1) throw new Error(`데이트 지시문: 「${start}」 줄을 하나로 찾지 못함`)
  return lines.map((l) => (l.startsWith(start) ? next : l)).join('\n')
}

/** 이 데이트에 사진 설명이 하나라도 있을 때(I2 다 ③) - 아는 것의 줄은 위임서 그대로, 캡션 줄은 길이와 짜임을 바꾼다. */
export const DATE_BLOCK_WITH_PHOTOS: PromptBlock = {
  text: swapLine(
    swapLine(DATE_BLOCK.text, '아는 것은 날짜, 지역,', '- 사진 속 모습은 그 사진의 see에 적힌 것만 말한다. 음식, 날씨, 기분, 걸은 시간, 머문 시간은 see나 두 사람의 글에 있을 때만 말한다.'),
    '- captions: ',
    `- captions: 두 사람의 글이 없는 곳에만. 합니다체. see가 있는 사진을 찍은 곳은 ${CAPTION_SEEN_LIMIT.goal}자 안팎(적어도 ${CAPTION_SEEN_LIMIT.min}자), 앞의 곳에서 이리로 온 순서 -> 사진에서 보이는 것 -> 그곳의 시각이나 사진 장수. 그곳에서 찍은 사진의 see만 쓴다. see가 없는 곳은 ${CAPTION_LIMIT.goal}자 안팎, 앞의 곳에서 이리로 온 순서 -> 그곳의 시각이나 사진 장수. 장소 이름이 없거나 쓸 사실이 없으면 그곳은 뺀다.`,
  ),
}

/** 그대로 베끼면 안 되는 예문. */
export const DATE_EXAMPLE_TEXTS: readonly string[] = [
  '수목원 온실에서 막차 버스까지',
  '온실 문 앞에서 시작해 버스 정류장까지, {f1}을 들렀습니다.',
  '온실을 나와 {t3}에 호숫가로 옮겼습니다. 이곳에서 사진 {f4}을 남겼습니다.',
]
