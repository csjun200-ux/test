#!/usr/bin/env python3
"""제스처 내비 아이콘 생성 (Python 표준 라이브러리만 사용, 4x 슈퍼샘플링)."""
import math
import os
import struct
import zlib

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")

BG_TOP = (255, 143, 46)
BG_BOTTOM = (224, 86, 0)
WHITE = (255, 255, 255)

# 둥근 사각형 안의 제스처 표시: → 아래로 꺾이고 ↓ 화살촉
STROKES = [
    ((0.235, 0.315), (0.63, 0.315)),
    ((0.63, 0.315), (0.63, 0.70)),
    ((0.47, 0.545), (0.63, 0.70)),
    ((0.79, 0.545), (0.63, 0.70)),
]
START_DOT = (0.235, 0.315, 0.082)
STROKE_HALF = 0.058


def dist_segment(px, py, a, b):
    ax, ay = a
    bx, by = b
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    denom = vx * vx + vy * vy
    t = 0.0 if denom == 0 else max(0.0, min(1.0, (wx * vx + wy * vy) / denom))
    cx, cy = ax + vx * t, ay + vy * t
    return math.hypot(px - cx, py - cy)


def sd_round_rect(px, py, hx, hy, r):
    qx = abs(px - 0.5) - (hx - r)
    qy = abs(py - 0.5) - (hy - r)
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def sample(u, v):
    """정규화 좌표(0..1)에서 샘플 -> (r, g, b, a) 0..255"""
    if sd_round_rect(u, v, 0.5, 0.5, 0.235) > 0:
        return (0, 0, 0, 0)
    t = max(0.0, min(1.0, (v - 0.08) / 0.84))
    r = BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t
    g = BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t
    b = BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t
    d = min(dist_segment(u, v, a, b) for a, b in STROKES)
    d = min(d, max(0.0, math.hypot(u - START_DOT[0], v - START_DOT[1]) - START_DOT[2]))
    if d <= STROKE_HALF:
        return WHITE + (255,)
    return (round(r), round(g), round(b), 255)


def render(size, supersample=4):
    n = size * supersample
    # 먼저 큰 해상도에서 샘플 -> 블록 평균
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            ar = ag = ab = aa = 0.0
            for sy in range(supersample):
                for sx in range(supersample):
                    u = (x * supersample + sx + 0.5) / n
                    v = (y * supersample + sy + 0.5) / n
                    r, g, b, a = sample(u, v)
                    w = a / 255.0
                    ar += r * w
                    ag += g * w
                    ab += b * w
                    aa += w
            cnt = supersample * supersample
            if aa <= 0:
                row.extend((0, 0, 0, 0))
            else:
                row.extend((
                    round(ar / aa),
                    round(ag / aa),
                    round(ab / aa),
                    round(aa / cnt * 255),
                ))
        rows.append(bytes(row))
    return rows


def write_png(path, size, rows):
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for size in (16, 48, 128):
        rows = render(size, 4 if size != 16 else 6)
        out = os.path.join(OUT_DIR, "icon%d.png" % size)
        write_png(out, size, rows)
        print("wrote", os.path.normpath(out), os.path.getsize(out), "bytes")


if __name__ == "__main__":
    main()
