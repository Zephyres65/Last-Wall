# -*- coding: utf-8 -*-
"""独立精英怪形象展示图。"""
import os
from PIL import Image, ImageDraw, ImageFont

A = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "assets")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "docs", "previews", "elites-overview.png")
FONT_BD = r"C:\Windows\Fonts\msyhbd.ttc"
FONT_RG = r"C:\Windows\Fonts\msyh.ttc"

W, H = 1200, 740
bg = Image.new("RGB", (W, H), "#0c0b15")
d = ImageDraw.Draw(bg)
# 上下渐变
for y in range(H):
    t = y / H
    d.line([(0, y), (W, y)], fill=(int(25 - 14 * t), int(22 - 12 * t), int(42 - 23 * t)))
d.rectangle([0, 0, W, 3], fill=(214, 178, 106))


def F(path, size):
    return ImageFont.truetype(path, size)


d.text((W // 2, 44), "最后一道墙 · 独立精英怪", font=F(FONT_BD, 38), fill=(238, 210, 148), anchor="mm")
d.text((W // 2, 82), "精英怪独立配置与专属立绘 · 数量上限 3：第 2 波 1 弓；第 3 波 1 弓 + 1 火；第 4 波起 2 弓 + 1 火", font=F(FONT_RG, 16), fill=(176, 170, 200), anchor="mm")
d.line([(36, 108), (W - 36, 108)], fill=(80, 72, 110))

cards = [
    ("enemy-elite-archer.png", "精英弓手", "46 血 · 速度 40 · 赏金 2", "远程弓箭：范围 100px · 每 2.2 秒一箭 · 伤害 1", "#fde68a", "墨绿兜帽游侠 + 金冠 + 长弓 + 背后箭袋"),
    ("enemy-elite-firebomber.png", "精英火术士", "40 血 · 速度 40 · 赏金 2", "小火球：范围 92px · 每 2.3 秒一发 · 伤害 1", "#fb923c", "赤橙长袍法师 + 燃焰兜帽 + 金冠 + 火焰法杖"),
]
for i, (file, name, stats, atk, accent, desc) in enumerate(cards):
    x0 = 32 + i * 576
    d.rounded_rectangle([x0, 128, x0 + 544, 650], radius=18, fill=(24, 21, 40), outline=(59, 52, 86), width=1)
    im = Image.open(os.path.join(A, file)).convert("RGBA").resize((390, 390), Image.Resampling.LANCZOS)
    bg_rgba = bg.convert("RGBA")
    bg_rgba.alpha_composite(im, (x0 + 77, 144))
    bg = bg_rgba.convert("RGB")
    d = ImageDraw.Draw(bg)
    # 主题色条 + 名称
    d.rounded_rectangle([x0 + 170, 540, x0 + 374, 546], radius=3, fill=accent)
    d.text((x0 + 272, 577), name, font=F(FONT_BD, 30), fill=(245, 239, 255), anchor="mm")
    d.text((x0 + 272, 612), stats, font=F(FONT_RG, 15), fill=(180, 174, 203), anchor="mm")
    d.text((x0 + 272, 638), atk, font=F(FONT_BD, 15), fill=accent, anchor="mm")
    d.text((x0 + 272, 662), desc, font=F(FONT_RG, 13), fill=(145, 139, 170), anchor="mm")

d.text((W // 2, H - 24), "均为独立敌人配置（data/enemies.json）：elite-archer / elite-firebomber；不是从基础怪中随机替换", font=F(FONT_RG, 13), fill=(142, 137, 168), anchor="mm")
bg.save(OUT, "PNG", optimize=True)
print(OUT, os.path.getsize(OUT) // 1024, "KB")
