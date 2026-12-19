# -*- coding: utf-8 -*-
r"""《最后一道墙》D 组 2.0 素材生成：11 塔专属立绘 + 每塔 3 级形态 + 10 张卡面。

沿用 make_art.py 的 128 逻辑像素、4 倍最近邻、厚描边、暗色奇幻低饱和风格。
只写仓库的 assets/，不动旧版素材。
"""
import math
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import make_art as M  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "assets")
L = 128
SIZE = 512

INK = M.INK
GOLD = M.GOLD
GOLD_L = M.GOLD_L
STONE = M.STONE
STONE_D = M.STONE_D
STONE_L = M.STONE_L
STONE_LL = M.STONE_LL
IRON = M.IRON
IRON_D = M.IRON_D


def hx(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def a(c, alpha=255):
    return (c[0], c[1], c[2], alpha)


def mul(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c[:3])


def desat(c, amount):
    return M.desat(c, amount)


def glow(d, cx, cy, r, color, steps=4):
    M.glow(d, cx, cy, r, color, steps)


def thick_line(d, x0, y0, x1, y1, w, fill):
    d.line([(x0, y0), (x1, y1)], fill=a(fill), width=int(w))
    r = w / 2.0
    d.ellipse([x0 - r, y0 - r, x0 + r, y0 + r], fill=a(fill))
    d.ellipse([x1 - r, y1 - r, x1 + r, y1 + r], fill=a(fill))


def thick_poly(d, pts, fill):
    d.polygon(pts, fill=a(fill))


def shift_img(img, dx, dy=0):
    """平移一张 128 逻辑像素图，后面再统一加描边。"""
    out = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    out.paste(img, (dx, dy), img)
    return out


# 各塔主题色（与 data/towers.json 的 color 一致）
MG = hx("#e8d3a0")      # 4 机枪
ART = hx("#c9a2a2")     # 5 火炮
FIRE = hx("#f5b883")    # 6 喷火器
ICE = hx("#93c5fd")     # 3/7 冰系
DOOM = hx("#f87171")    # 10 毁灭激光
HMG = hx("#fbbf24")     # 11 重机枪
BEAN = hx("#f3e98a")    # 8 能量豆
VBEAN = hx("#d98fe0")   # 9 不稳定能量豆


# ============================================================ 6 座新塔（基础形态）
def tower_machinegun():
    """4 机枪：沙袋工事 + 旋转枪座 + 双联细枪管 + 弹链弹药箱。"""
    img, d = M.sprite()
    cx = 64

    # 沙袋工事（三排错落）
    bag = mul(desat(MG, 0.55), 0.52)
    bag_hi = mul(desat(MG, 0.45), 0.78)
    bags = [(64, 103, 40, 12), (44, 98, 24, 12), (84, 98, 24, 12),
            (54, 91, 20, 10), (76, 91, 20, 10)]
    for (bx, by, bw, bh) in bags:
        d.rounded_rectangle([bx - bw // 2, by - bh // 2, bx + bw // 2, by + bh // 2],
                            radius=bh // 2, fill=a(bag))
        d.line([(bx - bw // 2 + 4, by - bh // 2 + 2), (bx + bw // 2 - 6, by - bh // 2 + 2)],
               fill=a(bag_hi), width=2)
        d.line([(bx - bw // 2 + 3, by + bh // 2 - 2), (bx + bw // 2 - 3, by + bh // 2 - 2)],
               fill=a(mul(bag, 0.65)), width=2)

    # 三脚架与旋转枪座
    thick_line(d, 56, 78, 42, 98, 4, IRON_D)
    thick_line(d, 72, 78, 86, 98, 4, IRON_D)
    d.ellipse([48, 52, 80, 84], fill=a(IRON_D))
    d.ellipse([51, 55, 77, 81], fill=a(IRON))
    d.ellipse([55, 59, 73, 77], fill=a(mul(IRON, 1.25)))
    d.ellipse([59, 63, 69, 73], fill=a(INK))
    d.ellipse([61, 65, 67, 71], fill=a(MG))

    # 双联细枪管（斜向右上）
    for dy in (-4, 4):
        thick_line(d, 68, 68 + dy * 0.6, 106, 47 + dy, 6, IRON_D)
        thick_line(d, 69, 68 + dy * 0.6, 104, 48 + dy, 2.6, mul(IRON, 1.35))
        d.ellipse([103, 44 + dy - 3.4, 111, 50 + dy + 3.4], fill=a(IRON_D))
        d.ellipse([105.5, 46.5 + dy - 1.4, 108.5, 48.5 + dy + 1.4], fill=a(desat(MG, 0.1)))

    # 左侧弹药箱 + 弹链
    d.rounded_rectangle([24, 70, 46, 96], radius=3, fill=a(mul(desat(MG, 0.7), 0.42)))
    d.rounded_rectangle([27, 74, 43, 92], radius=2, outline=a(mul(desat(MG, 0.3), 0.86)), width=2)
    d.line([(30, 79), (40, 79)], fill=a(MG), width=2)
    d.line([(30, 87), (40, 87)], fill=a(mul(MG, 0.8)), width=2)
    for i in range(4):
        bx = 45 + i * 4
        by = 84 + i * 1.8
        d.ellipse([bx - 2, by - 2, bx + 2, by + 2], fill=a(GOLD))
        d.ellipse([bx - 0.6, by - 0.6, bx + 0.6, by + 0.6], fill=a(GOLD_L))

    glow(d, 106, 48, 16, MG)
    return M.thick_outline(img)


def tower_artillery():
    """5 火炮：双轮炮架 + 仰角重炮管 + 炮口制退器。"""
    img, d = M.sprite()
    cx = 64
    M.stone_plate(d, cx, 106, w=58)

    # 炮架
    d.rounded_rectangle([36, 80, 92, 100], radius=5, fill=a(IRON_D))
    d.rounded_rectangle([40, 83, 88, 93], radius=3, fill=a(mul(IRON, 1.15)))

    # 大仰角炮管（两点胶囊）
    x0, y0, x1, y1 = 44, 86, 102, 26
    dx, dy = x1 - x0, y1 - y0
    ln = math.hypot(dx, dy)
    nx, ny = -dy / ln, dx / ln

    def capsule(hw):
        return [(x0 + nx * hw, y0 + ny * hw), (x1 + nx * hw, y1 + ny * hw),
                (x1 - nx * hw, y1 - ny * hw), (x0 - nx * hw, y0 - ny * hw)]

    d.polygon(capsule(13), fill=a(IRON_D))
    d.polygon(capsule(9), fill=a(mul(desat(ART, 0.45), 0.62)))
    d.polygon([(x0 + nx * 3, y0 + ny * 3), (x1 + nx * 3, y1 + ny * 3),
               (x1 + nx * 1, y1 + ny * 1), (x0 + nx * 1, y0 + ny * 1)], fill=a(mul(desat(ART, 0.25), 0.9)))

    # 炮口制退器
    d.ellipse([92, 16, 120, 44], fill=a(IRON_D))
    d.ellipse([96, 20, 116, 40], fill=a(mul(desat(ART, 0.2), 0.95)))
    d.ellipse([101, 25, 111, 35], fill=a(mul(INK, 1.8)))
    d.ellipse([104, 28, 108, 32], fill=a(desat(ART, 0.05)))

    # 炮身金箍
    for t, col in ((0.30, GOLD), (0.52, GOLD_L)):
        px, py = x0 + dx * t, y0 + dy * t
        thick_line(d, px + nx * 10, py + ny * 10, px - nx * 10, py - ny * 10, 2.4, col)

    # 炮架铆钉与后坐机
    d.ellipse([34, 72, 60, 98], fill=a(IRON_D))
    d.ellipse([38, 76, 56, 94], fill=a(mul(IRON, 1.2)))
    d.ellipse([43, 81, 51, 89], fill=a(mul(desat(ART, 0.1), 0.85)))
    for (rx, ry) in ((48, 100), (56, 102), (40, 88)):
        d.ellipse([rx - 1.5, ry - 1.5, rx + 1.5, ry + 1.5], fill=a(GOLD))

    # 双轮（带轮辐）
    for wx in (44, 84):
        d.ellipse([wx - 13, 88, wx + 13, 114], fill=a(IRON_D))
        d.ellipse([wx - 9, 92, wx + 9, 110], fill=a(mul(IRON, 1.1)))
        d.ellipse([wx - 3, 98, wx + 3, 104], fill=a(GOLD))
        for ang in range(0, 360, 45):
            d.line([(wx, 101), (wx + math.cos(math.radians(ang)) * 9, 101 + math.sin(math.radians(ang)) * 9)],
                   fill=a(IRON_D), width=1)

    glow(d, 106, 30, 22, ART)
    return M.thick_outline(shift_img(img, -6))


def tower_flamethrower():
    """6 喷火器：双燃料罐 + 输油管 + 宽口喷嘴 + 橙色火舌。"""
    img, d = M.sprite()
    cx = 64
    M.stone_plate(d, cx, 106, w=56)

    tank_d = mul(desat(FIRE, 0.58), 0.44)
    tank = mul(desat(FIRE, 0.2), 0.86)
    tank_hi = mul(FIRE, 1.08)
    for tx in (48, 72):
        d.rounded_rectangle([tx - 9, 50, tx + 9, 100], radius=8, fill=a(tank_d))
        d.rounded_rectangle([tx - 6, 54, tx + 4, 96], radius=5, fill=a(tank))
        d.line([(tx - 5, 58), (tx - 5, 92)], fill=a(tank_hi), width=2)
        for yy in (62, 88):
            d.line([(tx - 8, yy), (tx + 8, yy)], fill=a(GOLD), width=2)
        d.rounded_rectangle([tx - 3, 46, tx + 3, 52], radius=2, fill=a(IRON_D))

    # 输油管
    thick_line(d, 48, 50, 48, 38, 4, IRON_D)
    thick_line(d, 48, 38, 90, 38, 4, IRON_D)
    thick_line(d, 48, 38, 90, 38, 2, IRON)
    # 喷嘴
    d.rounded_rectangle([84, 30, 98, 46], radius=3, fill=a(IRON_D))
    d.rounded_rectangle([87, 33, 95, 43], radius=2, fill=a(mul(IRON, 1.2)))
    d.polygon([(98, 30), (108, 24), (108, 52), (98, 46)], fill=a(IRON_D))
    d.polygon([(99, 32), (106, 28), (106, 48), (99, 44)], fill=a(mul(IRON, 1.15)))

    # 火舌（外层橙、内层亮黄）
    flame_outer = [(108, 26), (122, 22), (115, 32), (123, 38), (113, 40),
                   (121, 50), (109, 50), (108, 46)]
    d.polygon(flame_outer, fill=a(mul(FIRE, 1.05)))
    d.polygon([(108, 31), (118, 28), (112, 36), (117, 42), (110, 44), (108, 40)],
              fill=a((255, 226, 170)))
    glow(d, 110, 38, 24, FIRE)

    # 压力表
    d.ellipse([58, 72, 66, 80], fill=a(INK))
    d.ellipse([59, 73, 65, 79], fill=a(FIRE))
    d.ellipse([61, 75, 63, 77], fill=a(INK))

    # 地面火花
    d.ellipse([98, 102, 106, 110], fill=a(mul(FIRE, 0.9), 180))
    return M.thick_outline(shift_img(img, -6))


def tower_ice_laser():
    """7 冰冻激光塔：细高三脚塔身 + 冰晶聚能环 + 悬浮冰镜。"""
    img, d = M.sprite()
    cx = 64
    M.stone_plate(d, cx, 106, w=48)
    M.tower_body(d, cx, 106, 58, 34, 22, tone=0.88)
    M.windows(d, cx, 76, count=2, gap=10, color=ICE)

    # 聚能环（外圈厚冰环 + 内圈深色镜面）
    d.ellipse([39, 21, 89, 71], fill=a(mul(desat(ICE, 0.25), 0.55)))
    d.ellipse([43, 25, 85, 67], fill=a(mul(INK, 1.6)))
    d.ellipse([48, 30, 80, 62], fill=a(desat(ICE, 0.15)))
    d.ellipse([54, 36, 74, 56], fill=a(mul(ICE, 1.05)))
    d.ellipse([59, 41, 66, 48], fill=a((255, 255, 255, 210)))
    # 环上的冰棱（左右上下四个尖角）
    for (px, py, dx, dy) in ((40, 46, -9, 0), (88, 46, 9, 0), (64, 20, 0, -8), (64, 72, 0, 8)):
        bx, by = px, py
        d.polygon([(bx - dy * 0.7, by + dx * 0.0 - 3), (bx, by), (bx - dy * 0.7, by + 6)], fill=a(desat(ICE, 0.1))) if False else None
    for (px, py, dx, dy) in ((40, 46, -1, 0), (88, 46, 1, 0), (64, 20, 0, -1), (64, 72, 0, 1)):
        if dx:
            d.polygon([(px, py - 5), (px + dx * 10, py), (px, py + 5)], fill=a(ICE))
        else:
            d.polygon([(px - 5, py), (px, py + dy * 10), (px + 5, py)], fill=a(ICE))

    # 竖直冻结光束刻度
    for yy in range(84, 100, 5):
        d.line([(cx, yy), (cx, yy + 2)], fill=a(ICE, 180), width=2)

    glow(d, cx, 46, 30, ICE)
    return M.thick_outline(img)


def tower_doom_laser():
    """10 毁灭激光：黑曜尖碑 + 荆棘双角 + 红色湮灭之眼。"""
    img, d = M.sprite()
    cx = 64

    # 暗色底座
    d.polygon([(38, 108), (90, 108), (82, 94), (46, 94)], fill=a(mul(STONE_D, 0.55)))
    d.polygon([(44, 104), (84, 104), (79, 99), (49, 99)], fill=a(mul(STONE, 0.62)))
    d.line([(42, 106), (86, 106)], fill=a(mul(DOOM, 0.6)), width=2)

    dark = (40, 32, 48)
    dark2 = (58, 44, 66)

    # 主碑
    d.polygon([(50, 99), (78, 99), (70, 52), (58, 52)], fill=a(dark))
    d.polygon([(54, 97), (64, 97), (64, 56), (58, 56)], fill=a(dark2))

    # 两侧荆棘角
    d.polygon([(54, 84), (30, 58), (44, 70), (50, 58), (56, 80)], fill=a(dark2))
    d.polygon([(74, 84), (98, 58), (84, 70), (78, 58), (72, 80)], fill=a(dark2))
    d.polygon([(52, 74), (40, 60), (49, 68)], fill=a(mul(DOOM, 0.55)))
    d.polygon([(76, 74), (88, 60), (79, 68)], fill=a(mul(DOOM, 0.55)))

    # 赤红激光束：从湮灭之眼向天顶射出的聚焦光柱（先画光束，再用眼睛盖住底部）
    d.line([(64, 38), (64, 8)], fill=a(mul(DOOM, 0.38)), width=9)
    d.line([(64, 38), (64, 8)], fill=a(DOOM), width=4)
    d.line([(64, 38), (64, 8)], fill=a((255, 236, 236)), width=1)
    d.line([(57, 30), (51, 14)], fill=a(mul(DOOM, 0.75)), width=1)
    d.line([(71, 30), (77, 14)], fill=a(mul(DOOM, 0.75)), width=1)

    # 湮灭之眼
    d.ellipse([48, 24, 80, 56], fill=a(mul(INK, 1.8)))
    d.ellipse([51, 27, 77, 53], fill=a(mul(DOOM, 0.85)))
    d.ellipse([56, 32, 72, 48], fill=a(mul(INK, 1.6)))
    d.ellipse([61, 37, 67, 43], fill=a(mul(DOOM, 1.15)))
    d.ellipse([63, 39, 65, 41], fill=a((255, 230, 230)))
    # 眼角火纹
    d.line([(48, 40), (34, 32)], fill=a(DOOM), width=2)
    d.line([(80, 40), (94, 32)], fill=a(DOOM), width=2)
    d.line([(52, 50), (42, 62)], fill=a(mul(DOOM, 0.8)), width=2)
    d.line([(76, 50), (86, 62)], fill=a(mul(DOOM, 0.8)), width=2)

    # 碑身裂纹
    for pts in ([(58, 60), (62, 68), (57, 76), (61, 86)], [(70, 58), (66, 68), (71, 78)]):
        d.line(pts, fill=a(mul(DOOM, 0.75)), width=1)

    glow(d, cx, 40, 30, DOOM)
    return M.thick_outline(img)


def tower_heavy_machinegun():
    """11 重机枪：重装甲炮塔 + 双联粗管 + 弹鼓 + 侧盾。"""
    img, d = M.sprite()
    cx = 64
    M.stone_plate(d, cx, 106, w=60)

    # 重装甲塔身
    d.rounded_rectangle([40, 60, 90, 102], radius=6, fill=a(IRON_D))
    d.rounded_rectangle([44, 64, 86, 98], radius=4, fill=a(mul(IRON, 1.15)))
    d.rounded_rectangle([48, 68, 82, 94], radius=3, outline=a(mul(HMG, 0.6)), width=2)

    # 顶部旋转座
    d.rounded_rectangle([52, 42, 80, 64], radius=4, fill=a(IRON_D))
    d.rounded_rectangle([56, 46, 76, 60], radius=3, fill=a(mul(IRON, 1.25)))

    # 双联粗炮管（水平向右，散热环）
    for yy in (44, 56):
        d.rounded_rectangle([76, yy, 112, yy + 10], radius=4, fill=a(IRON_D))
        d.rounded_rectangle([78, yy + 2, 110, yy + 7], radius=2, fill=a(mul(IRON, 1.28)))
        for xx in (84, 92, 100):
            d.line([(xx, yy + 1), (xx, yy + 9)], fill=a(mul(HMG, 0.7)), width=2)
        d.ellipse([108, yy - 1, 118, yy + 11], fill=a(IRON_D))
        d.ellipse([111, yy + 2, 116, yy + 8], fill=a(HMG))

    # 枪口前倾泻的金色弹头（强调“弹幕”功能）
    for (by, tx) in ((36, 116), (49, 120), (62, 114)):
        d.line([(108, by), (tx, by)], fill=a(mul(HMG, 0.8)), width=2)
        d.ellipse([tx - 3, by - 3, tx + 3, by + 3], fill=a(GOLD_L))

    # 左侧弹鼓 + 供弹带
    d.ellipse([28, 62, 50, 84], fill=a(IRON_D))
    d.ellipse([31, 65, 47, 81], fill=a(mul(HMG, 0.7)))
    d.ellipse([36, 70, 42, 76], fill=a(IRON_D))
    for i in range(4):
        d.ellipse([46 + i * 2, 72 + i * 2.4, 50 + i * 2, 76 + i * 2.4], fill=a(GOLD))

    # 正面盾牌
    d.polygon([(52, 72), (44, 62), (44, 96), (52, 88)], fill=a(mul(HMG, 0.55)))
    d.polygon([(54, 74), (48, 67), (48, 91), (54, 85)], fill=a(mul(HMG, 0.8)))

    # 铆钉
    for (rx, ry) in ((50, 70), (50, 90), (80, 70), (80, 90)):
        d.ellipse([rx - 1.5, ry - 1.5, rx + 1.5, ry + 1.5], fill=a(GOLD))

    glow(d, 112, 56, 20, HMG)
    return M.thick_outline(shift_img(img, -6))


NEW_TOWERS = {
    "machinegun": (tower_machinegun, MG),
    "artillery": (tower_artillery, ART),
    "flamethrower": (tower_flamethrower, FIRE),
    "ice-laser": (tower_ice_laser, ICE),
    "doom-laser": (tower_doom_laser, DOOM),
    "heavy-machinegun": (tower_heavy_machinegun, HMG),
}


# ============================================================ 升级形态（3 级）
def _wing_layer(accent, tier):
    img, d = M.sprite()
    cx = 64
    if tier == 1:
        for s in (-1, 1):
            pts = [(cx + s * 26, 87), (cx + s * 52, 76), (cx + s * 45, 88),
                   (cx + s * 57, 95), (cx + s * 31, 103)]
            d.polygon(pts, fill=a(mul(desat(accent, 0.25), 0.82)))
            d.line([(cx + s * 33, 90), (cx + s * 49, 82)], fill=a(mul(accent, 1.12)), width=2)
    else:
        for s in (-1, 1):
            outer = [(cx + s * 22, 98), (cx + s * 48, 64), (cx + s * 44, 81),
                     (cx + s * 54, 77), (cx + s * 40, 96), (cx + s * 52, 102),
                     (cx + s * 30, 112)]
            d.polygon(outer, fill=a(mul(desat(accent, 0.35), 0.72)))
            inner = [(cx + s * 27, 95), (cx + s * 43, 76), (cx + s * 38, 86),
                     (cx + s * 46, 92), (cx + s * 31, 101)]
            d.polygon(inner, fill=a(mul(accent, 0.95)))
            d.line([(cx + s * 46, 68), (cx + s * 39, 92)], fill=a(GOLD), width=2)
    img2 = M.thick_outline(img, 3)
    return img2


def _crown_layer(accent, top, tier):
    img, d = M.sprite()
    cx = 64
    # 至少留 7px 给描边，避免贴边被画布裁掉。
    cy = max(7, top - (14 if tier == 1 else 16))
    if tier == 1:
        # 三尖小冠
        d.rectangle([51, cy + 8, 77, cy + 14], fill=a(GOLD))
        for x in (51, 62, 72):
            d.polygon([(x, cy + 9), (x + 3, cy - 0), (x + 6, cy + 9)], fill=a(GOLD_L))
        d.ellipse([61, cy + 8, 67, cy + 14], fill=a(mul(accent, 1.1)))
    else:
        # 五尖大冠 + 两侧角翼
        pts = [(46, cy + 16), (44, cy + 2), (54, cy + 9), (60, cy - 2), (64, cy + 5),
               (68, cy - 2), (74, cy + 9), (84, cy + 2), (82, cy + 16)]
        d.polygon(pts, fill=a(GOLD))
        d.polygon([(50, cy + 13), (47, cy + 7), (55, cy + 11), (60, cy + 3), (63, cy + 10),
                   (64, cy + 15)], fill=a(GOLD_L))
        d.ellipse([61, cy + 8, 67, cy + 14], fill=a(mul(accent, 1.15)))
        for s in (-1, 1):
            d.polygon([(cx + s * 32, cy + 18), (cx + s * 48, cy + 4), (cx + s * 42, cy + 16),
                       (cx + s * 50, cy + 20), (cx + s * 34, cy + 24)], fill=a(mul(accent, 0.85)))
    return M.thick_outline(img, 3)


def evolve(base, accent, tier):
    """在 128 逻辑像素上把基础塔图升级为 tier=1（强化）/2（终极）形态。

    变化：体型轮廓加侧翼能量刃、顶部王冠、底部金色环纹、能量光晕和火花。
    """
    out = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    if tier >= 1:
        aura = Image.new("RGBA", (L, L), (0, 0, 0, 0))
        ad = ImageDraw.Draw(aura)
        glow(ad, 64, 66, 48 if tier == 2 else 42, accent)
        out.alpha_composite(aura)
    if tier >= 1:
        out.alpha_composite(_wing_layer(accent, tier))
    out.alpha_composite(base)
    top = base.getbbox()[1] if base.getbbox() else 16
    out.alpha_composite(_crown_layer(accent, top, tier))

    fd = ImageDraw.Draw(out)
    if tier == 1:
        fd.ellipse([36, 98, 92, 118], outline=a(GOLD, 200), width=2)
    else:
        fd.ellipse([32, 94, 96, 116], outline=a(GOLD, 230), width=2)
        fd.ellipse([38, 98, 90, 114], outline=a(mul(accent, 1.1), 210), width=1)
        # 环绕的星屑
        for (sx, sy) in ((20, 30), (108, 26), (16, 70), (112, 72), (30, 18), (98, 16)):
            fd.line([(sx - 3, sy), (sx + 3, sy)], fill=a(GOLD_L, 220), width=1)
            fd.line([(sx, sy - 3), (sx, sy + 3)], fill=a(GOLD_L, 220), width=1)
    return out


def load128(path):
    return Image.open(path).convert("RGBA").resize((L, L), Image.NEAREST)


# ============================================================ 卡面
def tower_card(tower_img, accent):
    img, d = M.card_frame(accent)
    M.card_ground(d, y=106, w=86)
    small = tower_img.resize((96, 96), Image.NEAREST)
    img.alpha_composite(small, (16, 14))
    return M.thick_outline(img, px=1, color=INK)


def card_energy_bean():
    img, d = M.card_frame(BEAN)
    glow(d, 64, 66, 38, BEAN)
    # 光滑的能量豆
    d.ellipse([36, 30, 92, 102], fill=a(mul(desat(BEAN, 0.25), 0.75)))
    d.ellipse([42, 36, 86, 96], fill=a(BEAN))
    d.ellipse([52, 46, 76, 70], fill=a(mul(BEAN, 1.15)))
    # 叶子
    d.push if False else None
    d.polygon([(64, 30), (72, 16), (84, 18), (76, 32)], fill=a(mul(BEAN, 0.7)))
    d.line([(65, 30), (76, 18)], fill=a(mul(INK, 1.2)), width=2)
    # 闪电符文
    d.polygon([(70, 44), (52, 68), (63, 68), (56, 90), (78, 60), (66, 60)], fill=a((255, 250, 210)))
    # 小星点
    for (sx, sy) in ((28, 42), (100, 52), (92, 94), (32, 86)):
        d.line([(sx - 3, sy), (sx + 3, sy)], fill=a(GOLD_L), width=1)
        d.line([(sx, sy - 3), (sx, sy + 3)], fill=a(GOLD_L), width=1)
    return M.thick_outline(img, px=1, color=INK)


def card_volatile_bean():
    img, d = M.card_frame(VBEAN)
    glow(d, 64, 66, 38, VBEAN)
    d.ellipse([34, 30, 94, 102], fill=a(mul(desat(VBEAN, 0.35), 0.62)))
    d.ellipse([40, 36, 88, 96], fill=a(desat(VBEAN, 0.15)))
    d.ellipse([50, 46, 76, 70], fill=a(mul(VBEAN, 1.12)))
    # 裂纹
    d.line([(46, 56), (56, 66), (50, 76), (60, 86)], fill=a(mul(INK, 1.2)), width=2)
    d.line([(82, 48), (76, 60), (84, 72)], fill=a(mul(INK, 1.2)), width=2)
    # 怒气眼
    d.ellipse([52, 62, 62, 74], fill=a(INK))
    d.ellipse([68, 62, 78, 74], fill=a(INK))
    d.ellipse([56, 66, 60, 70], fill=a((255, 240, 255)))
    d.ellipse([71, 66, 75, 70], fill=a((255, 240, 255)))
    # 电弧
    for pts in ([(34, 44), (24, 52), (32, 54), (24, 64)], [(96, 40), (104, 48), (96, 52), (104, 62)]):
        d.line(pts, fill=a(mul(VBEAN, 1.15)), width=2)
    return M.thick_outline(img, px=1, color=INK)


# ============================================================ 输出
def save(img, name):
    big = img.resize((SIZE, SIZE), Image.NEAREST)
    p = os.path.join(OUT, name)
    big.save(p, "PNG", optimize=True)
    print(f"{name:30s} {os.path.getsize(p) / 1024:6.1f} KB")


def main():
    os.makedirs(OUT, exist_ok=True)

    # 已有 3 塔的基础图（128 逻辑）
    old = {
        "arrow": load128(os.path.join(OUT, "tower-arrow.png")),
        "cannon": load128(os.path.join(OUT, "tower-cannon.png")),
        "ice": load128(os.path.join(OUT, "tower-ice.png")),
    }

    all_bases = {
        "arrow": (old["arrow"], hx("#6ee7b7")),
        "cannon": (old["cannon"], hx("#fca5a5")),
        "ice": (old["ice"], hx("#93c5fd")),
    }
    for key, (fn, accent) in NEW_TOWERS.items():
        base = fn()
        all_bases[key] = (base, accent)
        save(base, f"tower-{key}.png")

    # 每座塔的 lv2 / lv3 形态
    for key, (base, accent) in all_bases.items():
        save(evolve(base, accent, 1), f"tower-{key}-lv2.png")
        save(evolve(base, accent, 2), f"tower-{key}-lv3.png")

    # 新卡面：6 张塔卡 + 2 张豆子卡
    card_keys = {"machinegun": "machinegun", "artillery": "artillery",
                 "flamethrower": "flamethrower", "ice-laser": "ice-laser",
                 "doom-laser": "doom-laser", "heavy-machinegun": "heavy-machinegun"}
    for cid, tkey in card_keys.items():
        base, accent = all_bases[tkey]
        save(tower_card(base, accent), f"card-{cid}.png")
    save(card_energy_bean(), "card-energy-bean.png")
    save(card_volatile_bean(), "card-volatile-bean.png")

    # 联络表：底行塔图 & 升级形态
    keys = ["arrow", "cannon", "ice", "machinegun", "artillery", "flamethrower",
            "ice-laser", "doom-laser", "heavy-machinegun"]
    cell = 128
    sheet = Image.new("RGBA", (cell * 9, cell * 3), a((24, 24, 34), 255))
    for i, k in enumerate(keys):
        for tier, suffix in enumerate(("", "-lv2", "-lv3")):
            im = Image.open(os.path.join(OUT, f"tower-{k}{suffix}.png")).resize((cell, cell), Image.NEAREST)
            sheet.alpha_composite(im, (i * cell, tier * cell))
    sheet.save(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "docs", "previews", "towers-contact.png"))
    print("contact sheet: docs/previews/towers-contact.png")


if __name__ == "__main__":
    main()
