"""「下一站・台灣」App 圖示：目的地圖釘＋台灣島（玉山紅點）、中央山脈稜線、日出與虛線路線。
用法：python3 make-icons.py <輸出資料夾> [舊圖示（預覽比較用）]
"""
import math
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops

OUT = sys.argv[1]
N = 2048  # 先畫大圖再縮小，邊緣比較平滑


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(len(a)))


def linear_gradient(size, c1, c2, angle_deg):
    """沿著角度方向的線性漸層（RGB）。"""
    w, h = size
    small = 256
    g = Image.new('RGB', (small, small))
    px = g.load()
    a = math.radians(angle_deg)
    dx, dy = math.cos(a), math.sin(a)
    lo = min(0 * dx + 0 * dy, dx * small, dy * small, dx * small + dy * small)
    hi = max(0 * dx + 0 * dy, dx * small, dy * small, dx * small + dy * small)
    for y in range(small):
        for x in range(small):
            t = ((x * dx + y * dy) - lo) / (hi - lo)
            px[x, y] = lerp(c1, c2, t)
    return g.resize((w, h), Image.BICUBIC)


def radial_alpha(size, cx, cy, r, strength):
    """中心亮、往外淡出的遮罩（L）。"""
    small = 256
    s = size / small
    m = Image.new('L', (small, small), 0)
    px = m.load()
    for y in range(small):
        for x in range(small):
            d = math.hypot(x * s - cx, y * s - cy) / r
            px[x, y] = int(max(0.0, 1 - d) ** 1.6 * 255 * strength)
    return m.resize((size, size), Image.BICUBIC)


def soft_shadow(mask, offset, blur, opacity):
    sh = Image.new('L', mask.size, 0)
    sh.paste(mask, offset)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    return sh.point(lambda v: int(v * opacity))


def paste_color(base, color, mask):
    layer = Image.new('RGBA', base.size, color + (255,))
    base.paste(layer, (0, 0), mask)


def paste_image(base, img, mask):
    base.paste(img.convert('RGBA'), (0, 0), mask)


def teardrop_mask(cx, cy, R, tip_ratio=1.85):
    """圖釘形狀：上方圓形＋下方尖端。"""
    m = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(m)
    d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=255)
    tip = (cx, cy + R * tip_ratio)
    dist = R * tip_ratio
    phi = math.acos(R / dist)
    down = math.pi / 2
    p1 = (cx + R * math.cos(down - phi), cy + R * math.sin(down - phi))
    p2 = (cx + R * math.cos(down + phi), cy + R * math.sin(down + phi))
    d.polygon([p1, tip, p2, (cx, cy)], fill=255)
    return m


def bezier(p0, p1, p2, p3, t):
    u = 1 - t
    return (u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
            u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1])


# 台灣本島輪廓（經度、緯度，順時針，從富貴角開始）；圖示用的簡化外形
TAIWAN = [
    (121.54, 25.30), (121.62, 25.27), (121.75, 25.15), (121.90, 25.12), (122.00, 25.01), (121.87, 24.85),
    (121.84, 24.60), (121.80, 24.40), (121.70, 24.18), (121.62, 23.98), (121.55, 23.74), (121.48, 23.42),
    (121.38, 23.12), (121.22, 22.86), (121.12, 22.72), (120.96, 22.46), (120.89, 22.25), (120.89, 21.97),
    (120.84, 21.90), (120.75, 21.94), (120.70, 22.06), (120.62, 22.30), (120.57, 22.37), (120.44, 22.48),
    (120.30, 22.58), (120.23, 22.72), (120.14, 22.95), (120.07, 23.12), (120.11, 23.40), (120.15, 23.62),
    (120.26, 23.86), (120.41, 24.10), (120.56, 24.32), (120.71, 24.60), (120.90, 24.85), (121.05, 25.04),
    (121.25, 25.12), (121.42, 25.18),
]
YUSHAN = (120.957, 23.470)


def chaikin(pts, n=3):
    """讓折線變圓滑（封閉多邊形）。"""
    for _ in range(n):
        out = []
        for a, b in zip(pts, pts[1:] + pts[:1]):
            out += [(0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1])]
        pts = out
    return pts


def taiwan_shape(cx, cy, height, tilt_deg=-8):
    """回傳台灣輪廓與玉山位置（畫布座標），以 (cx, cy) 為中心、高度 height。"""
    k = math.cos(math.radians(23.7))
    raw = [((lon - 120.95) * k, -(lat - 23.6)) for lon, lat in TAIWAN]
    ys = [p[1] for p in raw]
    s = height / (max(ys) - min(ys))
    a = math.radians(tilt_deg)
    mx = (max(p[0] for p in raw) + min(p[0] for p in raw)) / 2
    my = (max(ys) + min(ys)) / 2

    def T(x, y):
        x, y = (x - mx) * s, (y - my) * s
        return (cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a))
    outline = [T(*p) for p in chaikin(raw, 3)]
    ys_ = T((YUSHAN[0] - 120.95) * k, -(YUSHAN[1] - 23.6))
    return outline, ys_


def draw(scale):
    """scale：內容占畫布的比例（maskable 圖示要留更多邊）。"""
    o = N * (1 - scale) / 2

    def P(x, y):  # 以 1000 為單位的座標轉成畫布座標
        return (o + x / 1000 * N * scale, o + y / 1000 * N * scale)

    def L(v):
        return v / 1000 * N * scale

    # ---- 背景：深湖水綠 → 天空藍，左上角柔光，四周微暗 ----
    img = linear_gradient((N, N), (14, 116, 144), (8, 66, 92), 60).convert('RGBA')
    sky = linear_gradient((N, N), (56, 189, 248), (13, 148, 136), 70)
    img = Image.blend(img, sky.convert('RGBA'), 0.55)
    glow = radial_alpha(N, N * 0.22, N * 0.12, N * 0.9, 0.55)
    paste_color(img, (255, 255, 255), glow.point(lambda v: int(v * 0.45)))
    vign = radial_alpha(N, N * 0.5, N * 0.5, N * 0.78, 1.0)
    vign = ImageChops.invert(vign).point(lambda v: int(v * 0.28))
    paste_color(img, (3, 30, 45), vign)

    # ---- 中央山脈：底部兩層稜線 ----
    for color, alpha, peaks in (((10, 84, 96), 0.55, [(0, 820), (120, 700), (230, 760), (360, 610), (470, 690), (600, 560), (720, 650), (840, 600), (1000, 700)]),
                                ((6, 58, 72), 0.75, [(0, 900), (150, 800), (290, 850), (420, 760), (560, 830), (700, 740), (850, 810), (1000, 770)])):
        ridge = Image.new('L', (N, N), 0)
        ImageDraw.Draw(ridge).polygon([P(*q) for q in peaks] + [P(1000, 1100), P(0, 1100)], fill=255)
        paste_color(img, color, ridge.filter(ImageFilter.GaussianBlur(L(3))).point(lambda v: int(v * alpha)))

    # ---- 日出：右上角的太陽與光暈 ----
    sx, sy = P(800, 215)
    sr = L(95)
    halo = Image.new('L', (N, N), 0)
    ImageDraw.Draw(halo).ellipse([sx - sr * 2.1, sy - sr * 2.1, sx + sr * 2.1, sy + sr * 2.1], fill=255)
    paste_color(img, (255, 214, 140), halo.filter(ImageFilter.GaussianBlur(L(60))).point(lambda v: int(v * 0.45)))
    sun = Image.new('L', (N, N), 0)
    ImageDraw.Draw(sun).ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=255)
    paste_image(img, linear_gradient((N, N), (255, 236, 170), (255, 170, 80), 90), sun)

    # ---- 虛線路線：從左下沿著山繞到圖釘 ----
    p0, p1, p2, p3 = P(110, 640), P(60, 330), P(260, 190), P(420, 260)
    pts = [bezier(p0, p1, p2, p3, i / 300) for i in range(301)]
    trail = Image.new('L', (N, N), 0)
    td = ImageDraw.Draw(trail)
    seg, gap, w = L(50), L(34), L(20)
    acc, on, start = 0.0, True, pts[0]
    for a_, b_ in zip(pts, pts[1:]):
        acc += math.dist(a_, b_)
        if on and acc >= seg:
            td.line([start, b_], fill=255, width=int(w))
            for q in (start, b_):
                td.ellipse([q[0] - w / 2, q[1] - w / 2, q[0] + w / 2, q[1] + w / 2], fill=255)
            on, acc = False, 0.0
        elif not on and acc >= gap:
            on, acc, start = True, 0.0, b_
    paste_color(img, (255, 255, 255), trail.point(lambda v: int(v * 0.8)))

    # ---- 目的地圖釘 ----
    cx, cy = P(520, 450)
    R = L(245)
    pin = teardrop_mask(cx, cy, R)
    img.alpha_composite(Image.merge('RGBA', (*[Image.new('L', (N, N), 0)] * 3,
                                              soft_shadow(pin, (int(L(18)), int(L(30))), L(28), 0.45))))
    pin_fill = linear_gradient((N, N), (255, 196, 87), (244, 93, 72), 95)  # 金黃 → 珊瑚紅
    paste_image(img, pin_fill, pin)
    # 圖釘左上的光澤
    shine = Image.new('L', (N, N), 0)
    ImageDraw.Draw(shine).ellipse([cx - R * 0.95, cy - R * 1.05, cx + R * 0.35, cy + R * 0.1], fill=255)
    shine = ImageChops.multiply(shine.filter(ImageFilter.GaussianBlur(L(30))), pin).point(lambda v: int(v * 0.32))
    paste_color(img, (255, 255, 255), shine)
    # 圖釘右下的暗面
    shade = Image.new('L', (N, N), 0)
    ImageDraw.Draw(shade).ellipse([cx - R * 0.1, cy - R * 0.2, cx + R * 1.4, cy + R * 2.2], fill=255)
    shade = ImageChops.multiply(shade.filter(ImageFilter.GaussianBlur(L(40))), pin).point(lambda v: int(v * 0.22))
    paste_color(img, (120, 20, 30), shade)

    # 白色圓盤＋地球
    r = R * 0.68
    disc = Image.new('L', (N, N), 0)
    ImageDraw.Draw(disc).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    img.alpha_composite(Image.merge('RGBA', (*[Image.new('L', (N, N), 0)] * 3,
                                              soft_shadow(disc, (0, int(L(6))), L(10), 0.35))))
    paste_color(img, (255, 255, 255), disc)
    # 台灣島：綠色漸層，玉山位置一個紅點
    outline, peak = taiwan_shape(cx, cy + r * 0.02, r * 1.72, tilt_deg=-12)
    isle = Image.new('L', (N, N), 0)
    ImageDraw.Draw(isle).polygon(outline, fill=255)
    paste_image(img, linear_gradient((N, N), (52, 199, 120), (10, 125, 110), 75), isle)
    rx, ry = peak
    dot = r * 0.085
    d = ImageDraw.Draw(img)
    d.ellipse([rx - dot * 1.45, ry - dot * 1.45, rx + dot * 1.45, ry + dot * 1.45], fill=(255, 255, 255, 255))
    d.ellipse([rx - dot, ry - dot, rx + dot, ry + dot], fill=(232, 62, 62, 255))

    # ---- 兩顆小星光 ----
    for (sx2, sy2), sr2 in ((P(170, 170), L(24)), (P(905, 520), L(17))):
        star = Image.new('L', (N, N), 0)
        ImageDraw.Draw(star).polygon([(sx2, sy2 - sr2), (sx2 + sr2 * 0.22, sy2 - sr2 * 0.22), (sx2 + sr2, sy2), (sx2 + sr2 * 0.22, sy2 + sr2 * 0.22),
                    (sx2, sy2 + sr2), (sx2 - sr2 * 0.22, sy2 + sr2 * 0.22), (sx2 - sr2, sy2), (sx2 - sr2 * 0.22, sy2 - sr2 * 0.22)], fill=255)
        paste_color(img, (255, 255, 255), star.point(lambda v: int(v * 0.9)))
    return img


def rounded(img, radius_ratio=0.225):
    m = Image.new('L', img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, img.size[0] - 1, img.size[1] - 1], radius=int(img.size[0] * radius_ratio), fill=255)
    out = img.copy()
    out.putalpha(m)
    return out


full = draw(0.92)          # 一般圖示
mask = draw(0.74)          # maskable：內容縮到安全範圍內
anyicon = rounded(full)

for name, im, size in [('icon-512.png', anyicon, 512), ('icon-192.png', anyicon, 192), ('favicon-64.png', anyicon, 64),
                       ('icon-maskable-512.png', mask.convert('RGB'), 512), ('apple-touch-icon.png', full.convert('RGB'), 180)]:
    im.resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}', optimize=True)

# 預覽：淺色、深色桌布上的各種尺寸與遮罩
sheet = Image.new('RGB', (1400, 620), (236, 239, 242))
dark = Image.new('RGB', (700, 300), (28, 30, 34))
sheet.paste(dark, (700, 320))
big = anyicon.resize((280, 280), Image.LANCZOS)
sheet.paste(big, (30, 20), big)
circle = Image.new('L', (280, 280), 0)
ImageDraw.Draw(circle).ellipse([0, 0, 279, 279], fill=255)
sheet.paste(mask.convert('RGB').resize((280, 280), Image.LANCZOS), (340, 20), circle)
sq = full.convert('RGB').resize((180, 180), Image.LANCZOS)
sheet.paste(sq, (650, 70))
for i, sz in enumerate((120, 64, 40)):
    ic = anyicon.resize((sz, sz), Image.LANCZOS)
    sheet.paste(ic, (880 + i * 150, 110 + (120 - sz) // 2), ic)
    sheet.paste(ic, (760 + i * 150, 360 + (120 - sz) // 2), ic)
old = Image.open(sys.argv[2]).convert('RGBA').resize((180, 180), Image.LANCZOS) if len(sys.argv) > 2 else None
if old:
    sheet.paste(old, (60, 380), old)
sheet.save(f'{OUT}/preview.png')
