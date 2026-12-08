"""Generates app icons and a test zip without external libraries.

usage: python tools/make_assets.py
  -> app/icons/icon-{180,192,512}.png
  -> test/テスト漫画.zip (deflate, 25 pages) and test/stored_sample.zip (stored, 5 pages)
"""
import struct
import zlib
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def png(w, h, pixel):
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            rows.extend(pixel(x, y))

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    return (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes(rows), 9))
            + chunk(b'IEND', b''))


# ---------- icon: open book on dark background ----------
def icon(size):
    bg = (24, 24, 28)
    page = (245, 240, 228)
    accent = (255, 159, 10)
    s = size

    def px(x, y):
        u, v = x / s, y / s
        if 0.22 <= v <= 0.78:
            if 0.16 <= u <= 0.485 or 0.515 <= u <= 0.84:
                # text lines on pages
                if (0.22 <= u <= 0.44 or 0.56 <= u <= 0.78) and 0.32 <= v <= 0.68:
                    if int((v - 0.32) / 0.06) % 2 == 0 and ((v - 0.32) % 0.06) < 0.025:
                        return (190, 184, 172)
                return page
        if 0.80 <= v <= 0.84 and 0.16 <= u <= 0.84:
            return accent
        return bg
    return png(s, s, px)


# ---------- test pages: big page number in a 5x7 font ----------
FONT = {
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
}


def page_png(num, w=420, h=600):
    text = str(num)
    cell = 18
    tw = len(text) * 6 * cell - cell
    ox = (w - tw) // 2
    oy = (h - 7 * cell) // 2
    hue = (num * 47) % 255
    bg = (235, 235 - hue // 4, 220 - hue // 3)
    if num == 1:
        bg = (255, 200, 120)

    def px(x, y):
        if x < 6 or y < 6 or x >= w - 6 or y >= h - 6:
            return (60, 60, 60)
        gx, gy = (x - ox) // cell, (y - oy) // cell
        if 0 <= gy < 7 and 0 <= x - ox < tw:
            ci, col = divmod(gx, 6)
            if col < 5 and ci < len(text) and FONT[text[ci]][gy][col] == '1':
                return (20, 20, 20)
        return bg
    return png(w, h, px)


def main():
    icons = ROOT / 'app' / 'icons'
    icons.mkdir(parents=True, exist_ok=True)
    for s in (180, 192, 512):
        (icons / f'icon-{s}.png').write_bytes(icon(s))

    test = ROOT / 'test'
    test.mkdir(exist_ok=True)
    # unpadded names on purpose: checks natural sort (2 before 10)
    with zipfile.ZipFile(test / 'テスト漫画.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        for i in range(1, 26):
            z.writestr(f'テスト漫画/{i}.png', page_png(i))
        z.writestr('テスト漫画/readme.txt', 'not an image')
        z.writestr('__MACOSX/テスト漫画/._1.png', b'junk')
    with zipfile.ZipFile(test / 'stored_sample.zip', 'w', zipfile.ZIP_STORED) as z:
        for i in range(1, 6):
            z.writestr(f'p{i:03}.png', page_png(i))
    print('done')


if __name__ == '__main__':
    main()
