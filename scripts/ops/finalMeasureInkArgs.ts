/** 12월 재현 명령의 인자 - 순수 함수. `--photos`만 여러 번 적을 수 있다(사진 폴더를 하나로 합치지 않아도 된다). */
import { OpsStopError } from './opsGuards.ts'

export interface DecArgs { readonly command: 'plan' | 'run' | 'report'; readonly photos: readonly string[]; readonly list: string; readonly round?: string; readonly effort?: string }
export const DEC_USAGE = '사용: finalMeasureCli.ts plan | run --round N [--effort medium|high] | report  --set dec  (plan · run은 --photos <폴더> [--photos <폴더>] --list <목록>)'
const ONLY_RUN = ['round', 'effort']

export function parseDecArgs(argv: readonly string[]): DecArgs {
  const [command, ...rest] = argv
  if (command !== 'plan' && command !== 'run' && command !== 'report') throw new OpsStopError(DEC_USAGE)
  const one = new Map<string, string>()
  const photos: string[] = []
  for (let i = 0; i < rest.length; i += 2) {
    const [flag, value] = [rest[i], rest[i + 1]]
    if (!flag.startsWith('--') || value === undefined || value === '' || value.startsWith('--')) throw new OpsStopError(`인수 형식 오류: ${flag}`)
    const name = flag.slice(2)
    if (name === 'photos') { photos.push(value.replace(/[\\/]+$/, '').replaceAll('\\', '/')); continue }
    if (!['set', 'list', 'round', 'effort'].includes(name)) throw new OpsStopError(`알 수 없는 인수: ${flag}`)
    if (one.has(name)) throw new OpsStopError(`두 번 적은 인수: ${flag}`)
    one.set(name, value)
  }
  if (one.get('set') !== 'dec') throw new OpsStopError(DEC_USAGE)
  if (command !== 'run' && ONLY_RUN.some((n) => one.has(n))) throw new OpsStopError(`--round와 --effort는 run에만 적는다`)
  if (command === 'report') {
    if (photos.length > 0 || one.has('list')) throw new OpsStopError('report는 --set dec만 받는다')
    return { command, photos, list: '' }
  }
  if (photos.length === 0 || !one.has('list')) throw new OpsStopError(DEC_USAGE)
  return { command, photos, list: one.get('list')!, ...(one.has('round') ? { round: one.get('round')! } : {}), ...(one.has('effort') ? { effort: one.get('effort')! } : {}) }
}
