"""사진의 밝기 · 고르기 · 또렷한 정도를 픽셀로 잰다(위임 m20-i2c ① · 쓰는 곳은 I2 라). 난수 · 시계 · 네트워크 0 - 같은 사진이면 같은 값이다.

값은 촬영 정보를 지운 사본(`photo_fit.stripped_copy`)에서 잰다 - 상자의 좌표가 그 크기의 픽셀이고, 또렷한 정도는 크기가 다르면 견줄 수 없다.
"""

from __future__ import annotations

import io
from typing import Optional

from PIL import Image, ImageFilter, ImageStat

# 이웃 네 픽셀과의 차이. 음수가 잘리지 않게 128을 더한다
EDGES = ImageFilter.Kernel((3, 3), (0, 1, 0, 1, -4, 1, 0, 1, 0), scale=1, offset=128)


def _gray(data: bytes, box: Optional[tuple]) -> Image.Image:
    """`box` = (왼쪽, 위, 오른쪽, 아래). 사진 밖이거나 뒤집힌 상자는 고치지 않고 던진다."""
    with Image.open(io.BytesIO(data)) as im:
        gray = im.convert('L')
    if box is None:
        return gray
    left, top, right, bottom = box
    if not (0 <= left < right <= gray.width and 0 <= top < bottom <= gray.height):
        raise ValueError('상자가 사진 밖이거나 뒤집혔다')
    return gray.crop((left, top, right, bottom))


def brightness(data: bytes, box: Optional[tuple] = None) -> float:
    """평균 밝기. 0 = 검정, 1 = 흰색."""
    return round(ImageStat.Stat(_gray(data, box)).mean[0] / 255, 4)


def unevenness(data: bytes, box: Optional[tuple] = None) -> float:
    """밝기가 흩어진 정도(표준편차). 0 = 완전히 고른 면, 클수록 글을 얹기 어렵다."""
    return round(ImageStat.Stat(_gray(data, box)).stddev[0] / 255, 4)


def sharpness(data: bytes, box: Optional[tuple] = None) -> float:
    """또렷한 정도(이웃 픽셀과의 차이가 흩어진 정도). 흔들리거나 흐릴수록 0에 가깝다. 3px보다 작으면 0."""
    gray = _gray(data, box)
    if min(gray.size) < 3:
        return 0.0
    inside = gray.filter(EDGES).crop((1, 1, gray.width - 1, gray.height - 1))   # 가장자리 한 줄은 필터가 그대로 남긴다
    return round(ImageStat.Stat(inside).stddev[0], 3)
