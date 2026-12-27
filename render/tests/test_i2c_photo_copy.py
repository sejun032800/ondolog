"""AI에게 보낼 사진 사본과 재는 함수 시험(위임 m20-i2c ①). 사진은 코드로 만든 그림이다. 네트워크 · 브라우저 0.

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest discover -s render/tests -p "test_i2c*.py"
"""

import io
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RENDER = HERE.parent
sys.path.insert(0, str(RENDER))
sys.path.insert(0, str(HERE))

from PIL import Image, ImageCms, ImageDraw, ImageFilter  # noqa: E402

import photo_copy  # noqa: E402
import photo_fit as pf  # noqa: E402
import photo_measure as pm  # noqa: E402
from test_h5b_photo import phone_jpeg, size_of  # noqa: E402

SECRETS = (b'GPS', b'Exif', b'shot on a phone', b'adobe', b'caption', b'SM-TEST', b'2026:12:09')


def jpeg(im: Image.Image, **kw) -> bytes:
    out = io.BytesIO()
    im.save(out, 'JPEG', quality=95, **kw)
    return out.getvalue()


def run(data: bytes, cwd: Path = RENDER.parent) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, '-B', str(RENDER / 'photo_copy.py')], input=data, capture_output=True, cwd=cwd, timeout=60)


class StrippedCopy(unittest.TestCase):
    def test_all_eight_orientations_stand_upright(self):
        # 바로 선 그림: 왼쪽 위만 빨강 · 가로 40 세로 30
        up = Image.new('RGB', (400, 300), (20, 40, 200))
        up.paste((220, 20, 20), (0, 0, 200, 150))
        t = Image.Transpose
        # 값 n으로 적힌 사진은 n의 반대로 돌려 저장돼 있다
        stored = {1: None, 2: t.FLIP_LEFT_RIGHT, 3: t.ROTATE_180, 4: t.FLIP_TOP_BOTTOM, 5: t.TRANSPOSE, 6: t.ROTATE_90, 7: t.TRANSVERSE, 8: t.ROTATE_270}
        for value, op in stored.items():
            with self.subTest(orientation=value):
                exif = Image.Exif()
                exif[0x0112] = value
                out = pf.stripped_copy(jpeg(up if op is None else up.transpose(op), exif=exif.tobytes()), 1000, 85)
                with Image.open(io.BytesIO(out)) as im:
                    self.assertEqual(im.size, (400, 300))
                    self.assertGreater(im.getpixel((50, 50))[0], 150)
                    for at in ((350, 50), (50, 250), (350, 250)):
                        self.assertLess(im.getpixel(at)[0], 80)

    def test_nothing_about_the_shot_is_left(self):
        exif = Image.Exif()
        exif[0x0110] = 'SM-TEST'
        exif[0x0132] = '2026:12:09 18:57:00'
        with_name = jpeg(Image.new('RGB', (1600, 1200), 'gray'), exif=exif.tobytes())
        for data in (phone_jpeg(), with_name):
            self.assertTrue(pf.metadata_found(data))
            out = pf.stripped_copy(data, 1000, 85)
            self.assertEqual(pf.metadata_found(out), [])
            self.assertEqual([s for s in SECRETS if s in out], [])
            with Image.open(io.BytesIO(out)) as im:
                self.assertEqual(dict(im.getexif()), {})
                self.assertEqual(set(im.info) - {'jfif', 'jfif_version', 'jfif_unit', 'jfif_density'}, set())

    def test_size(self):
        # 1159 · 1188은 올림으로 줄이면 1001이 되는 크기
        for before, after in (((1159, 869), (1000, 750)), ((1188, 891), (1000, 750)), ((3000, 4000), (750, 1000)), ((864, 1152), (750, 1000)), ((640, 480), (640, 480)), ((1000, 1000), (1000, 1000)), ((6000, 2), (1000, 1))):
            self.assertEqual(size_of(pf.stripped_copy(jpeg(Image.new('RGB', before, 'gray')), 1000, 85)), after)

    def test_colour_profile_is_applied_and_dropped(self):
        # 넓은 색역 프로필은 여기서 만들 수 없어 sRGB 프로필로만 본다 - 색을 바꾸는 함수는 지면 사진과 같은 것(`_to_srgb_rgb`)이다
        srgb = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
        out = pf.stripped_copy(jpeg(Image.new('RGB', (50, 50), (200, 60, 60)), icc_profile=srgb), 1000, 95)
        with Image.open(io.BytesIO(out)) as im:
            self.assertEqual(im.mode, 'RGB')
            self.assertNotIn('icc_profile', im.info)
            self.assertTrue(all(abs(a - b) <= 4 for a, b in zip(im.getpixel((25, 25)), (200, 60, 60))))


class Command(unittest.TestCase):
    def test_photo_in_copy_out_and_no_file(self):
        with tempfile.TemporaryDirectory() as empty:
            r = run(phone_jpeg(), Path(empty))   # 어느 폴더에서 불러도 된다
            self.assertEqual((r.returncode, r.stderr), (0, b''))
            self.assertEqual(size_of(r.stdout), (750, 1000))
            self.assertEqual(r.stdout, pf.stripped_copy(phone_jpeg(), photo_copy.LONG_EDGE, 85))
            self.assertEqual(os.listdir(empty), [])

    def test_unreadable_photos_say_only_the_kind(self):
        good = phone_jpeg(800, 600)
        heic = b'\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic' + b'secret-name' * 20
        for data in (b'', b'secret-name', heic, good[:len(good) // 2]):
            r = run(data)
            self.assertEqual((r.returncode, r.stdout, r.stderr), (photo_copy.UNREADABLE, b'', b'photo'))

    def test_the_caller_reads_the_same_numbers(self):
        ts = (RENDER.parent / 'scripts/ops/photoCopy.ts').read_text(encoding='utf-8')
        got = {k: int(v) for k, v in re.findall(r'export const (PHOTO_\w+) = (\d+)', ts)}
        self.assertEqual(got, {'PHOTO_LONG_EDGE': photo_copy.LONG_EDGE, 'PHOTO_UNREADABLE': photo_copy.UNREADABLE})


class Measure(unittest.TestCase):
    def setUp(self):
        im = Image.new('RGB', (400, 300), 'black')
        d = ImageDraw.Draw(im)
        d.rectangle((200, 0, 399, 299), fill='white')
        for x in range(0, 200, 8):   # 왼쪽 아래만 줄무늬
            d.rectangle((x, 150, x + 3, 299), fill='white')
        self.image, self.data = im, jpeg(im)

    def test_brightness_and_unevenness(self):
        self.assertEqual(pm.brightness(self.data, (0, 0, 190, 140)), 0)
        self.assertEqual(pm.brightness(self.data, (210, 0, 400, 300)), 1)
        self.assertAlmostEqual(pm.brightness(self.data), 0.625, delta=0.01)
        self.assertLess(pm.unevenness(self.data, (210, 0, 400, 300)), 0.01)
        self.assertGreater(pm.unevenness(self.data, (0, 160, 190, 300)), 0.4)

    def test_sharpness_falls_with_blur(self):
        soft = [pm.sharpness(jpeg(self.image.filter(ImageFilter.GaussianBlur(r)))) for r in (0, 1, 3, 8)]
        self.assertEqual(soft, sorted(soft, reverse=True))
        self.assertGreater(soft[0], soft[-1] * 5)
        self.assertEqual(pm.sharpness(jpeg(Image.new('RGB', (100, 100), 'gray'))), 0)
        self.assertEqual(pm.sharpness(self.data, (0, 0, 2, 2)), 0)

    def test_same_photo_same_value(self):
        self.assertEqual([f(self.data) for f in (pm.brightness, pm.unevenness, pm.sharpness)], [f(self.data) for f in (pm.brightness, pm.unevenness, pm.sharpness)])

    def test_a_wrong_box_is_not_repaired(self):
        for box in ((-1, 0, 10, 10), (0, 0, 401, 10), (10, 0, 10, 10), (20, 0, 10, 10), (0, 20, 10, 10)):
            with self.assertRaises(ValueError):
                pm.brightness(self.data, box)


if __name__ == '__main__':
    unittest.main()
