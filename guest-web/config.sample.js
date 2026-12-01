/*
 * 게스트 웹 설정 - 빈 견본. 저장소에는 이 파일만 둔다(값 0).
 * 올리기 전(⑨ 뒤 Proteur): 저장소 밖 올릴 폴더에 이 파일을 `config.js`로 복사하고 두 값을 채운다.
 *   supabaseUrl    - 'https://<ref>.supabase.co' (프로젝트 주소)
 *   publishableKey - 공개 키(publishable · sb_publishable_…). secret · service_role 키는 넣지 않는다(절대 규칙 7).
 * 이 페이지가 이 키로 부를 수 있는 것은 fn_guest_receive 하나뿐이다(표 권한 0 - 마이그레이션 20261201120000_m20c_outside.sql).
 */
window.ONDOLOG_GUEST = {
  supabaseUrl: '',
  publishableKey: '',
}
