-- 2.0-B 참여형 (위임 `phase-7/m20-b-dispatch-participation.md` · ROADMAP R162-7 허가 범위 M1 · M2) - enum 값만.
--
-- 파일을 둘로 나눈 까닭: `alter type ... add value`로 더한 값은 **같은 트랜잭션 안에서 쓸 수 없다**(PostgreSQL "unsafe use of new value").
-- 새 값을 쓰는 제약 · 함수는 다음 파일(`20261130120100_m20b_participation.sql`)에 있다.
--
-- M1 `entry_type`  + 'setlog'           - 각자의 하루(MASTER 17-7 · 기획서 1절 #7 "data_entries.entry_type = 'setlog'(새 표 0)")
-- M2 `corner_type` + 부속 4값            - A1이 `appendix` 행에 함께 넣던 것(R158-6). A1 코드 근거:
--      `scripts/ops/generateIssue.ts` 부록 payload(photoBreaks · nextMonth · colophon · noteMaterials) ·
--      `src/types/corners/storedContent.ts` `AppendixPayloadSchema`(photoBreaks · nextMonth · colophon · noteMaterials) ·
--      `src/types/corners/cornerTitles.ts` `NEW_PAGE_TITLES`(photo_break · next_month · colophon)
--    'photo_break'      사진 한 장       ← appendix.payload.photoBreaks
--    'next_month'       다음 달          ← appendix.payload.nextMonth
--    'colophon'         판권과 정오      ← appendix.payload.colophon
--    'publication_note' 발행 노트 재료 줄 ← appendix.payload.noteMaterials
--    새 코너 값(셋로그 'offline_setlog' · 인터뷰 'couple_interview')은 이미 있다(`002_enums.sql:26-27`) - 더하지 않는다.
--
-- 이미 저장된 호의 행은 옮기지 않는다(데이터 이전 0). 읽는 쪽(렌더러 `render/compose20.py`)이 옛 모양(부록 행 안) · 새 모양(제 행) 둘 다 읽는다.
--
-- 되돌리기(주석 - 실행하지 않음): PostgreSQL은 enum 값을 지우는 문장이 없다. 되돌리려면 값을 쓰는 행이 0인지 확인한 뒤
--   타입을 새로 만들어 바꿔 끼워야 한다(rename → create → alter column using → drop). 값이 남아 있어도 옛 코드는 읽지 않으므로 해가 없다.

alter type public.entry_type  add value if not exists 'setlog';

alter type public.corner_type add value if not exists 'photo_break';
alter type public.corner_type add value if not exists 'next_month';
alter type public.corner_type add value if not exists 'colophon';
alter type public.corner_type add value if not exists 'publication_note';
