"""사진 여러 장의 잰 값 한 벌을 내는 명령(위임 m20-i2c ②). 생성 명령(Deno)이 자식 프로그램으로 한 번 부른다.

표준 입력: 머리 길이(4바이트 큰 끝) + 머리 JSON `[{"bytes": 길이, "box": [왼쪽, 위, 오른쪽, 아래] 또는 null}, …]` + 사본을 차례대로 이어 붙인 것.
표준 출력: JSON `[{"all": {"brightness", "unevenness", "sharpness"}, "subject": 같은 셋 또는 null}, …]`. 숫자뿐이다.
표준 오류: 낱말 하나. 끝 코드 0이 아니면 부른 쪽은 멈춘다. 파일을 읽거나 쓰지 않는다.
"""

import json
import sys

sys.dont_write_bytecode = True


def values(data: bytes, box) -> dict:
    from photo_measure import brightness, sharpness, unevenness
    return {'brightness': brightness(data, box), 'unevenness': unevenness(data, box), 'sharpness': sharpness(data, box)}


def main() -> int:
    try:
        raw = sys.stdin.buffer.read()
        size = int.from_bytes(raw[:4], 'big')
        at, out = 4 + size, []
        for row in json.loads(raw[4:at]):
            data = raw[at:at + row['bytes']]
            at += row['bytes']
            box = row['box'] and tuple(int(v) for v in row['box'])
            wide = box and box[2] > box[0] and box[3] > box[1]   # 소수 좌표를 버리면 넓이가 0이 될 수 있다
            out.append({'all': values(data, None), 'subject': values(data, box) if wide else None})
    except Exception:
        sys.stderr.write('measure')
        return 4
    sys.stdout.write(json.dumps(out))
    return 0


if __name__ == '__main__':
    sys.exit(main())
