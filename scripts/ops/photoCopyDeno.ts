/**
 * 사진 사본 명령을 부르는 진짜 길(위임 m20-i2c ①) - Deno에서만 돈다. 사진은 표준 입력과 출력으로만 오간다.
 *
 * 필요한 권한은 그 파이썬 하나다(전체 허용은 쓰지 않는다. 저장소 루트에서 실행):
 *   --allow-run=render/.venv/Scripts/python.exe
 * ink이고 사진 동의가 있을 때만 필요하다. 없으면 까닭을 말하고 멈춘다.
 */
import { OpsStopError } from './opsGuards.ts'
import type { RunPhotoCopy } from './photoCopy.ts'
import type { RunPhotoMeasure } from './photoLayout.ts'

export const PHOTO_PYTHON = 'render/.venv/Scripts/python.exe'
const runPython = async (script: string, input: Uint8Array): Promise<{ readonly code: number; readonly stdout: Uint8Array }> => {
  let child: Deno.ChildProcess
  try {
    // 생성 명령의 환경 변수에는 키가 들어 있다 - 물려주지 않는다
    child = new Deno.Command(PHOTO_PYTHON, { args: ['-B', script], clearEnv: true, stdin: 'piped', stdout: 'piped', stderr: 'null' }).spawn()
  } catch (error) {
    if (error instanceof Deno.errors.NotCapable) throw new OpsStopError(`사진 사본을 만들 권한이 없다 - 명령에 --allow-run=${PHOTO_PYTHON}를 더한다`)
    if (error instanceof Deno.errors.NotFound) throw new OpsStopError(`파이썬이 없다 (${PHOTO_PYTHON}) - 저장소 루트에서 실행했는지 확인한다`)
    throw new OpsStopError('사진 사본 명령을 시작하지 못했다')
  }
  // 다 쓰기 전에 명령이 끝나면 쓰기가 실패한다 - 판정은 끝 코드로 한다
  const wrote = new Blob([input as BlobPart]).stream().pipeTo(child.stdin).catch(() => undefined)
  const [out] = await Promise.all([child.output(), wrote])
  return { code: out.code, stdout: out.stdout }
}

export const runPhotoCopy: RunPhotoCopy = (photo) => runPython('render/photo_copy.py', photo)
export const runPhotoMeasure: RunPhotoMeasure = (input) => runPython('render/photo_values.py', input)
