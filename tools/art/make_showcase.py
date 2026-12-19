# -*- coding: utf-8 -*-
"""生成带标签的《最后一道墙》防御塔形象总览图。"""
import os
from PIL import Image, ImageDraw, ImageFont

ASSETS = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "assets")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "docs", "previews", "towers-overview.png")
WORK = OUT

W, H = 1720, 920
FONT_BD = r"C:\Windows\Fonts\msyhbd.ttc"
FONT_RG = r"C:\Windows\Fonts\msyh.ttc"


def font(path, size):
    return ImageFont.truetype(path, size)


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# (slug, 名称, 功能提示, 主题色)
TOWERS = [
    ("arrow", "箭塔", "单体 · 高射速", "#6ee7b7"),
    ("cannon", "炮塔", "范围 · 爆炸", "#fca5a5"),
    ("ice", "冰塔", "旧配置 · 冰晶", "#93c5fd"),
    ("machinegun", "机枪", "扇形 · 扫射", "#e8d3a0"),
    ("artillery", "火炮", "远程 · 爆炸", "#c9a2a2"),
    ("flamethrower", "喷火器", "扇形 · 灼烧", "#f5b883"),
    ("ice-laser", "冰冻激光塔", "光束 · 减速", "#93c5fd"),
    ("doom-laser", "毁灭激光", "穿透 · 高伤", "#f87171"),
    ("heavy-machinegun", "重机枪", "弹幕 · 穿透", "#fbbf24"),
]

# 背景：竖向暗色渐变
bg = Image.new("RGB", (W, H), "#0c0b15")
bd = ImageDraw.Draw(bg)
for yy in range(H):
    t = yy / H
    r = int(27 + (11 - 27) * t)
    g = int(23 + (10 - 23) * t)
    b = int(44 + (19 - 44) * t)
    bd.line([(0, yy), (W, yy)], fill=(r, g, b))

canvas = bg.convert("RGBA")
d = ImageDraw.Draw(canvas)

# 顶边金色细线
d.rectangle([0, 0, W, 3], fill=(214, 178, 106, 255))

# 标题
d.text((W // 2, 34), "最后一道墙 · 防御塔形象总览", font=font(FONT_BD, 34), fill=(238, 210, 148), anchor="mm")
d.text((W // 2, 64), "D 组 2.0 ｜ 9 种塔 × 3 档形态 ｜ 基础 Lv.0 → 强化 Lv.1 → 终极 Lv.2 ｜ 造型对应各自战斗功能",
       font=font(FONT_RG, 14), fill=(176, 170, 200), anchor="mm")
d.line([(32, 88), (W - 32, 88)], fill=(80, 72, 110, 180))

# 布局
LEFT = 24
LABEL_W = 108
GRID_X = LEFT + LABEL_W + 6
CELL_W = 174
ROW_TOP = 100
ROW_H = 256
IMG = 164

# 列头：名称 + 功能
for i, (slug, name, role, color) in enumerate(TOWERS):
    cx = GRID_X + i * CELL_W + CELL_W // 2
    d.text((cx, ROW_TOP + 5), name, font=font(FONT_BD, 19), fill=(240, 236, 252), anchor="mm")
    d.text((cx, ROW_TOP + 29), role, font=font(FONT_RG, 13), fill=rgb(color), anchor="mm")
    # 顶部主题色短条
    d.rounded_rectangle([cx - 28, ROW_TOP + 43, cx + 28, ROW_TOP + 47], radius=2, fill=rgb(color))

ROWS = [
    ("", "", "基础形态", "Lv.0", (200, 196, 224)),
    ("-lv2", "", "强化形态", "Lv.1 · 强化", (238, 210, 148)),
    ("-lv3", "", "终极形态", "Lv.2 · 终极", (238, 210, 148)),
]

for rr, (suffix, _x, label, sub, labcol) in enumerate(ROWS):
    y = ROW_TOP + 54 + rr * ROW_H
    # 行标签
    d.text((LEFT + 4, y + 82), label, font=font(FONT_BD, 22), fill=labcol, anchor="lm")
    d.text((LEFT + 4, y + 112), sub, font=font(FONT_RG, 12), fill=(148, 143, 170), anchor="lm")

    for ci, (slug, name, role, color) in enumerate(TOWERS):
        x = GRID_X + ci * CELL_W
        # 卡片底板
        d.rounded_rectangle([x + 5, y + 2, x + CELL_W - 5, y + ROW_H - 12], radius=12,
                            fill=(25, 22, 41, 220), outline=(55, 49, 80, 255), width=1)
        # 底部主题色线
        d.rounded_rectangle([x + 22, y + ROW_H - 20, x + CELL_W - 22, y + ROW_H - 17], radius=2,
                            fill=(rgb(color) + (130,)))
        # 立绘
        fn = f"tower-{slug}{suffix}.png"
        im = Image.open(os.path.join(ASSETS, fn)).convert("RGBA").resize((IMG, IMG), Image.Resampling.LANCZOS)
        canvas.alpha_composite(im, (x + (CELL_W - IMG) // 2, y + 48))
        # 等级小标
        lvl = "基础" if rr == 0 else ("强化 Lv.1" if rr == 1 else "终极 Lv.2")
        d.text((x + CELL_W // 2, y + ROW_H - 30), lvl, font=font(FONT_RG, 11), fill=(150, 145, 176), anchor="mm")

# 页脚
d.line([(32, H - 46), (W - 32, H - 46)], fill=(65, 59, 92, 255))
d.text((32, H - 25), "512×512 RGBA 像素立绘（128 逻辑像素 ×4 最近邻） · 共 27 张 · 冰塔 id=3 为 data/towers.json 旧配置，当前卡组未启用，立绘保留备用",
       font=font(FONT_RG, 12), fill=(144, 139, 168), anchor="lm")
d.text((W - 32, H - 25), "Last-Wall · D 组", font=font(FONT_RG, 12), fill=(144, 139, 168), anchor="rm")

result = canvas.convert("RGB")
result.save(OUT, "PNG", optimize=True)
result.save(WORK, "PNG", optimize=True)
print("saved", OUT, result.size, os.path.getsize(OUT) // 1024, "KB")
