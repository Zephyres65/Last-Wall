# -*- coding: utf-8 -*-
"""独立精英怪立绘：精英弓手 / 精英火术士（不基于基础怪叠加，全新独立造型）。

在 data/enemies.json 中是两张独立敌人配置（elite-archer / elite-firebomber），对应
assets/enemy-elite-archer.png / enemy-elite-firebomber.png。128 逻辑像素、4 倍最近邻。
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
GOLD = M.GOLD
GOLD_L = M.GOLD_L
INK = M.INK


def C(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def A(c, alpha=255):
    return (c[0], c[1], c[2], alpha)


def mul(c, f):
    return M.mul(c, f)


def star(d, cx, cy, r, color):
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.45
        pts.append((cx + math.cos(ang) * rr, cy + math.sin(ang) * rr))
    d.polygon(pts, fill=A(color))


def crown(d, cx, top, accent):
    y = top - 10
    d.polygon([(cx - 13, y + 11), (cx - 13, y + 2), (cx - 7, y + 7), (cx - 3, y - 2),
               (cx + 1, y + 7), (cx + 5, y + 1), (cx + 13, y + 11)], fill=A(GOLD))
    d.rectangle([cx - 13, y + 11, cx + 13, y + 14], fill=A(GOLD_L))
    d.ellipse([cx - 3, y + 5, cx + 3, y + 11], fill=A(accent))
    d.ellipse([cx - 1, y + 7, cx + 1, y + 9], fill=(255, 250, 225, 255))


def elite_archer():
    """独立精英弓手：墨绿兜帽游侠 + 金边长弓 + 箭袋 + 金冠。"""
    img, d = M.sprite()
    cx, foot = 58, 108
    # 地面阴影
    d.ellipse([cx - 26, 102, cx + 28, 115], fill=A(mul(M.INK_SOFT, 0.8)))

    cloak_dark = C("#223a36")
    cloak = C("#30564d")
    cloak_l = C("#456f61")
    leather = C("#6a4a2c")
    leather_l = C("#936a40")

    # 背后的箭袋 + 三支箭
    d.rounded_rectangle([cx - 34, 62, cx - 18, 98], radius=5, fill=A(mul(leather, 0.8)))
    d.rounded_rectangle([cx - 31, 66, cx - 21, 93], radius=4, fill=A(leather_l))
    for k in range(3):
        ax = cx - 30 + k * 4
        d.line([(ax, 63), (ax - 2, 40 + k)], fill=A(C("#d8bd8e")), width=2)
        d.polygon([(ax - 2, 40 + k), (ax - 7, 45 + k), (ax + 2, 46 + k)], fill=A(GOLD_L))
        d.polygon([(ax - 2, 40 + k), (ax + 2, 45 + k), (ax - 2, 45 + k)], fill=A(GOLD))

    # 披风
    d.polygon([(cx - 14, 53), (cx - 28, 103), (cx + 20, 106), (cx + 20, 55)], fill=A(cloak_dark))
    d.polygon([(cx - 4, 56), (cx - 11, 102), (cx + 13, 103), (cx + 13, 57)], fill=A(cloak))
    d.line([(cx - 24, 100), (cx + 17, 103)], fill=A(GOLD), width=2)

    # 腿和靴子
    d.rounded_rectangle([cx - 11, 86, cx - 2, 107], radius=3, fill=A(C("#3d4140")))
    d.rounded_rectangle([cx + 0, 86, cx + 9, 107], radius=3, fill=A(C("#303635")))
    d.rounded_rectangle([cx - 13, 102, cx - 1, 111], radius=3, fill=A(mul(leather, 0.8)))
    d.rounded_rectangle([cx + 1, 102, cx + 13, 111], radius=3, fill=A(mul(leather, 0.72)))
    d.line([(cx - 11, 105), (cx - 3, 105)], fill=A(GOLD), width=1)
    d.line([(cx + 3, 105), (cx + 11, 105)], fill=A(GOLD), width=1)

    # 肩甲 / 胸甲
    d.ellipse([cx - 24, 53, cx - 9, 66], fill=A(cloak_l))
    d.ellipse([cx + 8, 53, cx + 23, 66], fill=A(cloak_l))
    d.arc([cx - 24, 53, cx - 9, 66], 190, 310, fill=A(GOLD), width=2)
    d.arc([cx + 8, 53, cx + 23, 66], 230, 350, fill=A(GOLD), width=2)
    d.rounded_rectangle([cx - 15, 56, cx + 16, 95], radius=6, fill=A(cloak_dark))
    d.rounded_rectangle([cx - 11, 60, cx + 12, 89], radius=4, fill=A(cloak_l))
    d.line([(cx, 60), (cx, 89)], fill=A(cloak_dark), width=2)
    # 金色腰扣 + 菱形胸徽
    star(d, cx, 69, 8, GOLD)
    d.polygon([(cx, 63), (cx + 5, 69), (cx, 75), (cx - 5, 69)], fill=A(C("#fde68a")))
    d.rectangle([cx - 16, 89, cx + 17, 96], fill=A(mul(leather, 0.9)))
    d.rounded_rectangle([cx - 5, 87, cx + 5, 98], radius=2, fill=A(GOLD))
    d.ellipse([cx - 2, 90, cx + 2, 94], fill=A(cloak_dark))

    # 右臂伸向弓
    d.line([(cx + 13, 63), (cx + 25, 68)], fill=A(cloak_l), width=6)
    d.line([(cx + 17, 63), (cx + 26, 67)], fill=A(GOLD), width=1)
    d.ellipse([cx + 23, 65, cx + 30, 73], fill=A(GOLD))
    # 左臂（握弦）
    d.line([(cx - 13, 63), (cx - 2, 78)], fill=A(cloak_l), width=5)
    d.ellipse([cx - 5, 76, cx + 3, 83], fill=A(GOLD))

    # 兜帽
    d.ellipse([cx - 17, 23, cx + 16, 61], fill=A(cloak_dark))
    d.polygon([(cx - 12, 30), (cx - 24, 20), (cx - 4, 26)], fill=A(cloak_dark))
    d.arc([cx - 17, 23, cx + 16, 61], 196, 330, fill=A(GOLD), width=2)
    # 暗色脸部 + 发光的眼
    d.ellipse([cx - 10, 36, cx + 10, 54], fill=A(C("#0c1a18")))
    d.ellipse([cx - 7, 40, cx - 2, 46], fill=A(C("#fef08a")))
    d.ellipse([cx + 3, 40, cx + 8, 46], fill=A(C("#fef08a")))
    d.ellipse([cx - 2, 50, cx + 2, 53], fill=A(cloak_l))
    # 金色羽饰
    d.polygon([(cx + 8, 28), (cx + 18, 16), (cx + 16, 27)], fill=A(GOLD_L))
    d.line([(cx + 10, 26), (cx + 16, 20)], fill=A(GOLD), width=1)

    # 金弓 + 搭好的箭（独立画在右侧）
    bx, by, rx, ry = cx + 30, 67, 17, 27
    d.arc([bx - rx, by - ry, bx + rx, by + ry], -66, 66, fill=A(GOLD_L), width=4)
    d.arc([bx - rx + 2, by - ry + 3, bx + rx - 2, by + ry - 3], -56, 56, fill=A(mul(leather, 0.7)), width=1)
    a1 = math.radians(-66)
    a2 = math.radians(66)
    d.line([(bx + rx * math.cos(a1), by + ry * math.sin(a1)),
            (bx + rx * math.cos(a2), by + ry * math.sin(a2))], fill=(255, 246, 214, 235), width=1)
    # 箭杆 / 箭镞
    d.line([(bx - 6, by), (bx + rx + 8, by)], fill=A(C("#fde68a")), width=3)
    d.line([(bx - 5, by + 1), (bx + rx + 6, by + 1)], fill=(255, 250, 230, 255), width=1)
    tx = bx + rx + 8
    d.polygon([(tx + 7, by), (tx - 3, by - 4), (tx - 3, by + 4)], fill=A(C("#fef3c7")))
    d.line([(bx - 6, by), (bx - 14, by - 4)], fill=A(GOLD), width=2)
    d.line([(bx - 6, by), (bx - 14, by + 4)], fill=A(GOLD), width=2)
    d.ellipse([bx + rx - 4, by - 4, bx + rx + 3, by + 4], fill=A(C("#fde68a")))

    # 金冠
    crown(d, cx, 24, C("#fde68a"))
    # 金色小星屑
    for (sx, sy, sr) in ((cx + 19, 48, 2.2), (cx - 29, 52, 1.6), (cx + 32, 91, 1.7)):
        star(d, sx, sy, sr, GOLD_L)
    return M.thick_outline(img)


def elite_firebomber():
    """独立精英火术士：赤橙长袍法师 + 火焰法杖 + 燃焰兜帽 + 金冠。"""
    img, d = M.sprite()
    cx, foot = 62, 108
    d.ellipse([cx - 26, 102, cx + 28, 115], fill=A(mul(M.INK_SOFT, 0.8)))

    robe_dark = C("#4b2425")
    robe = C("#7a3a2a")
    robe_l = C("#a9582f")
    robe_hi = C("#d77933")
    ember = C("#fb923c")
    ember_l = C("#fed7aa")

    # 长袍大摆
    d.polygon([(cx - 17, 51), (cx - 29, 104), (cx - 8, 112), (cx + 18, 109), (cx + 21, 53)], fill=A(robe_dark))
    d.polygon([(cx - 10, 58), (cx - 17, 100), (cx, 107), (cx + 9, 101), (cx + 11, 59)], fill=A(robe))
    d.polygon([(cx, 66), (cx - 7, 99), (cx + 6, 102)], fill=A(robe_l))
    # 袍摆金边 + 火焰纹
    d.line([(cx - 26, 103), (cx - 8, 111), (cx + 18, 108)], fill=A(GOLD), width=2)
    for (fx, fy) in ((cx - 17, 92), (cx, 100), (cx + 16, 94)):
        d.polygon([(fx, fy), (fx + 2, fy - 5), (fx + 4, fy), (fx + 2, fy + 3)], fill=A(ember))
    # 下摆露出的两只脚
    d.ellipse([cx - 20, 108, cx - 8, 115], fill=A(C("#231a1e")))
    d.ellipse([cx + 7, 108, cx + 19, 115], fill=A(C("#231a1e")))

    # 袖子：左袖 + 握杖的右袖
    d.polygon([(cx - 15, 55), (cx - 29, 78), (cx - 18, 86), (cx - 7, 66)], fill=A(robe_dark))
    d.polygon([(cx - 13, 58), (cx - 23, 77), (cx - 18, 81), (cx - 11, 68)], fill=A(robe_l))
    d.polygon([(cx + 10, 55), (cx + 24, 63), (cx + 24, 78), (cx + 11, 72)], fill=A(robe_dark))
    d.polygon([(cx + 12, 58), (cx + 21, 65), (cx + 21, 75), (cx + 13, 70)], fill=A(robe_l))

    # 领口 / 兜帽
    d.ellipse([cx - 16, 24, cx + 15, 60], fill=A(robe_dark))
    # 兜帽右侧的火焰尖
    d.polygon([(cx + 2, 29), (cx + 11, 11), (cx + 11, 25), (cx + 17, 18), (cx + 13, 35)], fill=A(robe))
    d.polygon([(cx + 6, 30), (cx + 11, 19), (cx + 11, 28), (cx + 14, 24), (cx + 12, 34)], fill=A(ember))
    d.arc([cx - 16, 24, cx + 15, 60], 190, 310, fill=A(GOLD), width=2)
    # 暗脸 + 发光橙眼
    d.ellipse([cx - 9, 36, cx + 8, 54], fill=A(C("#1d0f13")))
    d.ellipse([cx - 6, 41, cx - 2, 46], fill=A(C("#ffd28a")))
    d.ellipse([cx + 1, 41, cx + 5, 46], fill=A(C("#ffd28a")))
    d.line([(cx - 2, 49), (cx + 2, 49)], fill=A(robe_l), width=1)

    # 胸口金边 / 火焰徽章
    d.ellipse([cx - 19, 51, cx - 5, 64], fill=A(mul(robe_dark, 1.2)))
    d.ellipse([cx + 4, 51, cx + 19, 64], fill=A(mul(robe_dark, 1.2)))
    d.arc([cx - 19, 51, cx - 5, 64], 190, 310, fill=A(GOLD), width=2)
    d.arc([cx + 4, 51, cx + 19, 64], 230, 350, fill=A(GOLD), width=2)
    d.polygon([(cx, 63), (cx + 5, 70), (cx + 3, 77), (cx, 82), (cx - 4, 77), (cx - 5, 70)], fill=A(ember))
    d.polygon([(cx, 67), (cx + 2, 73), (cx, 78), (cx - 2, 73)], fill=A(ember_l))
    d.line([(cx - 16, 88), (cx + 17, 88)], fill=A(GOLD), width=2)

    # 火焰法杖（右侧）
    sx, orb_y, base_y = cx + 27, 40, 108
    d.line([(sx + 4, base_y), (sx, orb_y + 7)], fill=A(M.IRON_D), width=4)
    d.line([(sx + 3, base_y - 1), (sx, orb_y + 8)], fill=A(M.IRON), width=1)
    for yy in (orb_y + 21, base_y - 17):
        d.line([(sx - 3, yy), (sx + 6, yy + 2)], fill=A(GOLD), width=2)
    # 法杖上的金色爪托
    d.polygon([(sx - 9, orb_y + 8), (sx - 6, orb_y + 3), (sx, orb_y + 8), (sx + 6, orb_y + 3),
               (sx + 9, orb_y + 8)], fill=A(GOLD))
    # 顶部火球
    M.glow(d, sx, orb_y, 17, ember)
    d.ellipse([sx - 10, orb_y - 10, sx + 10, orb_y + 10], fill=A(mul(ember, 0.55)))
    d.ellipse([sx - 8, orb_y - 8, sx + 8, orb_y + 8], fill=A(ember))
    d.ellipse([sx - 5, orb_y - 5, sx + 5, orb_y + 5], fill=A(C("#ffd38a")))
    d.ellipse([sx - 2, orb_y - 3, sx + 2, orb_y + 1], fill=(255, 250, 222, 255))
    # 火舌
    d.polygon([(sx - 4, orb_y - 8), (sx - 1, orb_y - 19), (sx + 3, orb_y - 11),
               (sx + 6, orb_y - 16), (sx + 6, orb_y - 8)], fill=A(ember))
    d.polygon([(sx - 2, orb_y - 8), (sx, orb_y - 14), (sx + 2, orb_y - 8)], fill=A(C("#fff3bb")))
    # 漂浮火星
    for (ex, ey, er) in ((sx + 12, orb_y - 14, 1.8), (sx - 11, orb_y - 9, 1.4), (sx + 13, orb_y + 8, 1.3)):
        d.ellipse([ex - er, ey - er, ex + er, ey + er], fill=A(ember, 205))

    # 金冠 + 星屑
    crown(d, cx, 24, ember)
    for (sx2, sy2, sr) in ((cx - 24, 45, 1.8), (cx + 26, 31, 1.6), (cx - 23, 83, 1.4)):
        star(d, sx2, sy2, sr, GOLD_L)
    return M.thick_outline(img)


def save(img, name):
    big = img.resize((SIZE, SIZE), Image.NEAREST)
    p = os.path.join(OUT, name)
    big.save(p, "PNG", optimize=True)
    print(f"{name:34s} {os.path.getsize(p) / 1024:6.1f} KB")


def main():
    arc = elite_archer()
    fire = elite_firebomber()
    for img, name in ((arc, "enemy-elite-archer.png"), (fire, "enemy-elite-firebomber.png")):
        save(img, name)
        bb = img.getbbox()
        print("   bbox", bb, "EDGE!" if bb[0] == 0 or bb[1] == 0 or bb[2] == L or bb[3] == L else "ok")
    sheet = Image.new("RGBA", (L * 2, L), (22, 18, 32, 255))
    sheet.alpha_composite(arc, (0, 0))
    sheet.alpha_composite(fire, (L, 0))
    sheet.save(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                            "docs", "previews", "elites-contact.png"))


if __name__ == "__main__":
    main()
