"""사진 하나를 표준 입력으로 받아 촬영 정보를 지운 사본(JPEG)을 표준 출력으로 낸다(위임 m20-i2c ①). 파일을 읽거나 쓰지 않는다(설정 파일 하나만 읽음).

부르는 곳: `scripts/ops/photoCopyDeno.ts`(생성 명령). 사람이 직접 쓸 일은 없다.
  render/.venv/Scripts/python.exe -B render/photo_copy.py < 사진 > 사본

표준 오류에는 아래 낱말 하나만 나온다 - 예외의 글 · 경로 · 사진 자료는 내지 않는다.
  끝 코드 0        사본
  끝 코드 3  photo 이 사진을 읽지 못함(깨짐 · 모르는 꼴 · HEIC). 부른 쪽은 이 사진만 뺀다
  끝 코드 4  setup 명령 자체가 돌지 못함(패키지 · 설정). 부른 쪽은 멈춘다
"""

import sys

sys.dont_write_bytecode = True

LONG_EDGE = 1000
UNREADABLE, BROKEN = 3, 4


def fail(kind: str, code: int) -> int:
    sys.stderr.write(kind)
    return code


def main() -> int:
    try:
        import warnings

        from photo_fit import load_config, stripped_copy
        warnings.simplefilter('ignore')   # Pillow의 경고에 사진의 크기가 적힌다
        quality = load_config()['photoJpegQuality']
    except Exception:
        return fail('setup', BROKEN)
    try:
        out = stripped_copy(sys.stdin.buffer.read(), LONG_EDGE, quality)
    except Exception:   # 깨진 파일은 Pillow 안에서 여러 꼴의 예외를 낸다
        return fail('photo', UNREADABLE)
    sys.stdout.buffer.write(out)
    sys.stdout.buffer.flush()
    return 0


if __name__ == '__main__':
    sys.exit(main())
