-- 2.0-S 시작 전 작은 묶음 A6(ROADMAP r173 R173-3 · r174 R174-4 · R137-5): 커플(authenticated)이 messages.warmth_score · sentiment 를 쓰지 못하게 한다.
-- 사실 근거: 012_rls_policies.sql messages_update 는 구성원이면 모든 칸을 고칠 수 있다(칸 제한 없음).
--
-- 방법: 칸 단위 권한(026 couples · 027 profiles / personality_profiles 와 같은 꼴).
--   테이블 단위 INSERT · UPDATE 를 회수하고 warmth_score · sentiment 를 뺀 10칸만 칸 단위로 다시 준다.
--   고른 이유: 정책 · 트리거를 바꾸지 않고 권한만으로 "그 칸을 이름으로 쓰면 거부(42501)"가 되며, 앱이 보내는 칸(아래)은 그대로 통과한다.
--   트리거(값 되돌리기 · 조용히 무시)는 실패를 숨기므로 쓰지 않는다.
--
-- 앱이 쓰는 칸(변경 0 확인): INSERT couple_id · sender_id · body · media_path · client_msg_id (src/services/chatCore.ts sendMessage)
--                          UPDATE read_at (src/services/chatApi.ts · web/src/features/chat/chatApi.ts markMessagesRead)
-- 서버 쪽에서 warmth_score · sentiment 를 쓰는 곳: 0(엔진 · Edge Function · ops · SQL 함수 모두). 쓰게 되면 service_role 로 쓴다 - 여기서 건드리지 않는다.
-- sentiment 도 같은 무결성 문제(커플이 고칠 수 있는 분석 칸 - R137-5 · R174-4)라 함께 막는다.
-- SELECT · DELETE · RLS 정책(messages_select · _insert · _update) · service_role 은 그대로.
-- 주의(R174-5): messages 에 칸을 새로 더하면 authenticated 에 그 칸의 INSERT · UPDATE 를 따로 grant 해야 한다(기본 권한은 새 표에만 붙는다) - 아니면 앱 쓰기 42501.
-- 되돌리기(사람): grant insert, update on public.messages to anon, authenticated;

revoke insert, update on public.messages from anon, authenticated;
revoke insert (id, couple_id, sender_id, body, media_path, sent_at, read_at, warmth_score, sentiment, analyzed_at, client_msg_id, deleted_at),
       update (id, couple_id, sender_id, body, media_path, sent_at, read_at, warmth_score, sentiment, analyzed_at, client_msg_id, deleted_at)
  on public.messages from anon, authenticated;

grant insert (id, couple_id, sender_id, body, media_path, sent_at, read_at, analyzed_at, client_msg_id, deleted_at),
      update (id, couple_id, sender_id, body, media_path, sent_at, read_at, analyzed_at, client_msg_id, deleted_at)
  on public.messages to authenticated;

comment on column public.messages.warmth_score is
  '다정함 점수. 다정한 말들 코너의 선별 기준이자 연애 DNA 채팅 변동분의 입력. 커플(authenticated)은 INSERT · UPDATE 불가 - service_role 전용(2.0-S A6).';

comment on column public.messages.sentiment is
  'AI 태깅 결과(배치 처리 - 007_chat.sql). 커플(authenticated)은 INSERT · UPDATE 불가 - service_role 전용(2.0-S A6 · R174-4).';
