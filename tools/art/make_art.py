# -*- coding: utf-8 -*-
"""《最后一道墙》D 组美术素材生成器。

统一风格：暗色奇幻 / 像素风 / 厚描边 / 低饱和，128×128 逻辑像素，最近邻放大 4 倍到 512×512。
刻意不画任何文字：费用、名称、数值全部由 DOM/CSS 叠上去（见 assets/README.md）。
"""
import math
import os
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets")
LOGICAL = 128
SCALE = 4
SIZE = LOGICAL * SCALE

# ---------------------------------------------------------------- 调色板
INK = (18, 16, 26)
INK_SOFT = (30, 28, 42)
STONE_D = (58, 58, 74)
STONE = (92, 92, 110)
STONE_L = (126, 126, 148)
STONE_LL = (162, 162, 184)
IRON_D = (46, 46, 58)
IRON = (74, 74, 90)
GOLD = (214, 178, 106)
GOLD_L = (238, 210, 148)

ARROW = (110, 231, 183)
CANNON = (252, 165, 165)
ICE = (147, 197, 253)
GRUNT = (250, 204, 21)
RUNNER = (251, 146, 60)
BRUTE = (167, 139, 250)

SKY_TOP = (26, 24, 44)
SKY_BOT = (58, 52, 76)
FAR_HILL = (40, 38, 56)
NEAR_HILL = (32, 30, 46)
GROUND = (46, 44, 60)
GROUND_L = (62, 60, 78)


def a(c, alpha=255):
    return (c[0], c[1], c[2], alpha)


def mul(c, f):
    """明暗调节。"""
    return tuple(max(0, min(255, int(v * f))) for v in c[:3])


def desat(c, amount):
    """向灰靠拢，压低饱和度。"""
    g = int(0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2])
    return tuple(int(v + (g - v) * amount) for v in c[:3])


def blend(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))


def sprite():
    img = Image.new("RGBA", (LOGICAL, LOGICAL), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def thick_outline(img, px=4, color=INK):
    """按 alpha 膨胀统一加厚描边——全组素材共用，保证风格一致。"""
    alpha = img.split()[3]
    grown = alpha.filter(ImageFilter.MaxFilter(px * 2 + 1))
    base = Image.new("RGBA", img.size, a(color))
    base.putalpha(grown)
    base.alpha_composite(img)
    return base


def rim_light(img, color=(255, 255, 255, 70), dx=-1, dy=-1):
    """左上缘补一道冷光，让像素轮廓不糊。"""
    alpha = img.split()[3]
    shifted = ImageChops.offset(alpha, dx, dy)
    diff = ImageChops.subtract(alpha, shifted)
    rim = Image.new("RGBA", img.size, a(mul(color, 1.0), color[3]))
    rim.putalpha(diff.point(lambda v: min(color[3], v)))
    out = img.copy()
    out.alpha_composite(rim)
    return out


def vgrad(d, box, top, bottom, dither=0.0, seed=0):
    x0, y0, x1, y1 = box
    rnd = random.Random(seed)
    h = max(1, y1 - y0)
    for y in range(y0, y1):
        t = (y - y0) / h
        c = blend(top, bottom, t)
        if dither > 0 and rnd.random() < dither:
            c = mul(c, rnd.choice([0.92, 1.08]))
        d.line([(x0, y), (x1 - 1, y)], fill=a(c))


# ---------------------------------------------------------------- 塔的零件
def stone_plate(d, cx, y, w=54, tone=1.0):
    """塔基石台：投影 + 台身 + 台面。"""
    d.ellipse([cx - w / 2 - 2, y + 2, cx + w / 2 + 2, y + 14], fill=a(mul(INK_SOFT, 0.9)))
    d.ellipse([cx - w / 2, y, cx + w / 2, y + 12], fill=a(mul(STONE_D, tone)))
    d.ellipse([cx - w / 2, y - 4, cx + w / 2, y + 6], fill=a(mul(STONE, tone)))
    d.ellipse([cx - w / 2 + 4, y - 6, cx + w / 2 - 4, y + 2], fill=a(mul(STONE_L, tone)))


def merlons(d, cx, y, w, h=5, n=3):
    step = w / n
    for i in range(n):
        x = cx - w / 2 + i * step + 1
        d.rectangle([x, y - h, x + step - 2, y], fill=a(STONE_L))


def windows(d, cx, y, count=2, gap=10, color=ARROW, lit=True):
    for i in range(count):
        x = cx - (count - 1) * gap / 2 + i * gap
        d.rectangle([x - 2, y, x + 2, y + 8], fill=a(mul(INK, 1.2)))
        if lit:
            d.rectangle([x - 1, y + 1, x + 1, y + 6], fill=a(desat(color, 0.15)))


def tower_body(d, cx, bottom, top, w_bottom, w_top, tone=1.0):
    d.polygon(
        [(cx - w_bottom / 2, bottom), (cx + w_bottom / 2, bottom),
         (cx + w_top / 2, top), (cx - w_top / 2, top)],
        fill=a(mul(STONE, tone)),
    )
    # 右侧受光面
    d.polygon(
        [(cx + w_bottom / 2 - 7, bottom), (cx + w_bottom / 2, bottom),
         (cx + w_top / 2, top), (cx + w_top / 2 - 5, top)],
        fill=a(mul(STONE_D, tone * 1.05)),
    )
    # 左侧高光
    d.polygon(
        [(cx - w_bottom / 2 + 2, bottom - 2), (cx - w_bottom / 2 + 6, bottom - 2),
         (cx - w_top / 2 + 4, top + 2), (cx - w_top / 2 + 1, top + 2)],
        fill=a(mul(STONE_LL, tone)),
    )
    # 砖缝
    for i in range(3):
        yy = top + 8 + i * 12
        if yy < bottom - 4:
            d.line([(cx - w_top / 2 + 3, yy), (cx + w_top / 2 - 3, yy)], fill=a(mul(STONE_D, 1.1)))


def glow(d, cx, cy, r, color, steps=4):
    for i in range(steps, 0, -1):
        rr = r * i / steps
        alpha = int(46 * (1 - (i - 1) / steps))
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=a(desat(color, 0.1), alpha))


# ---------------------------------------------------------------- 塔
def tower_arrow():
    img, d = sprite()
    cx, base_y = 64, 106
    stone_plate(d, cx, base_y)
    tower_body(d, cx, base_y, 56, 40, 26)
    merlons(d, cx, 56, 34, h=6, n=3)
    windows(d, cx, 74, count=2, gap=11, color=ARROW)
    # 塔顶箭矢：弓臂 + 箭
    d.line([(cx - 12, 44), (cx + 12, 44)], fill=a(mul(STONE_LL, 1.0)), width=3)
    d.arc([cx - 16, 30, cx + 16, 52], 200, 340, fill=a(desat(ARROW, 0.35)), width=3)
    d.line([(cx - 2, 52), (cx, 34)], fill=a(mul(STONE_LL, 1.1)), width=2)
    d.polygon([(cx, 26), (cx - 4, 34), (cx + 4, 34)], fill=a(desat(ARROW, 0.05)))
    d.line([(cx - 5, 44), (cx + 5, 44)], fill=a(GOLD_L), width=1)
    glow(d, cx, 40, 22, ARROW)
    # 旗
    d.line([(cx + 15, 54), (cx + 15, 30)], fill=a(IRON_D), width=2)
    d.polygon([(cx + 15, 30), (cx + 29, 35), (cx + 15, 41)], fill=a(desat(ARROW, 0.45)))
    return thick_outline(img)


def tower_cannon():
    img, d = sprite()
    cx, base_y = 64, 106
    stone_plate(d, cx, base_y, w=58)
    tower_body(d, cx, base_y, 60, 46, 34, tone=0.95)
    # 城垛
    merlons(d, cx, 60, 40, h=5, n=4)
    # 炮身：向右上方的粗炮管
    d.rounded_rectangle([cx - 20, 38, cx + 12, 58], radius=4, fill=a(IRON))
    d.rounded_rectangle([cx - 16, 34, cx + 10, 52], radius=4, fill=a(mul(IRON, 1.15)))
    d.rounded_rectangle([cx + 6, 32, cx + 34, 48], radius=4, fill=a(mul(IRON, 0.92)))
    d.ellipse([cx + 26, 30, cx + 40, 50], fill=a(mul(IRON_D, 1.1)))
    d.ellipse([cx + 29, 34, cx + 37, 46], fill=a(mul(INK, 1.5)))
    d.ellipse([cx + 30, 36, cx + 35, 43], fill=a(desat(CANNON, 0.1), 200))
    # 铆钉
    for x in (cx - 12, cx - 2, cx + 8):
        d.ellipse([x - 1, 41, x + 1, 43], fill=a(GOLD))
    windows(d, cx, 70, count=2, gap=12, color=CANNON)
    glow(d, cx + 33, 41, 16, CANNON)
    glow(d, cx, 44, 20, CANNON)
    return thick_outline(img)


def tower_ice():
    img, d = sprite()
    cx, base_y = 64, 106
    stone_plate(d, cx, base_y, w=48)
    tower_body(d, cx, base_y, 56, 34, 22, tone=0.92)
    # 冰晶顶
    d.polygon([(cx, 18), (cx + 12, 40), (cx, 60), (cx - 12, 40)], fill=a(desat(ICE, 0.2)))
    d.polygon([(cx, 24), (cx + 7, 40), (cx, 54), (cx - 7, 40)], fill=a(mul(desat(ICE, 0.05), 1.12)))
    d.polygon([(cx, 24), (cx + 7, 40), (cx, 40)], fill=a(mul(ICE, 1.05)))
    # 侧边碎晶
    d.polygon([(cx - 18, 52), (cx - 8, 40), (cx - 6, 56)], fill=a(desat(ICE, 0.25)))
    d.polygon([(cx + 18, 50), (cx + 9, 39), (cx + 6, 55)], fill=a(desat(ICE, 0.25)))
    windows(d, cx, 74, count=2, gap=10, color=ICE)
    # 霜点
    rnd = random.Random(7)
    for _ in range(16):
        x = rnd.randint(cx - 24, cx + 24)
        y = rnd.randint(60, 100)
        d.point((x, y), fill=a(ICE, 150))
    glow(d, cx, 40, 26, ICE)
    return thick_outline(img)


# ---------------------------------------------------------------- 敌人
def enemy_grunt():
    img, d = sprite()
    cx, base_y = 64, 108
    d.ellipse([cx - 14, base_y - 4, cx + 14, base_y + 4], fill=a(mul(INK_SOFT, 0.8)))
    # 腿
    d.rectangle([cx - 10, base_y - 18, cx - 3, base_y - 2], fill=a(mul(desat(GRUNT, 0.55), 0.5)))
    d.rectangle([cx + 2, base_y - 18, cx + 9, base_y - 2], fill=a(mul(desat(GRUNT, 0.55), 0.45)))
    # 身体
    d.ellipse([cx - 16, 52, cx + 16, 94], fill=a(mul(desat(GRUNT, 0.62), 0.55)))
    d.ellipse([cx - 12, 58, cx + 12, 88], fill=a(mul(desat(GRUNT, 0.6), 0.72)))
    # 胸甲
    d.rounded_rectangle([cx - 11, 62, cx + 11, 80], radius=4, fill=a(desat(GRUNT, 0.35)))
    d.line([(cx, 62), (cx, 80)], fill=a(mul(INK, 1.4)))
    # 头盔
    d.ellipse([cx - 12, 38, cx + 12, 62], fill=a(mul(desat(GRUNT, 0.5), 0.6)))
    d.rectangle([cx - 12, 50, cx + 12, 56], fill=a(mul(INK, 1.35)))
    d.ellipse([cx - 8, 44, cx - 3, 49], fill=a(GRUNT))
    d.ellipse([cx + 2, 44, cx + 7, 49], fill=a(GRUNT))
    # 短矛
    d.line([(cx + 16, 44), (cx + 30, 92)], fill=a(mul(desat(GRUNT, 0.7), 0.6)), width=2)
    d.polygon([(cx + 30, 92), (cx + 25, 84), (cx + 33, 84)], fill=a(STONE_LL))
    glow(d, cx - 5, 46, 9, GRUNT)
    return thick_outline(img)


def enemy_runner():
    img, d = sprite()
    cx, base_y = 60, 108
    d.ellipse([cx - 14, base_y - 4, cx + 16, base_y + 4], fill=a(mul(INK_SOFT, 0.8)))
    # 大步姿势的腿
    d.polygon([(cx - 6, base_y - 26), (cx + 2, base_y - 24), (cx - 14, base_y - 2), (cx - 20, base_y - 6)],
              fill=a(mul(desat(RUNNER, 0.55), 0.5)))
    d.polygon([(cx + 2, base_y - 26), (cx + 10, base_y - 24), (cx + 20, base_y - 4), (cx + 12, base_y - 2)],
              fill=a(mul(desat(RUNNER, 0.55), 0.42)))
    # 前倾的躯干
    d.polygon([(cx - 12, 84), (cx + 10, 60), (cx + 18, 68), (cx - 2, 92)], fill=a(mul(desat(RUNNER, 0.6), 0.5)))
    d.polygon([(cx - 6, 82), (cx + 10, 64), (cx + 14, 69), (cx, 86)], fill=a(desat(RUNNER, 0.4)))
    # 头
    d.ellipse([cx + 8, 40, cx + 28, 60], fill=a(mul(desat(RUNNER, 0.5), 0.55)))
    d.ellipse([cx + 14, 45, cx + 19, 50], fill=a(RUNNER))
    d.ellipse([cx + 21, 45, cx + 26, 50], fill=a(RUNNER))
    # 飘带
    d.polygon([(cx - 8, 80), (cx - 34, 66), (cx - 30, 74), (cx - 8, 88)], fill=a(desat(RUNNER, 0.3)))
    d.polygon([(cx - 8, 88), (cx - 30, 84), (cx - 26, 90), (cx - 8, 94)], fill=a(mul(desat(RUNNER, 0.3), 0.8)))
    # 匕首
    d.line([(cx + 16, 66), (cx + 30, 62)], fill=a(STONE_LL), width=2)
    glow(d, cx + 18, 48, 10, RUNNER)
    return thick_outline(img)


def enemy_brute():
    img, d = sprite()
    cx, base_y = 64, 110
    d.ellipse([cx - 22, base_y - 6, cx + 22, base_y + 6], fill=a(mul(INK_SOFT, 0.8)))
    # 粗腿
    d.rounded_rectangle([cx - 18, base_y - 26, cx - 4, base_y - 2], radius=3, fill=a(mul(desat(BRUTE, 0.6), 0.42)))
    d.rounded_rectangle([cx + 4, base_y - 26, cx + 18, base_y - 2], radius=3, fill=a(mul(desat(BRUTE, 0.6), 0.36)))
    # 躯干
    d.rounded_rectangle([cx - 20, 50, cx + 20, 88], radius=8, fill=a(mul(desat(BRUTE, 0.62), 0.44)))
    # 肩甲
    d.ellipse([cx - 30, 48, cx - 8, 68], fill=a(desat(BRUTE, 0.35)))
    d.ellipse([cx + 8, 48, cx + 30, 68], fill=a(desat(BRUTE, 0.35)))
    d.ellipse([cx - 26, 52, cx - 12, 64], fill=a(mul(desat(BRUTE, 0.15), 1.05)))
    d.ellipse([cx + 12, 52, cx + 26, 64], fill=a(mul(desat(BRUTE, 0.15), 1.05)))
    # 胸甲纹
    d.polygon([(cx, 58), (cx + 12, 68), (cx, 82), (cx - 12, 68)], fill=a(mul(desat(BRUTE, 0.4), 0.65)))
    d.polygon([(cx, 62), (cx + 7, 68), (cx, 77), (cx - 7, 68)], fill=a(mul(BRUTE, 0.95)))
    # 小头
    d.ellipse([cx - 8, 38, cx + 8, 54], fill=a(mul(desat(BRUTE, 0.55), 0.5)))
    d.rectangle([cx - 8, 46, cx + 8, 51], fill=a(mul(INK, 1.3)))
    d.ellipse([cx - 5, 41, cx - 1, 45], fill=a(BRUTE))
    d.ellipse([cx + 1, 41, cx + 5, 45], fill=a(BRUTE))
    # 拳头
    d.ellipse([cx - 36, 70, cx - 20, 86], fill=a(mul(desat(BRUTE, 0.5), 0.4)))
    d.ellipse([cx + 20, 70, cx + 36, 86], fill=a(mul(desat(BRUTE, 0.5), 0.34)))
    glow(d, cx, 68, 16, BRUTE)
    return thick_outline(img)


# ---------------------------------------------------------------- 卡面
CARD_BG_TOP = (44, 46, 66)
CARD_BG_BOT = (24, 25, 38)


def card_frame(accent):
    img = Image.new("RGBA", (LOGICAL, LOGICAL), a(INK, 255))
    d = ImageDraw.Draw(img)
    # 外框
    d.rectangle([4, 4, LOGICAL - 5, LOGICAL - 5], outline=a(mul(accent, 0.55)), width=2)
    d.rectangle([8, 8, LOGICAL - 9, LOGICAL - 9], outline=a(mul(STONE_D, 1.0)), width=2)
    # 插画区
    vgrad(d, (11, 11, LOGICAL - 11, LOGICAL - 11), CARD_BG_TOP, CARD_BG_BOT, dither=0.06, seed=hash(accent) % 97)
    # 四角铆钉
    for (x, y) in ((12, 12), (LOGICAL - 12, 12), (12, LOGICAL - 12), (LOGICAL - 12, LOGICAL - 12)):
        d.ellipse([x - 3, y - 3, x + 3, y + 3], fill=a(GOLD))
        d.ellipse([x - 1, y - 1, x + 1, y + 1], fill=a(GOLD_L))
    return img, d


def card_ground(d, y=104, w=84, cx=64):
    d.ellipse([cx - w / 2, y - 4, cx + w / 2, y + 8], fill=a(mul(INK, 1.9)))
    d.rectangle([cx - w / 2, y - 2, cx + w / 2, y + 2], fill=a(GROUND))


def card_badge(d, cx, cy, r, color):
    glow(d, cx, cy, r + 18, color)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=a(mul(color, 0.4)))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=a(color), width=3)


def card_arrow_tower():
    img, d = card_frame(ARROW)
    card_ground(d, y=100, w=86)
    small_tower(d, 64, 100, 62, ARROW, kind="arrow")
    return thick_outline(img, px=1, color=INK)


def card_cannon_tower():
    img, d = card_frame(CANNON)
    card_ground(d, y=100, w=86)
    small_tower(d, 64, 100, 58, CANNON, kind="cannon")
    return thick_outline(img, px=1, color=INK)


def card_ice_tower():
    img, d = card_frame(ICE)
    card_ground(d, y=100, w=86)
    small_tower(d, 64, 100, 60, ICE, kind="ice")
    return thick_outline(img, px=1, color=INK)


def small_tower(d, cx, base_y, top, accent, kind="arrow"):
    d.ellipse([cx - 26, base_y - 4, cx + 26, base_y + 6], fill=a(STONE_D))
    d.ellipse([cx - 26, base_y - 8, cx + 26, base_y + 2], fill=a(STONE))
    tower_body(d, cx, base_y - 4, top, 34, 22)
    merlons(d, cx, top, 30, h=5, n=3)
    windows(d, cx, top + 10, count=2, gap=9, color=accent)
    if kind == "arrow":
        d.line([(cx - 10, top - 8), (cx + 10, top - 8)], fill=a(mul(STONE_LL, 1.05)), width=2)
        d.arc([cx - 14, top - 22, cx + 14, top - 2], 200, 340, fill=a(desat(ARROW, 0.4)), width=2)
        d.line([(cx, top - 26), (cx, top - 8)], fill=a(STONE_LL), width=2)
        d.polygon([(cx, top - 32), (cx - 4, top - 24), (cx + 4, top - 24)], fill=a(ARROW))
        glow(d, cx, top - 16, 18, ARROW)
    elif kind == "cannon":
        d.rounded_rectangle([cx - 14, top - 14, cx + 16, top - 2], radius=3, fill=a(IRON))
        d.ellipse([cx + 10, top - 16, cx + 22, top], fill=a(mul(IRON_D, 1.1)))
        d.ellipse([cx + 15, top - 12, cx + 20, top - 4], fill=a(desat(CANNON, 0.1), 210))
        glow(d, cx + 12, top - 8, 16, CANNON)
    else:
        d.polygon([(cx, top - 34), (cx + 11, top - 14), (cx, top - 2), (cx - 11, top - 14)],
                  fill=a(desat(ICE, 0.18)))
        d.polygon([(cx, top - 28), (cx + 6, top - 14), (cx, top - 6), (cx - 6, top - 14)],
                  fill=a(mul(ICE, 1.05)))
        glow(d, cx, top - 16, 20, ICE)


def card_repair_wall():
    img, d = card_frame(ARROW)
    # 城墙砖块
    d.rectangle([18, 44, 110, 100], fill=a(mul(STONE, 0.9)))
    for row in range(5):
        y = 46 + row * 11
        d.line([(18, y), (110, y)], fill=a(mul(STONE_D, 1.1)), width=1)
        offset = 0 if row % 2 == 0 else 12
        for x in range(20 + offset, 110, 24):
            d.line([(x, y), (x, y + 11)], fill=a(mul(STONE_D, 1.1)), width=1)
    # 裂痕
    d.line([(70, 46), (64, 60), (72, 70), (66, 84)], fill=a(mul(INK, 1.4)), width=2)
    # 锤子
    d.line([(38, 40), (76, 78)], fill=a(mul(desat(ARROW, 0.75), 0.55)), width=4)
    d.rounded_rectangle([26, 26, 58, 44], radius=2, fill=a(mul(IRON, 1.1)))
    d.rounded_rectangle([30, 30, 54, 40], radius=2, fill=a(mul(IRON, 1.25)))
    # 修补光点
    for (x, y) in ((84, 56), (92, 70), (78, 88)):
        d.ellipse([x - 3, y - 3, x + 3, y + 3], fill=a(desat(ARROW, 0.1)))
        d.ellipse([x - 1, y - 1, x + 1, y + 1], fill=a((255, 255, 255)))
    glow(d, 86, 66, 26, ARROW)
    return thick_outline(img, px=1, color=INK)


def card_rally():
    img, d = card_frame(GOLD)
    # 向上箭头（征召）
    for i, y in enumerate((88, 66)):
        d.polygon([(64, y - 22), (94, y), (82, y), (82, y + 8), (46, y + 8), (46, y), (34, y)],
                  fill=a(mul(GOLD, 0.9 - i * 0.1)))
    glow(d, 64, 74, 30, GOLD)
    # 两侧金币
    for (x, y) in ((30, 96), (98, 96)):
        d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=a(mul(GOLD, 0.85)))
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=a(GOLD_L))
    return thick_outline(img, px=1, color=INK)


def card_haste():
    img, d = card_frame(ARROW)
    cx, cy = 64, 62
    # 钟面
    d.ellipse([cx - 26, cy - 26, cx + 26, cy + 26], fill=a(mul(STONE, 0.8)))
    d.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill=a(mul(INK, 1.6)))
    d.ellipse([cx - 18, cy - 18, cx + 18, cy + 18], outline=a(mul(STONE_L, 0.9)), width=2)
    for i in range(12):
        ang = i * math.pi / 6
        r1, r2 = 14, 17
        d.line([(cx + math.cos(ang) * r1, cy + math.sin(ang) * r1),
                (cx + math.cos(ang) * r2, cy + math.sin(ang) * r2)], fill=a(STONE_L))
    # 指针指向右下（加速）
    d.line([(cx, cy), (cx + 1, cy - 14)], fill=a(mul(ARROW, 1.1)), width=2)
    d.line([(cx, cy), (cx + 11, cy + 5)], fill=a(ARROW), width=2)
    d.ellipse([cx - 2, cy - 2, cx + 2, cy + 2], fill=a(GOLD))
    # 速度线
    for i, y in enumerate((22, 30, 38)):
        d.line([(92 - i * 6, y), (116, y)], fill=a(desat(ARROW, 0.2), 200), width=2)
    glow(d, cx, cy, 30, ARROW)
    return thick_outline(img, px=1, color=INK)


def card_barrage():
    img, d = card_frame(CANNON)
    # 火雨斜线
    rnd = random.Random(11)
    for i in range(7):
        x = 24 + i * 14
        y0 = 16 + rnd.randint(0, 10)
        d.line([(x, y0), (x + 10, y0 + 34)], fill=a(desat(CANNON, 0.15)),
               width=3 if i % 2 == 0 else 2)
        d.polygon([(x + 10, y0 + 34), (x + 4, y0 + 30), (x + 14, y0 + 28)], fill=a(CANNON))
        d.ellipse([x + 6, y0 + 26, x + 16, y0 + 38], fill=a(desat(CANNON, 0.3), 120))
    # 地面冲击
    d.rectangle([18, 98, 110, 108], fill=a(mul(INK, 1.6)))
    for i in range(5):
        x = 30 + i * 17
        d.ellipse([x - 6, 92, x + 6, 104], fill=a(mul(desat(CANNON, 0.2), 0.85), 180))
    glow(d, 64, 84, 34, CANNON)
    return thick_outline(img, px=1, color=INK)


def card_upgrade():
    img, d = card_frame(GOLD)
    card_ground(d, y=106, w=88)
    small_tower(d, 60, 104, 62, GOLD, kind="arrow")
    # 升级箭头
    d.polygon([(96, 40), (112, 58), (102, 58), (102, 82), (90, 82), (90, 58), (80, 58)],
              fill=a(mul(GOLD_L, 0.95)))
    d.polygon([(96, 46), (106, 57), (100, 57), (100, 78), (92, 78), (92, 57), (86, 57)],
              fill=a(mul(GOLD, 0.8)))
    glow(d, 96, 60, 22, GOLD)
    return thick_outline(img, px=1, color=INK)


# ---------------------------------------------------------------- 封面
def cover():
    img = Image.new("RGBA", (LOGICAL, LOGICAL), a(SKY_TOP, 255))
    d = ImageDraw.Draw(img)
    vgrad(d, (0, 0, LOGICAL, 96), SKY_TOP, SKY_BOT, dither=0.09, seed=3)
    rnd = random.Random(42)
    for _ in range(70):
        x, y = rnd.randint(0, LOGICAL - 1), rnd.randint(0, 78)
        v = rnd.randint(120, 255)
        d.point((x, y), fill=a((v, v, min(255, v + 20)), rnd.randint(90, 220)))
    # 月亮
    glow(d, 96, 30, 26, (200, 208, 232))
    d.ellipse([80, 14, 112, 46], fill=a((214, 218, 236)))
    d.ellipse([86, 18, 108, 42], fill=a((238, 240, 248)))
    d.ellipse([92, 24, 100, 32], fill=a((206, 210, 228)))
    # 远山
    d.polygon([(0, 92), (22, 62), (44, 88), (70, 58), (104, 92), (0, 92)], fill=a(FAR_HILL))
    d.polygon([(0, 96), (34, 74), (58, 94), (86, 70), (128, 96), (128, 100), (0, 100)], fill=a(NEAR_HILL))
    # 地面
    vgrad(d, (0, 96, LOGICAL, LOGICAL), GROUND_L, mul(GROUND, 0.7), dither=0.05, seed=5)
    # 路径
    d.polygon([(0, 112), (128, 100), (128, 112), (0, 124)], fill=a(mul(GROUND, 1.25)))
    d.line([(0, 112), (128, 100)], fill=a(mul(GROUND_L, 1.15)), width=1)
    # 城墙（右侧）
    d.rectangle([100, 52, 128, 104], fill=a(mul(STONE, 0.85)))
    for row in range(6):
        y = 54 + row * 9
        d.line([(100, y), (128, y)], fill=a(mul(STONE_D, 1.15)))
        offset = 0 if row % 2 == 0 else 8
        for x in range(102 + offset, 128, 16):
            d.line([(x, y), (x, y + 9)], fill=a(mul(STONE_D, 1.15)))
    for i in range(4):
        d.rectangle([101 + i * 8, 46, 106 + i * 8, 54], fill=a(STONE_L))
    # 城墙上的塔剪影
    for (x, top) in ((104, 30), (120, 36)):
        d.rectangle([x - 5, top, x + 5, 52], fill=a(mul(STONE, 0.9)))
        for i in range(3):
            d.rectangle([x - 5 + i * 4, top - 4, x - 2 + i * 4, top], fill=a(STONE_L))
        d.rectangle([x - 1, top + 8, x + 1, top + 14], fill=a(ARROW, 220))
        glow(d, x, top + 10, 8, ARROW)
    # 敌人剪影（从左侧沿路走来）
    for (x, y, c) in ((14, 108, GRUNT), (30, 106, RUNNER), (46, 107, GRUNT)):
        d.ellipse([x - 6, y - 12, x + 6, y], fill=a(mul(desat(c, 0.5), 0.45)))
        d.ellipse([x - 4, y - 18, x + 4, y - 10], fill=a(mul(desat(c, 0.5), 0.5)))
        d.point((x - 2, y - 15), fill=a(c))
        d.point((x + 1, y - 15), fill=a(c))
        d.ellipse([x - 7, y - 2, x + 7, y + 2], fill=a(mul(INK, 1.4)))
    # 雾气
    for y, alpha in ((98, 30), (102, 22)):
        d.line([(0, y), (LOGICAL, y)], fill=a((150, 160, 190), alpha), width=2)
    # 压暗四角
    vig = Image.new("RGBA", (LOGICAL, LOGICAL), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    vd.rectangle([0, 0, LOGICAL, LOGICAL], outline=a(INK, 210), width=6)
    img.alpha_composite(vig)
    return img


# ---------------------------------------------------------------- 输出
def save(img, name):
    big = img.resize((SIZE, SIZE), Image.NEAREST)
    path = os.path.join(OUT, name)
    big.save(path, "PNG", optimize=True)
    kb = os.path.getsize(path) / 1024
    print(f"{name:24s} {big.size[0]}x{big.size[1]}  {kb:6.1f} KB")
    return path


def main():
    os.makedirs(OUT, exist_ok=True)
    items = [
        (cover(), "cover.png"),
        (tower_arrow(), "tower-arrow.png"),
        (tower_cannon(), "tower-cannon.png"),
        (tower_ice(), "tower-ice.png"),
        (enemy_grunt(), "enemy-grunt.png"),
        (enemy_runner(), "enemy-runner.png"),
        (enemy_brute(), "enemy-brute.png"),
        (card_arrow_tower(), "card-arrow-tower.png"),
        (card_cannon_tower(), "card-cannon-tower.png"),
        (card_ice_tower(), "card-ice-tower.png"),
        (card_repair_wall(), "card-repair-wall.png"),
        (card_rally(), "card-rally.png"),
        (card_haste(), "card-haste.png"),
        (card_barrage(), "card-barrage.png"),
        (card_upgrade(), "card-upgrade.png"),
    ]
    paths = [save(im, n) for im, n in items]
    # 一张联络表，方便一眼检查风格是否统一
    sheet = Image.new("RGBA", (SIZE // 4 * 5, SIZE // 4 * 3), a((20, 20, 28), 255))
    for i, p in enumerate(paths):
        im = Image.open(p).resize((SIZE // 4, SIZE // 4), Image.NEAREST)
        sheet.alpha_composite(im, ((i % 5) * SIZE // 4, (i // 5) * SIZE // 4))
    sheet_path = os.path.join(os.path.dirname(OUT), "..", "_work", "contact-sheet.png")
    sheet.save(sheet_path)
    print("contact sheet:", os.path.abspath(sheet_path))


if __name__ == "__main__":
    main()
