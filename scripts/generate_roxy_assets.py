#!/usr/bin/env python3
"""Generate Roxy's built-in avatar and expression sprite set.

Pure-Python SDF/alpha rasterizer (no external imaging libraries) so the art is
reproducible in CI. Writes PNG files to assets/roxy and a base64 TS module.
"""
from __future__ import annotations

import base64
import json
import math
import struct
import zlib
from pathlib import Path

SIZE = 512
ROOT = Path(__file__).resolve().parent.parent


def rgba(hex_color: str, alpha: int = 255) -> tuple[int, int, int, int]:
    value = hex_color.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), alpha)


def mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(round(a[0] + (b[0] - a[0]) * t)),
        int(round(a[1] + (b[1] - a[1]) * t)),
        int(round(a[2] + (b[2] - a[2]) * t)),
    )


class Canvas:
    def __init__(self, width: int, height: int):
        self.w = width
        self.h = height
        self.px = bytearray(width * height * 4)

    def copy(self) -> "Canvas":
        cloned = Canvas(self.w, self.h)
        cloned.px = bytearray(self.px)
        return cloned

    def _blend(self, idx: int, r: int, g: int, b: int, a: float) -> None:
        if a <= 0:
            return
        if a > 1:
            a = 1.0
        px = self.px
        dst_a = px[idx + 3] / 255.0
        out_a = a + dst_a * (1.0 - a)
        if out_a <= 0:
            return
        inv = 1.0 / out_a
        dr = px[idx] * dst_a
        dg = px[idx + 1] * dst_a
        db = px[idx + 2] * dst_a
        px[idx] = int(round((r * a + dr * (1.0 - a)) * inv))
        px[idx + 1] = int(round((g * a + dg * (1.0 - a)) * inv))
        px[idx + 2] = int(round((b * a + db * (1.0 - a)) * inv))
        px[idx + 3] = int(round(out_a * 255))

    def background(self, top: str, bottom: str) -> None:
        w, h = self.w, self.h
        c0 = rgba(top)
        c1 = rgba(bottom)
        px = self.px
        glow_x, glow_y = w * 0.5, h * 0.38
        for y in range(h):
            t = y / max(1, h - 1)
            base = mix(c0[:3], c1[:3], t)
            for x in range(w):
                dx = (x - glow_x) / (w * 0.55)
                dy = (y - glow_y) / (h * 0.55)
                glow = max(0.0, 1.0 - math.sqrt(dx * dx + dy * dy)) ** 2
                col = mix(base, (255, 253, 255), glow * 0.55)
                idx = (y * w + x) * 4
                px[idx] = col[0]
                px[idx + 1] = col[1]
                px[idx + 2] = col[2]
                px[idx + 3] = 255

    def _pixel_box(self, x0: int, y0: int, x1: int, y1: int):
        x0 = max(0, x0)
        y0 = max(0, y0)
        x1 = min(self.w - 1, x1)
        y1 = min(self.h - 1, y1)
        if x1 < x0 or y1 < y0:
            return None
        return x0, y0, x1, y1

    def ellipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        color: str,
        alpha: float = 1.0,
        rot: float = 0.0,
        feather: float = 1.1,
        soft: bool = False,
    ) -> None:
        px = self.px
        w = self.w
        r, g, b, _ = rgba(color)
        a0 = alpha
        cr = math.cos(rot)
        sr = math.sin(rot)
        ex = max(rx, ry) + 2
        box = self._pixel_box(
            int(cx - ex), int(cy - ex), int(cx + ex) + 1, int(cy + ex) + 1
        )
        if box is None:
            return
        x0, y0, x1, y1 = box
        min_r = max(0.5, min(rx, ry))
        for y in range(y0, y1 + 1):
            py = y + 0.5 - cy
            for x in range(x0, x1 + 1):
                px_ = x + 0.5 - cx
                lx = px_ * cr + py * sr
                ly = -px_ * sr + py * cr
                qx = lx / rx
                qy = ly / ry
                q = math.sqrt(qx * qx + qy * qy)
                if q > 1.0 + 2.0 / min_r:
                    continue
                if soft:
                    coverage = max(0.0, 1.0 - q * q) ** 2
                else:
                    dist = (q - 1.0) * min_r
                    coverage = max(0.0, min(1.0, 0.5 - dist / feather))
                if coverage <= 0:
                    continue
                self._blend((y * w + x) * 4, r, g, b, a0 * coverage)

    def capsule(
        self,
        x1: float,
        y1: float,
        x2: float,
        y2: float,
        radius: float,
        color: str,
        alpha: float = 1.0,
        feather: float = 1.0,
    ) -> None:
        px = self.px
        w = self.w
        r, g, b, _ = rgba(color)
        box = self._pixel_box(
            int(min(x1, x2) - radius - 2),
            int(min(y1, y2) - radius - 2),
            int(max(x1, x2) + radius + 2),
            int(max(y1, y2) + radius + 2),
        )
        if box is None:
            return
        bx0, by0, bx1, by1 = box
        dx = x2 - x1
        dy = y2 - y1
        len2 = dx * dx + dy * dy
        for y in range(by0, by1 + 1):
            py = y + 0.5
            for x in range(bx0, bx1 + 1):
                px_ = x + 0.5
                if len2 <= 1e-9:
                    t = 0.0
                else:
                    t = ((px_ - x1) * dx + (py - y1) * dy) / len2
                    t = max(0.0, min(1.0, t))
                qx = px_ - (x1 + dx * t)
                qy = py - (y1 + dy * t)
                dist = math.sqrt(qx * qx + qy * qy)
                coverage = max(0.0, min(1.0, (radius - dist) / feather + 0.5))
                if coverage <= 0:
                    continue
                self._blend((y * w + x) * 4, r, g, b, alpha * coverage)

    def polyline(
        self,
        points: list[tuple[float, float]],
        radius: float,
        color: str,
        alpha: float = 1.0,
        feather: float = 1.0,
    ) -> None:
        for (x1, y1), (x2, y2) in zip(points, points[1:]):
            self.capsule(x1, y1, x2, y2, radius, color, alpha, feather)
        if len(points) == 1:
            self.capsule(points[0][0], points[0][1], points[0][0], points[0][1], radius, color, alpha, feather)

    def polygon(
        self,
        points: list[tuple[float, float]],
        color: str,
        alpha: float = 1.0,
        feather: float = 1.15,
    ) -> None:
        if len(points) < 3:
            return
        px = self.px
        w = self.w
        r, g, b, _ = rgba(color)
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        box = self._pixel_box(int(min(xs) - 2), int(min(ys) - 2), int(max(xs) + 2), int(max(ys) + 2))
        if box is None:
            return
        bx0, by0, bx1, by1 = box
        n = len(points)
        edges = [(points[i], points[(i + 1) % n]) for i in range(n)]

        def seg_dist(px_: float, py_: float, ax: float, ay: float, cx: float, cy: float) -> float:
            dx = cx - ax
            dy = cy - ay
            l2 = dx * dx + dy * dy
            t = 0.0 if l2 <= 1e-9 else max(0.0, min(1.0, ((px_ - ax) * dx + (py - ay) * dy) / l2))
            qx = px_ - (ax + dx * t)
            qy = py - (ay + dy * t)
            return math.sqrt(qx * qx + qy * qy)

        for y in range(by0, by1 + 1):
            py = y + 0.5
            for x in range(bx0, bx1 + 1):
                px_ = x + 0.5
                inside = False
                j = n - 1
                for i in range(n):
                    xi, yi = points[i]
                    xj, yj = points[j]
                    if ((yi > py) != (yj > py)) and (
                        px_ < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi
                    ):
                        inside = not inside
                    j = i
                d = min(seg_dist(px_, py, ax, ay, cx, cy) for (ax, ay), (cx, cy) in edges)
                signed = -d if inside else d
                coverage = max(0.0, min(1.0, 0.5 - signed / feather))
                if coverage <= 0:
                    continue
                self._blend((y * w + x) * 4, r, g, b, alpha * coverage)

    def star(
        self,
        cx: float,
        cy: float,
        outer: float,
        inner: float,
        color: str,
        alpha: float = 1.0,
        points: int = 5,
        rot: float = -math.pi / 2,
        outline: str | None = None,
    ) -> None:
        if outline:
            pts = []
            for i in range(points * 2):
                ang = rot + i * math.pi / points
                rad = (outer + 4) if i % 2 == 0 else (inner + 3)
                pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
            self.polygon(pts, outline, alpha)
        pts = []
        for i in range(points * 2):
            ang = rot + i * math.pi / points
            rad = outer if i % 2 == 0 else inner
            pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
        self.polygon(pts, color, alpha)

    def sparkle(self, cx: float, cy: float, r: float, color: str = "#fff6b8", alpha: float = 0.95):
        self.ellipse(cx, cy, r * 0.32, r, color, alpha, soft=True)
        self.ellipse(cx, cy, r, r * 0.32, color, alpha, soft=True)
        self.ellipse(cx, cy, r * 0.42, r * 0.42, "#ffffff", alpha * 0.95, soft=True)

    def bezier(self, p0, p1, p2, p3, steps: int = 18) -> list[tuple[float, float]]:
        pts = []
        for i in range(steps + 1):
            t = i / steps
            mt = 1 - t
            x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
            y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
            pts.append((x, y))
        return pts

    def teardrop(
        self,
        top_x: float,
        top_y: float,
        half_width: float,
        tip_x: float,
        tip_y: float,
        bend: float = 0.0,
        steps: int = 16,
    ) -> list[tuple[float, float]]:
        tip = (tip_x, tip_y)
        height = tip_y - top_y
        left = self.bezier(
            (top_x - half_width, top_y),
            (top_x - half_width + bend, top_y + height * 0.42),
            (tip_x - half_width * 0.42, tip_y - height * 0.28),
            tip,
            steps,
        )
        right = self.bezier(
            (top_x + half_width, top_y),
            (top_x + half_width + bend, top_y + height * 0.42),
            (tip_x + half_width * 0.42, tip_y - height * 0.28),
            tip,
            steps,
        )
        return left + list(reversed(right[:-1]))


def png_bytes(canvas: Canvas) -> bytes:
    w, h, px = canvas.w, canvas.h, canvas.px
    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)
        raw.extend(px[y * stride : (y + 1) * stride])

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


# Palette
OUTLINE = "#2c2854"
HAIR_DARK = "#454a96"
HAIR = "#636cc4"
HAIR_LIGHT = "#9aa6ff"
HAIR_SHINE = "#d7dcff"
SKIN_OUTLINE = "#9a5c6e"
SKIN = "#ffe4d7"
SKIN_SHADOW = "#f3bfb2"
SKIN_LIGHT = "#fff4ee"
EYE_LASH = "#332b60"
EYE_WHITE = "#fffdfb"
IRIS_DARK = "#5a341f"
IRIS = "#d9872b"
IRIS_LIGHT = "#ffd36b"
PUPIL = "#2c1920"
MOUTH_OUT = "#9a425d"
MOUTH_IN = "#6f2944"
TONGUE = "#ff8fa3"
CLOTH = "#343768"
CLOTH_DARK = "#24274f"
CLOTH_LIGHT = "#555ca8"
WHITE = "#faf8ff"
GOLD = "#f5c85a"
GOLD_LIGHT = "#ffe7a0"
BLUSH = "#ff8fa8"


def draw_base() -> Canvas:
    c = Canvas(SIZE, SIZE)
    c.background("#f7f1ff", "#dce8ff")

    # Soft background decoration
    for x, y, r, col, a in [
        (70, 88, 12, "#fff3bc", 0.8),
        (438, 120, 9, "#ffffff", 0.65),
        (428, 390, 14, "#fff3bc", 0.55),
        (92, 382, 8, "#ffffff", 0.65),
        (362, 58, 6, "#fff8d8", 0.8),
        (152, 48, 5, "#ffffff", 0.8),
    ]:
        c.sparkle(x, y, r, col, a)
    c.ellipse(256, 275, 232, 232, "#ffffff", 0.22, soft=True)

    # Back hair silhouette + long side tails
    c.ellipse(256, 255, 208, 238, OUTLINE)
    c.ellipse(256, 250, 199, 229, HAIR_DARK)
    c.ellipse(118, 382, 58, 142, OUTLINE, rot=0.11)
    c.ellipse(394, 382, 58, 142, OUTLINE, rot=-0.11)
    c.ellipse(122, 376, 48, 132, HAIR, rot=0.11)
    c.ellipse(390, 376, 48, 132, HAIR, rot=-0.11)
    # inner tail shading
    c.ellipse(138, 420, 25, 92, HAIR_LIGHT, 0.32, rot=0.08, soft=True)
    c.ellipse(374, 420, 25, 92, HAIR_LIGHT, 0.32, rot=-0.08, soft=True)
    # back hair sheen
    c.ellipse(170, 210, 62, 118, HAIR_LIGHT, 0.28, rot=-0.25, soft=True)
    c.ellipse(356, 262, 56, 104, HAIR_LIGHT, 0.18, rot=0.22, soft=True)

    # Shoulders / assistant outfit
    c.ellipse(256, 548, 196, 172, OUTLINE)
    c.ellipse(256, 545, 187, 163, CLOTH)
    # shoulder highlights
    c.ellipse(178, 468, 62, 58, CLOTH_LIGHT, 0.65, rot=-0.35, soft=True)
    c.ellipse(342, 470, 54, 54, CLOTH_LIGHT, 0.45, rot=0.35, soft=True)
    # White blouse / collar
    c.polygon([(195, 414), (256, 468), (317, 414), (334, 512), (178, 512)], OUTLINE)
    c.polygon([(201, 420), (256, 470), (311, 420), (323, 512), (189, 512)], WHITE)
    c.polygon([(215, 418), (256, 455), (297, 418), (286, 408), (256, 436), (226, 408)], CLOTH_LIGHT)
    # ribbon / gold star clasp at chest
    c.ellipse(256, 470, 20, 20, OUTLINE)
    c.ellipse(256, 470, 16, 16, GOLD)
    c.star(256, 470, 11, 4.8, GOLD_LIGHT)

    # Neck
    c.ellipse(256, 372, 48, 63, SKIN_OUTLINE)
    c.ellipse(256, 370, 42, 57, SKIN)
    c.ellipse(256, 397, 34, 19, SKIN_SHADOW, 0.7, soft=True)

    # Ears
    for cx, sign in ((141, -1), (371, 1)):
        c.ellipse(cx, 247, 26, 41, SKIN_OUTLINE, rot=sign * 0.1)
        c.ellipse(cx, 247, 20, 34, SKIN, rot=sign * 0.1)
        c.ellipse(cx + sign * 2, 250, 10, 20, "#f4b6ad", 0.8, rot=sign * 0.1, soft=True)

    # Face
    c.ellipse(256, 242, 119, 131, SKIN_OUTLINE)
    c.ellipse(256, 239, 113, 125, SKIN)
    # soft forehead/cheek shading
    c.ellipse(256, 355, 78, 42, SKIN_SHADOW, 0.28, soft=True)
    c.ellipse(206, 290, 44, 26, SKIN_LIGHT, 0.55, soft=True)
    c.ellipse(308, 286, 40, 22, SKIN_LIGHT, 0.4, soft=True)
    # chin highlight
    c.ellipse(256, 345, 26, 11, SKIN_LIGHT, 0.55, soft=True)

    # Hair fringe locks (soft curved locks with open-top outlines)
    locks = [
        (184, 92, 44, 114, 238, -8, HAIR_DARK),
        (216, 88, 42, 166, 250, -6, HAIR),
        (262, 86, 44, 286, 242, 5, HAIR_LIGHT),
        (306, 90, 42, 340, 248, 7, HAIR),
        (344, 98, 40, 382, 236, 8, HAIR_DARK),
        (144, 148, 32, 98, 342, -22, HAIR_DARK),
        (368, 148, 32, 414, 342, 22, HAIR_DARK),
    ]
    for top_x, top_y, half_w, tip_x, tip_y, bend, col in locks:
        tip = (tip_x, tip_y)
        height = tip_y - top_y
        left = c.bezier(
            (top_x - half_w, top_y),
            (top_x - half_w + bend, top_y + height * 0.42),
            (tip_x - half_w * 0.42, tip_y - height * 0.28),
            tip,
        )
        right = c.bezier(
            (top_x + half_w, top_y),
            (top_x + half_w + bend, top_y + height * 0.42),
            (tip_x + half_w * 0.42, tip_y - height * 0.28),
            tip,
        )
        top_arc = c.bezier(
            right[0],
            (top_x + half_w * 0.7, top_y - 18),
            (top_x - half_w * 0.7, top_y - 18),
            left[0],
            10,
        )
        fill_pts = left + list(reversed(right[1:])) + top_arc[1:-1]
        c.polygon(fill_pts, col)
        # Outline only the lower/outer part so roots blend into the crown.
        c.polyline(left[6:], 4.4, OUTLINE)
        c.polyline(right[6:], 4.4, OUTLINE)
        for point in (left[6], right[6]):
            c.ellipse(point[0], point[1], 4.8, 4.8, col)

    # top light sheen (soft, no hard rim)
    c.ellipse(224, 118, 136, 50, HAIR_LIGHT, 0.36, rot=-0.06, soft=True)
    c.ellipse(168, 158, 38, 54, HAIR_SHINE, 0.24, rot=-0.5, soft=True)
    # Fringe highlights
    c.capsule(208, 142, 182, 220, 5, HAIR_SHINE, 0.46)
    c.capsule(270, 136, 278, 216, 4.5, HAIR_SHINE, 0.40)
    c.capsule(320, 142, 326, 214, 4, HAIR_SHINE, 0.28)
    # side lock sheen
    c.capsule(130, 246, 114, 324, 4, HAIR_LIGHT, 0.34)
    c.capsule(380, 246, 398, 324, 4, HAIR_LIGHT, 0.24)

    # Ahoge
    ahoge = c.bezier((252, 94), (238, 58), (282, 44), (294, 82))
    c.polyline(ahoge, 12, OUTLINE)
    c.polyline(ahoge, 8, HAIR_LIGHT)

    # Star hair clip (left side)
    c.star(142, 182, 31, 14, GOLD, 1.0, outline=OUTLINE)
    c.star(142, 182, 22, 10, GOLD_LIGHT)
    c.ellipse(136, 175, 5, 4, "#ffffff", 0.85, soft=True)
    # small ribbon tail
    c.polygon([(156, 202), (194, 224), (180, 242), (154, 216)], OUTLINE)
    c.polygon([(158, 206), (186, 223), (176, 235), (157, 215)], "#8d7af0")

    # Subtle outline chin / nose
    c.ellipse(254, 287, 4, 2.5, "#d9968c", 0.8, soft=True)
    return c


def draw_blush(c: Canvas, strong: bool = False):
    alpha = 0.62 if strong else 0.36
    for cx in (180, 332):
        c.ellipse(cx, 294, 38, 20, BLUSH, alpha, soft=True)
    if strong:
        for cx in (170, 184, 198, 314, 328, 342):
            c.capsule(cx, 286, cx - 8, 300, 2.4, "#ff6f8f", 0.75)
        for cx in (176, 190, 204, 320, 334, 348):
            c.capsule(cx, 288, cx - 7, 299, 1.8, "#ffb3c3", 0.75)


def draw_brow(c: Canvas, side: int, mode: str, color: str = HAIR_DARK):
    cx = 212 if side < 0 else 300
    if mode == "neutral":
        pts = c.bezier((cx - 24, 206), (cx - 8, 199), (cx + 8, 199), (cx + 24, 205))
    elif mode == "happy":
        pts = c.bezier((cx - 25, 200), (cx - 10, 190), (cx + 10, 190), (cx + 25, 199))
    elif mode == "sad":
        inner = (cx + side * 24, 198)
        outer = (cx - side * 24, 214)
        pts = c.bezier(inner, (cx + side * 8, 199), (cx - side * 8, 205), outer)
    elif mode == "angry":
        inner = (cx + side * 25, 216)
        outer = (cx - side * 25, 196)
        pts = c.bezier(inner, (cx + side * 9, 207), (cx - side * 9, 201), outer)
    elif mode == "fear":
        pts = c.bezier((cx - 23, 194 + (8 if side < 0 else 0)), (cx - 8, 183), (cx + 8, 183), (cx + 23, 194 + (0 if side < 0 else 8)))
    elif mode == "surprised":
        pts = c.bezier((cx - 24, 190), (cx - 8, 180), (cx + 8, 180), (cx + 24, 190))
    elif mode == "shy":
        pts = c.bezier((cx - 25, 204), (cx - 8, 195), (cx + 8, 194), (cx + 25, 202))
    elif mode == "calm":
        pts = c.bezier((cx - 24, 205), (cx - 8, 201), (cx + 8, 201), (cx + 24, 205))
    elif mode == "thinking":
        if side > 0:
            pts = c.bezier((cx - 25, 192), (cx - 8, 180), (cx + 8, 180), (cx + 25, 188))
        else:
            pts = c.bezier((cx - 24, 204), (cx - 8, 199), (cx + 8, 199), (cx + 24, 204))
    else:
        pts = c.bezier((cx - 24, 204), (cx - 8, 199), (cx + 8, 199), (cx + 24, 204))
    c.polyline(pts, 5.0, EYE_LASH)


def draw_eye_open(
    c: Canvas,
    cx: int,
    side: int,
    *,
    width: float = 23,
    height: float = 28,
    look_x: float = 0,
    look_y: float = 0,
    pupil_scale: float = 1.0,
    droop: float = 0.0,
    lower_lid: bool = False,
    shine: bool = True,
    narrow: float = 0.0,
):
    # eye outline / lash
    c.ellipse(cx, 247, width + 5, height + 5, EYE_LASH)
    c.ellipse(cx, 247, width, height, EYE_WHITE)
    # slight shadow at top of sclera
    c.ellipse(cx, 247 - height * 0.55, width * 0.9, height * 0.32, "#d7d2ef", 0.55, soft=True)
    # iris layers
    ix = cx + look_x
    iy = 250 + look_y
    rx = 18.5
    ry = 23.5
    c.ellipse(ix, iy, rx, ry, IRIS_DARK)
    c.ellipse(ix, iy + 1, rx - 2.5, ry - 3, IRIS)
    c.ellipse(ix, iy + 5, rx - 5, ry - 9, IRIS_LIGHT, 0.92)
    c.ellipse(ix, iy + 1, 8.5 * pupil_scale, 13 * pupil_scale, PUPIL)
    if shine:
        c.ellipse(ix - 7, iy - 11, 7.2, 8.2, "#ffffff", 0.96)
        c.ellipse(ix + 8, iy + 10, 3.4, 3.6, "#ffffff", 0.78)
        c.ellipse(ix - 9, iy + 7, 2.2, 2.4, "#fff4c0", 0.8)
    # upper lid / lashes
    if droop:
        lid_y = 247 - height + 6 + droop
        pts = [
            (cx - width - 2, 247 - 8 + side * droop * 0.5),
            (cx, 247 - height + 2),
            (cx + width + 2, 247 - 8 - side * droop * 0.5),
        ]
    else:
        pts = c.bezier(
            (cx - width - 4, 246),
            (cx - width + 2, 247 - height - 3),
            (cx + width - 2, 247 - height - 3),
            (cx + width + 4, 246),
        )
    c.polyline(pts, 5.2, EYE_LASH)
    # outer lash flick
    outer = (cx - side * (width + 5), 243)
    flick = (cx - side * (width + 15), 236)
    c.capsule(outer[0], outer[1], flick[0], flick[1], 3.2, EYE_LASH)
    # lower lid hint
    if lower_lid:
        low = c.bezier(
            (cx - width + 2, 263),
            (cx - 6, 270),
            (cx + 6, 270),
            (cx + width - 2, 263),
        )
        c.polyline(low, 3.0, EYE_LASH, 0.85)
        c.polyline(low, 1.4, "#ffffff", 0.75)
    # narrow eyelid cover (angry)
    if narrow > 0:
        c.polygon(
            [
                (cx - width - 6, 218),
                (cx + width + 6, 218),
                (cx + width + 4, 236 + narrow * side * 0),
            ],
            EYE_LASH,
            0.0,
        )


def draw_eye_shut(c: Canvas, cx: int, side: int, style: str):
    if style == "happy_up":
        pts = c.bezier((cx - 28, 251), (cx - 15, 224), (cx + 15, 224), (cx + 28, 251))
        c.polyline(pts, 5.6, EYE_LASH)
        c.capsule(cx + side * 29, 248, cx + side * 39, 241, 3.4, EYE_LASH)
        c.capsule(cx - side * 20, 232, cx - side * 14, 226, 2.4, EYE_LASH)
    elif style == "calm_down":
        pts = c.bezier((cx - 27, 244), (cx - 14, 262), (cx + 14, 262), (cx + 27, 244))
        c.polyline(pts, 5.0, EYE_LASH)
        c.capsule(cx + side * 26, 247, cx + side * 36, 252, 3.0, EYE_LASH)


def draw_mouth(c: Canvas, style: str):
    cx = 256
    if style == "default":
        pts = c.bezier((cx - 17, 319), (cx - 6, 327), (cx + 6, 327), (cx + 17, 319))
        c.polyline(pts, 3.2, MOUTH_OUT)
        c.capsule(cx - 15, 317, cx - 18, 314, 2.0, MOUTH_OUT)
    elif style == "happy":
        c.ellipse(cx, 325, 24, 20, MOUTH_OUT)
        c.ellipse(cx, 322, 21, 17, MOUTH_IN)
        c.ellipse(cx, 333, 13, 8, TONGUE)
        c.ellipse(cx - 6, 313, 4.5, 3.0, "#ffffff", 0.9)
    elif style == "calm":
        pts = c.bezier((cx - 14, 321), (cx - 4, 327), (cx + 4, 327), (cx + 14, 321))
        c.polyline(pts, 2.8, MOUTH_OUT)
    elif style == "sad":
        pts = c.bezier((cx - 18, 327), (cx - 8, 316), (cx + 8, 316), (cx + 18, 327))
        c.polyline(pts, 3.2, MOUTH_OUT)
        c.capsule(cx - 4, 337, cx + 4, 337, 2.0, MOUTH_OUT, 0.7)
    elif style == "angry":
        pts = c.bezier((cx - 19, 329), (cx - 8, 315), (cx + 8, 315), (cx + 19, 329))
        c.polyline(pts, 3.5, MOUTH_OUT)
        c.capsule(cx - 24, 321, cx - 29, 316, 2.2, MOUTH_OUT)
        c.capsule(cx + 24, 321, cx + 29, 316, 2.2, MOUTH_OUT)
    elif style == "fear":
        c.ellipse(cx, 327, 14, 18, MOUTH_OUT, rot=-0.08)
        c.ellipse(cx, 328, 10, 14, MOUTH_IN, rot=-0.08)
        c.ellipse(cx - 4, 339, 3.5, 3, TONGUE, 0.8)
    elif style == "surprised":
        c.ellipse(cx, 328, 16, 22, MOUTH_OUT)
        c.ellipse(cx, 329, 12, 18, MOUTH_IN)
        c.ellipse(cx, 339, 6, 5, TONGUE, 0.85)
    elif style == "shy":
        pts = [(cx - 16, 324), (cx - 8, 319), (cx, 325), (cx + 8, 319), (cx + 16, 324)]
        c.polyline(pts, 2.9, MOUTH_OUT)
    elif style == "thinking":
        pts = [(cx - 12, 324), (cx - 3, 322), (cx + 6, 328), (cx + 15, 322)]
        c.polyline(pts, 3.0, MOUTH_OUT)


def expression_default(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c)
    draw_eye_open(c, 212, -1)
    draw_eye_open(c, 300, 1)
    draw_brow(c, -1, "neutral")
    draw_brow(c, 1, "neutral")
    draw_mouth(c, "default")
    c.sparkle(420, 180, 9, "#fff3bc", 0.75)
    return c


def expression_happy(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c, strong=True)
    draw_eye_shut(c, 212, -1, "happy_up")
    draw_eye_shut(c, 300, 1, "happy_up")
    draw_brow(c, -1, "happy")
    draw_brow(c, 1, "happy")
    draw_mouth(c, "happy")
    for x, y, r in [(88, 160, 15), (426, 154, 14), (438, 310, 9), (78, 312, 8)]:
        c.sparkle(x, y, r, "#fff2a8", 0.98)
    # little floating hearts
    for hx, hy, s in [(112, 116, 1.0), (404, 108, 0.8)]:
        c.ellipse(hx - 7 * s, hy - 4 * s, 9 * s, 9 * s, "#ff8bc0", 0.9)
        c.ellipse(hx + 7 * s, hy - 4 * s, 9 * s, 9 * s, "#ff8bc0", 0.9)
        c.polygon([(hx - 15 * s, hy), (hx + 15 * s, hy), (hx, hy + 20 * s)], "#ff8bc0", 0.9)
    return c


def expression_calm(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c)
    draw_eye_shut(c, 212, -1, "calm_down")
    draw_eye_shut(c, 300, 1, "calm_down")
    draw_brow(c, -1, "calm")
    draw_brow(c, 1, "calm")
    draw_mouth(c, "calm")
    # floating leaf/star calm accent
    c.sparkle(420, 196, 8, "#d8f7de", 0.9)
    c.ellipse(430, 236, 13, 6, "#a7e2b5", 0.82, rot=-0.6)
    c.ellipse(116, 246, 8, 4, "#bfe9c8", 0.75, rot=0.4)
    return c


def expression_sad(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c)
    draw_eye_open(c, 212, -1, height=31, look_y=3, droop=3, lower_lid=True, shine=True)
    draw_eye_open(c, 300, 1, height=31, look_y=3, droop=3, lower_lid=True, shine=True)
    draw_brow(c, -1, "sad")
    draw_brow(c, 1, "sad")
    draw_mouth(c, "sad")
    # tears
    for tx, ty, s in [(181, 279, 1.0), (331, 281, 0.9)]:
        c.ellipse(tx, ty, 9 * s, 12 * s, "#9fdcff", 0.88)
        c.ellipse(tx, ty - 12 * s, 6 * s, 6 * s, "#9fdcff", 0.88)
        c.ellipse(tx - 3 * s, ty - 3 * s, 2.6 * s, 4.2 * s, "#ffffff", 0.9)
    c.ellipse(164, 332, 8, 11, "#9fdcff", 0.8)
    c.ellipse(164, 343, 5, 5, "#9fdcff", 0.8)
    return c


def expression_angry(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c, strong=False)
    # narrowed eyes: open but upper lid lowered/slanted
    draw_eye_open(c, 212, -1, height=24, look_y=2, pupil_scale=0.86, shine=True)
    draw_eye_open(c, 300, 1, height=24, look_y=2, pupil_scale=0.86, shine=True)
    # remove top of eyes with skin-colored angled lids to create glare
    c.polygon([(182, 218), (245, 218), (238, 231), (188, 229)], SKIN, 0.96)
    c.polygon([(267, 218), (330, 218), (324, 229), (274, 231)], SKIN, 0.96)
    c.capsule(187, 229, 240, 223, 4.6, EYE_LASH)
    c.capsule(272, 223, 325, 229, 4.6, EYE_LASH)
    draw_brow(c, -1, "angry")
    draw_brow(c, 1, "angry")
    draw_mouth(c, "angry")
    # anger vein mark
    vx, vy = 390, 142
    for dx, dy in [(-14, -14), (14, -14), (-14, 14), (14, 14)]:
        c.capsule(vx, vy, vx + dx, vy + dy, 3.2, "#e2506b")
    c.capsule(vx - 10, vy - 8, vx - 16, vy - 14, 2.4, "#ff8a9d")
    return c


def expression_fear(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c)
    draw_eye_open(c, 212, -1, width=25, height=33, pupil_scale=0.58, look_y=-2, shine=True)
    draw_eye_open(c, 300, 1, width=25, height=33, pupil_scale=0.58, look_y=-2, shine=True)
    draw_brow(c, -1, "fear")
    draw_brow(c, 1, "fear")
    draw_mouth(c, "fear")
    # sweat drops on forehead/temple
    for sx, sy, s in [(386, 170, 1.0), (132, 188, 0.72), (404, 224, 0.6)]:
        c.ellipse(sx, sy, 10 * s, 15 * s, "#a9e0ff", 0.9)
        c.ellipse(sx, sy - 16 * s, 7 * s, 7 * s, "#a9e0ff", 0.9)
        c.ellipse(sx - 3 * s, sy - 4 * s, 2.8 * s, 4.4 * s, "#ffffff", 0.9)
    # stress lines
    for ox in (168, 344):
        c.capsule(ox, 152, ox + 4, 174, 2.4, "#7f78b8", 0.55)
    return c


def expression_surprised(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c)
    draw_eye_open(c, 212, -1, width=26, height=34, pupil_scale=0.5, look_y=0, shine=True)
    draw_eye_open(c, 300, 1, width=26, height=34, pupil_scale=0.5, look_y=0, shine=True)
    draw_brow(c, -1, "surprised")
    draw_brow(c, 1, "surprised")
    draw_mouth(c, "surprised")
    # surprise burst lines
    for ang in (-2.5, -2.0, -1.55, -1.1, -0.6):
        x1 = 390 + math.cos(ang) * 16
        y1 = 140 + math.sin(ang) * 16
        x2 = 390 + math.cos(ang) * 35
        y2 = 140 + math.sin(ang) * 35
        c.capsule(x1, y1, x2, y2, 4.0, "#f3b846", 0.95)
    c.sparkle(104, 142, 10, "#fff2a8", 0.9)
    return c


def expression_shy(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c, strong=True)
    # eyes looking away, slightly lowered lids
    draw_eye_open(c, 212, -1, height=25, look_x=-9, look_y=4, pupil_scale=0.95, shine=True)
    draw_eye_open(c, 300, 1, height=25, look_x=-9, look_y=4, pupil_scale=0.95, shine=True)
    # shy upper lids
    c.capsule(185, 236, 239, 229, 4.2, EYE_LASH, 0.95)
    c.capsule(273, 229, 327, 236, 4.2, EYE_LASH, 0.95)
    draw_brow(c, -1, "shy")
    draw_brow(c, 1, "shy")
    draw_mouth(c, "shy")
    # small hearts / steam
    c.sparkle(408, 216, 8, "#ffd0e2", 0.9)
    for hx, hy, s in [(122, 184, 0.7)]:
        c.ellipse(hx - 6 * s, hy - 3 * s, 8 * s, 8 * s, "#ff9cc7", 0.85)
        c.ellipse(hx + 6 * s, hy - 3 * s, 8 * s, 8 * s, "#ff9cc7", 0.85)
        c.polygon([(hx - 13 * s, hy), (hx + 13 * s, hy), (hx, hy + 18 * s)], "#ff9cc7", 0.85)
    return c


def expression_thinking(base: Canvas) -> Canvas:
    c = base.copy()
    draw_blush(c)
    # look up-right, one eye slightly wider
    draw_eye_open(c, 212, -1, height=27, look_x=8, look_y=-7, pupil_scale=0.95, shine=True)
    draw_eye_open(c, 300, 1, height=30, look_x=8, look_y=-7, pupil_scale=0.95, shine=True)
    draw_brow(c, -1, "thinking")
    draw_brow(c, 1, "thinking")
    draw_mouth(c, "thinking")
    # thought bubble dots
    for x, y, r in [(392, 196, 7), (412, 172, 10), (438, 146, 14)]:
        c.ellipse(x, y, r + 4, r + 4, OUTLINE, 0.9)
        c.ellipse(x, y, r, r, "#ffffff")
    # small question mark inside largest bubble? use capsule hook-ish
    c.polyline([(432, 139), (432, 132), (444, 132), (444, 141), (438, 146), (438, 151)], 2.4, "#6d63b5")
    c.ellipse(438, 157, 2.4, 2.4, "#6d63b5")
    return c


EXPRESSIONS = {
    "default": expression_default,
    "happy": expression_happy,
    "calm": expression_calm,
    "sad": expression_sad,
    "angry": expression_angry,
    "fear": expression_fear,
    "surprised": expression_surprised,
    "shy": expression_shy,
    "thinking": expression_thinking,
}


def main():
    out_dir = ROOT / "assets" / "roxy"
    out_dir.mkdir(parents=True, exist_ok=True)
    base = draw_base()
    pngs: dict[str, bytes] = {}
    for name, fn in EXPRESSIONS.items():
        canvas = fn(base)
        data = png_bytes(canvas)
        (out_dir / f"{name}.png").write_bytes(data)
        pngs[name] = data
        print(f"{name}.png {len(data)} bytes")
    # Avatar uses the neutral/friendly expression.
    avatar = pngs["default"]
    (out_dir / "avatar.png").write_bytes(avatar)

    # Base64 TS module so assets ship inside the app bundle.
    lines = [
        '// Generated by scripts/generate_roxy_assets.py. Do not edit by hand.',
        'export const ROXY_ASSET_FILES = {',
    ]
    for name in EXPRESSIONS:
        encoded = base64.b64encode(pngs[name]).decode("ascii")
        lines.append(f'  {json.dumps(name)}: {json.dumps(encoded)},')
    lines.append("};")
    lines.append('export const ROXY_AVATAR_BASE64 = ROXY_ASSET_FILES["default"];')
    lines.append("")
    lines.append("export function decodeRoxyAsset(raw: string): Uint8Array {")
    lines.append("  const binary = atob(raw);")
    lines.append("  const bytes = new Uint8Array(binary.length);")
    lines.append("  for (let index = 0; index < binary.length; index += 1) {")
    lines.append("    bytes[index] = binary.charCodeAt(index);")
    lines.append("  }")
    lines.append("  return bytes;")
    lines.append("}")
    (ROOT / "src" / "roxyAssets.ts").write_text("\n".join(lines))

    # 3x3 contact sheet for quick review.
    sheet = Canvas(512 * 3, 512 * 3)
    for i, name in enumerate(EXPRESSIONS):
        data = pngs[name]
        # decode our own PNGs is unnecessary: re-render via expression fn
        canvas = EXPRESSIONS[name](base)
        ox = (i % 3) * 512
        oy = (i // 3) * 512
        for y in range(512):
            src_row = canvas.px[y * 512 * 4 : (y + 1) * 512 * 4]
            dst = ((oy + y) * sheet.w + ox) * 4
            sheet.px[dst : dst + 512 * 4] = src_row
    (out_dir / "preview.png").write_bytes(png_bytes(sheet))


if __name__ == "__main__":
    main()
