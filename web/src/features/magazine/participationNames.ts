/** 2.0-B 입력 화면의 두 사람 이름(프로필 `display_name` - 본인 · 상대만 읽힌다). */
import type { LooseDb as Db } from './participationApi'

export async function loadNames(db: Db, ids: readonly (string | null)[]): Promise<Record<string, string>> {
  const want = ids.filter((x): x is string => typeof x === 'string' && x !== '')
  if (want.length === 0) return {}
  const { data, error } = await db.from('profiles').select('id, display_name').in('id', want)
  if (error) return {}
  const out: Record<string, string> = {}
  for (const r of (data ?? []) as { id: string; display_name: string | null }[]) if (r.display_name) out[r.id] = r.display_name
  return out
}
