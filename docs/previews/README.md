# 形象预览图（D 组）

这里放的是实际从游戏素材生成的预览图，**不参与游戏运行**；玩家在游戏里看到的是 `assets/` 下的 512×512 透明 PNG。

| 文件 | 内容 |
| --- | --- |
| `towers-overview.png` | 9 种塔 × 基础 / 强化 Lv.1 / 终极 Lv.2 三档形态总览（带名称和功能提示） |
| `projectile-styles.png` | 按 `projectile.kind` 区分的 9 种己方子弹/弹道外观 |
| `range-machinegun.png` | 选中机枪时的 120° 扇形射界 + 240° 扫射轮廓（用于验证不再是圆形） |
| `range-flamethrower.png` | 选中喷火器时的 60° 扇形射程 |
| `elites-overview.png` | 独立精英怪「精英弓手 / 精英火术士」专属立绘 |
| `elite-attack.png` | 对局内精英弓手射箭、塔从 5→4 血的实际画面 |
| `towers-contact.png` / `elites-contact.png` | 生成素材时的紧凑联络表（由脚本可再生成） |
| `bosses-draft.png` | 五关 Boss 数值与形象海报（按 20261221zf 新编成校准，已接入游戏） |
| `bosses/*.png` | 五只 Boss 的透明底立绘（768×768；游戏实际加载 `assets/boss-*.png`） |

## 可复现

生成脚本已放进仓库 `tools/art/`（Python + Pillow，Windows 微软雅黑字体）：

```powershell
python tools/art/make_art_v2.py        # 11 塔专属立绘 + 27 张三档形态 + 8 张新卡面
python tools/art/make_elite_art.py     # enemy-elite-archer.png / enemy-elite-firebomber.png
python tools/art/make_showcase.py      # 重新生成 docs/previews/towers-overview.png
python tools/art/make_elite_showcase.py # 重新生成 docs/previews/elites-overview.png
python tools/art/make_boss_art.py      # 重新生成 assets/boss-*.png + docs/previews/bosses/*.png + bosses-draft.png
```

这些脚本只写 `assets/` 和 `docs/previews/`（路径都相对本仓库），不会动源码。
`tools/static-server.mjs` 是本地 headless 浏览器预览用的小静态服务器：
`node tools/static-server.mjs <root> <port>`。
