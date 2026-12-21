# 美术素材（D 组）

存放图片、图标与音效资源。**所有图里都不含任何文字**——费用、名称、数值全部由 DOM/CSS 叠上去（AI 画中文会糊）。

## 风格规范（出图 / 加素材都复用这一段）

> 暗色奇幻 · 2D 像素风 · 厚描边 · 低饱和 · 冷色调夜景，单光源（左上月光），画面中不出现任何文字。

落地到参数：

| 项目 | 规范 |
| --- | --- |
| 逻辑分辨率 | 128×128 像素，最近邻放大 4 倍输出 512×512 PNG |
| 描边 | 统一 4 逻辑像素（`#12101a`），从 alpha 通道膨胀生成，全组共享同一个函数 |
| 光源 | 左上一盏冷月，右侧压暗，轮廓左缘补一道 `rgba(255,255,255,0.27)` 冷光 |
| 明度 | 主体中调，背景压到 20–45% 亮度，保证 HUD 与血条在上面能看清 |
| 饱和度 | 主色向灰靠拢 15–35%（低饱和），仅关键部位（眼睛、能量、金币）保留纯色 |
| 背景 | 一律透明（RGBA），不要白底/黑底，方便叠在战场任意位置 |
| 文件体积 | 单张 ≤ 200 KB（当前最大约 7.8 KB，见下表） |

## 调色板（游戏内 CSS 变量与 Canvas 共用，见 `src/style.css` 的 `:root`）

| 名称 | 色值 | 用途 |
| --- | --- | --- |
| 墨黑 | `#12101a` | 描边、遮罩、最深背景 |
| 暗夜紫 | `#1a182c` → `#3a344c` | 天空渐变 |
| 石灰 | `#5c5c6e` / `#7e7e94` / `#3a3a4a` | 城墙、塔基、路径路缘 |
| 鎏金 | `#d6b26a` / `#eed294` | 费用、金币、可交互强调 |
| 箭塔绿 | `#6ee7b7` | 箭塔、我方提示、治疗 |
| 炮塔红 | `#fca5a5` | 炮塔、范围伤害 |
| 冰塔蓝 | `#93c5fd` | 冰塔、减速、波次进度 |
| 危险红 | `#f87171` | 城墙告急、不可负担 |

`docs/游戏规则.md` 与 `data/*.json` 里的 `color` 字段和上表一致，**渲染时直接读配置里的 color**，不要在代码里另起一套色。

## 文件清单

| 文件 | 尺寸 | 用途 |
| --- | --- | --- |
| `cover.png` | 512×512 | 封面 / 兜底插画 |
| `tower-arrow.png` | 512×512 | 箭塔立绘（战场塔位） |
| `tower-cannon.png` | 512×512 | 炮塔立绘 |
| `tower-ice.png` | 512×512 | 冰塔立绘 |
| `enemy-grunt.png` | 512×512 | 小兵 |
| `enemy-runner.png` | 512×512 | 疾行者 |
| `enemy-brute.png` | 512×512 | 重甲兵 |
| `card-arrow-tower.png` | 512×512 | 卡面：箭塔 |
| `card-cannon-tower.png` | 512×512 | 卡面：炮塔 |
| `card-ice-tower.png` | 512×512 | 卡面：冰塔 |
| `card-repair-wall.png` | 512×512 | 卡面：修补城墙 |
| `card-rally.png` | 512×512 | 卡面：紧急征召 |
| `card-haste.png` | 512×512 | 卡面：全体加速 |
| `card-barrage.png` | 512×512 | 卡面：火力覆盖 |
| `card-upgrade.png` | 512×512 | 卡面：修复工事 |
| `icons/*.svg` | 24×24 视图盒 | 界面图标 |

### 2.0 新增：每塔专属立绘 + 三档形态 + 专属卡面（2026-12-19）

11 种塔的 `color` 与各自外观（与 `data/towers.json` 一致）：

| id | 塔 | 主色 | 造型记忆点 |
| --- | --- | --- | --- |
| 1 | 箭塔 | `#6ee7b7` | 石塔 + 弓臂箭矢 + 绿旗 |
| 2 | 炮塔 | `#fca5a5` | 城垛塔 + 短粗炮管 |
| 3 | 冰塔 | `#93c5fd` | 石塔 + 尖锐冰晶 |
| 4 | 机枪 | `#e8d3a0` | 沙袋工事 + 旋转双细管 + 弹药箱弹链 |
| 5 | 火炮 | `#c9a2a2` | 双轮炮架 + 大仰角重炮管 + 制退器 |
| 6 | 喷火器 | `#f5b883` | 双燃料罐 + 输油管 + 宽口喷嘴 + 橙色火舌 |
| 7 | 冰冻激光塔 | `#93c5fd` | 细塔 + 冰晶聚能环 + 悬浮冰镜 |
| 8 | 能量豆 | `#f3e98a` | 只做效果牌卡面：金色发光豆 + 闪电符文 |
| 9 | 不稳定能量豆 | `#d98fe0` | 只做效果牌卡面：紫色裂豆 + 怒气眼 + 电弧 |
| 10 | 毁灭激光 | `#f87171` | 黑曜尖碑 + 荆棘双角 + 红色湮灭之眼 + 赤红聚能激光束 |
| 11 | 重机枪 | `#fbbf24` | 重装甲炮塔 + 双联粗管 + 弹药鼓 + 侧盾 + 金色弹幕弹头 |

**升级形态（每座可建造的塔都有 3 档，共 9×3=27 张塔图）**

- `tower-<key>.png`：基础形态（`tower.level === 0`）
- `tower-<key>-lv2.png`：强化形态（`tower.level === 1`）——侧翼小型能量刃 + 三尖小冠 + 金色单底环
- `tower-<key>-lv3.png`：终极形态（`tower.level >= 2`）——大型双翼能量刃 + 五尖大冠 + 双底环 + 星屑
- `<key>` 取值：`arrow` `cannon` `ice` `machinegun` `artillery` `flamethrower` `ice-laser` `doom-laser` `heavy-machinegun`
- `render.js` 里用 `TOWER_FORM_URLS['<configId>:<tier>']` 选择，tier 1 取 `-lv2`，tier 2 取 `-lv3`；图没加载出来会回落基础图，不会白塔。
- **新卡面**：`card-machinegun.png` `card-artillery.png` `card-flamethrower.png` `card-ice-laser.png` `card-energy-bean.png` `card-volatile-bean.png` `card-doom-laser.png` `card-heavy-machinegun.png`（卡面里同样没有任何文字，名称/费用仍由 DOM/CSS 叠上去）。
- **卡牌类型图标按功能区分**（`render.js` 的 `cardIcon`）：箭塔=准星 `target`、炮塔/火炮=炸弹 `bomb`、机枪=瞄准框 `crosshair`、喷火器=火焰 `flame`、冰冻激光塔=雪花 `snowflake`、毁灭激光=闪电 `zap`、重机枪=转速表 `gauge`、能量豆=闪电、不稳定能量豆=火焰；均取自 Lucide（ISC）。
- **子弹外观按 `projectile.kind` 区分**（`render.js` 的 `drawProjectiles`，2.0 补上）：`arrow` = 绿色长尾箭 + 白色三角箭镞；`cannon` = 带烟火拖尾的圆炮弹（炮塔/火炮用各自 `projectile.color` 区分主题色）；`ice` = 冰晶菱锥；`hitscan` = 机枪双线高速曳光弹；`cone` = 橙黄跳动火舌 + 火星；`beam` = 长条高能光束（冰蓝细束 vs 赤红斩击束）；`barrage` = 重机枪金色重弹头 + 双线曳光（一次 8 发弹幕每一发都看得清）。颜色取 `projectile.color`（=塔的 `color`）；`kind` 缺失的旧弹才回落到 `damage ≥ 15 → cannon，否则 arrow`。

## 2.0 渲染层接口与给其他 AI 的适配说明（2026-12-19）

> D 的 2.0 原提交只改了 `src/render.js`、`assets/`（D 区）；随后本分支合入了 B 的 `feature/mobile`（38d9855，`index.html`/`src/main.js`/`src/style.css` 的触屏与布局改动），并在冲突解决时把触屏出牌也接上了自动成行吸附。下面几条是跨模块约定，合并/改动时请先看：

1. **升级入口在 D 侧 UI**：`render.js` 点击塔（`towerHitTest`）会显示升级面板，点「升级」按钮调用 `attemptTowerUpgrade()`：
   - 直接 `import { applyEffect } from './game.js'`，调 `applyEffect(game, 'upgradeTower', 0, {x: tower.x, y: tower.y})`（B 原有 API，未改公式）。
   - 金币消耗在 D 侧：`4 + level * 2`（基础→强化 4 金、强化→终极 6 金），**最高 2 级**（`MAX_TOWER_LEVEL = 2`）。若以后 B/C 要加正式的升级卡/价格/上限，请同时通知 D 改 `towerUpgradeCost` / `MAX_TOWER_LEVEL`，避免双重扣费。
   - `tower.level` 的任何合法增加（包括别的模块直接调 `applyEffect('upgradeTower')`）都会让 render 自动切换 `lv2/lv3` 形态并播放升级特效。
2. **建塔自动成行在 D 侧完成**：`render.js` 定义了 4 行 × 9 列候选格（`BUILD_ROW_YS = [62,170,290,410]`，`BUILD_COL_XS = [196,267,338,409,480,551,622,693,764]`），按当前 B 的蛇形地图过滤掉压路/被占用的格（阈值与 `game.js` 一致：离路径 ≥40、离塔 ≥34、边距 ≥18）。
   - 拖拽预览会先吸附到最近合法格（`nearestBuildSlot`）；松手时 `render.js` 在 `document` 捕获阶段的 `drop` 里算好吸附坐标并直接调 `playCard(shared.lastCards, index, shared.lastGame, {x: snapped.x, y: snapped.y})`，原 `drop` 被 `stopImmediatePropagation` 拦住，**不会重复出牌**。
   - `main.js` 原 `canvas.addEventListener('drop', ...)` 保留：只处理未吸附的落点（非法落点/效果牌等）。**不要把它改成也在 document 捕获阶段 `drop` 上拦截**，否则会重复。
   - 若 B 最后改了 `game.js` 的地图/路径或阈值，请同步改 `BUILD_ROW_YS/COLS` 和 `BUILD_*` 常量（否则吸附格可能被 `placeTower` 拒绝）。
3. **mobile 已并入本分支**：`feature/mobile`（38d9855）对 `src/render.js` / `src/style.css` 的改动已与 D 2.0 手工解冲突合并——保留了触屏 `selectedIndex/touch`、Pointer Events、`lastwall:cardplay`、音效解锁/音量、竖横屏 CSS，同时保留 D 的升级/立绘/网格。触屏 `dispatchCardPlay(index, clientX, clientY)` 在派发 `lastwall:cardplay` 前，塔牌会用同一套 `nearestBuildSlot` 吸附并把 `x,y` 换成精确格点坐标。**不要再拿旧的 feature/mobile 分支整文件覆盖 `render.js/style.css`**；若以后改触屏出牌，请保持这个吸附。触屏点选卡牌→点战场、拖拽松手都已实测会吸附到 `(480,170)`。
4. **`window.lastWall` / HUD 文字**：D 仍然不写 `#wall-hp/#wave-info/#energy-info` 的 textContent；升级按钮、塔面板、拖拽网格全部画在 canvas 上，没有新增 index.html 结构。若 A 之后改 `main.js` 的卡牌/波次逻辑，请保持 `lastwall:gameover/reset`、`window.lastWall.game` 的现有行为。
5. **`TOWER_URLS` 的 key 是对 `tower.configId`（数字字符串 `"1"`…`"11"`）和中文名的兜底**：如果 C 以后改 `towers.json` 的 id 或塔名，请把新 id 加进 `TOWER_URLS`；`TOWER_COLORS` 同样是 `data/towers.json` 的镜像。
6. 构建方面，`render.js` 现在直接 `import { applyEffect } from './game.js'`、`import { playCard } from './cards.js'`（无 `?v=` 查询）。当前 `main.js`（合并 mobile 后）用带 `?v=20261219r` 导入，构建时会把它们打进两份（无共享可变模块状态，功能正常）。若 A 想减小包体，可以把模块导入的 query 全部去掉/统一版本号，请同时保持 `window.lastWall` 不变。

## 2.1 精英怪远程攻击 + 塔血量 5（2026-12-19）

- **塔血量**：`placeTower` 创建的塔带 `hp: 5, maxHp: 5`。D 侧在每座塔脚下画 5 颗血点（绿→黄→红），选中面板显示「生命 当前/5」；被打到 0 时从 `game.towers` 移除，并播放碎裂粒子和「塔被摧毁」飘字。升级不会回血。
- **精英怪是独立于基础怪的新怪种**（不是从基础怪里挑一部分）：`data/enemies.json` 中新增 `elite-archer`（精英弓手，46 血 / 速度 40 / 赏金 2）与 `elite-firebomber`（精英火术士，40 血 / 速度 40 / 赏金 2）两条独立配置。**精英数量上限 3 只**：第 1 波 0 只；第 2 波 1 弓手；第 3 波 1 弓手 + 1 火术士；第 4 波起 2 弓手 + 1 火术士（之后保持 3 只封顶）。基础怪数量、血量、配置完全不变。精英有专属立绘 `enemy-elite-archer.png` / `enemy-elite-firebomber.png`（兜帽游侠 + 金冠长弓 / 赤橙法袍 + 火焰法杖），仍叠加渲染层金/橙虚线光环 + 「★ 精英·弓 / ★ 精英·火」标签。
- **精英弓手**：攻击范围 100px、每 2.2 秒射一箭、伤害 1；**精英火术士**：范围 92px、每 2.3 秒扔一个小火球、伤害 1。只在自己的 `attackRange` 内找目标：射程内同时有塔和城墙时，打「距离最近」的那个；都没有就停火。
- **敌方子弹**：放在 `game.enemyProjectiles`（与塔的 `projectiles` 分开，不会互相结算）。弓手 `kind: 'enemy-arrow'`（金色尾光 + 暗红箭杆 + 铁色箭头 + 红箭羽）；火术士 `kind: 'fireball'`（橙色光晕 + 跳动火尾 + 亮黄核心 + 火星）。命中塔扣 `tower.hp`，命中城墙扣 `wallHp`；塔血为 0 时被移除。
- 圆点/箭/火球颜色沿用精英的 `eliteColor`；数据字段：`enemy.elite` / `enemy.eliteKind` / `enemy.attackRange` / `enemy.attackInterval` / `enemy.attackDamage` / `enemy.attackCooldown` / `enemy.attackShotKind` / `enemy.attackShotSpeed`。战斗中单位记录来自 `data/enemies.json` 的原始 stats；队列由 `startWave` 额外追加精英条目。

## 2.2 扇形射界修正 + 怪物单目标（2026-12-19）

- **机枪（id 4）**：`rotationMode='sweep'`，炮管朝向 `aimAngleDeg` 每帧按 `sweepSpeedDeg=90°/s` 在 `sweepArcDeg=240°`（−120°..120°）内来回扫并到边界掉头；`findTarget` 只允许当前朝向 ±`attackArcDeg/2`（±60°，总 120°）内的敌人。`placeTower` 新增 `arcCenterDeg` / `sweepSpeedDeg` / `coneLength` / `minRange` / `maxRange` / `aimAngleDeg` / `aimDir`。
- **喷火器（id 6）**：`resolveHit` 的 `kind:'cone'` 改成真正的 60° 扇形：以开火时朝向 `aimAngleDeg` 为中轴、以 `tower.range`（88）为长度，扇面外的敌人（即使命中点在旧圆形 40px 内）不再受伤；不再使用「命中点周围 40px 的小圆」。
- **重机枪（id 11）**：保持 full 旋转 + `spreadArcDeg=60`，一次 8 发弹幕在 60° 扇面内散布（既有逻辑）；没有攻击扇形限制，360° 都能转向目标。
- **范围指示**（`drawTowerRange`，悬停/选中时）：普通塔仍然圆形；机枪画当前 120° 扇形 + 240° 扫射外轮廓；喷火器画 60° 扇形；重机枪画 360° 圆形射程 + 当前 60° 弹幕扇面高亮。解决了“说明写扇形、实际/显示是圆”的不一致。
- **怪物一次只打一只塔**：`findEliteTarget` 每次只返回一个最近目标（塔或城墙），箭矢/火球命中只扣一只塔的血，**不做塔的溅射**；有回归测试保证范围内第二只塔不掉血。

## 2.3 波次基础怪数量 -1（2026-12-19）

- 先按“每波基础怪数量减 1”下调；精英达到上限（第 4 波起）后，**每波基础怪总数比上一波 +4**：依次为 **4 / 7 / 10 / 14 / 18 / 22 / 26 / 30 / 34 / 38**。第 4 波的 +4 加在当波第一组（8 小兵 + 6 疾行者 = 14），后续同理（第 5 波 13 小兵 + 5 疾行者；第 6 波 13 小兵 + 8 疾行者 + 1 重甲兵；第 7 波 23 疾行者 + 3 重甲兵；第 8 波 26 小兵 + 4 重甲兵；第 9 波 29 疾行者 + 5 重甲兵；第 10 波 22 小兵 + 10 疾行者 + 6 重甲兵）。
- 独立精英数量不随基础怪改动，仍按上限 3 的序列：第 1 波 0；第 2 波 1 弓；第 3 波弓 + 火；第 4 波起 2 弓 + 1 火（封顶 3）；总怪数 = 基础怪 + 精英。
- `game.js` 的 `waves.json` import 加版本参数防止浏览器缓存旧波次配置。

## 2.4 塔上限 6 座 + 全部卡牌默认解锁（2026-12-19）

- **塔数量上限 6**：`game.js` 新增 `MAX_TOWERS = 6`，`placeTower` 开头检查，已有 6 座时直接返回 false；塔被精英怪打掉后会腾出名额。**塔间距 `TOWER_GAP = 34` 保持不变**（`render.js` 的 `BUILD_TOWER_GAP` 同步 34）。
- **高级卡牌仍需解锁**：`cards.js` 保留 `LOCKED_CARD_IDS`（机枪/火炮/喷火器/冰冻激光塔/能量豆/毁灭激光/重机枪 共 7 张），开局只在抽牌堆放入 4 张基础卡；在金币商店花 `unlockCost` 解锁后立刻洗进牌堆。**解锁只影响能否抽到卡，不放宽塔位上限**。
- **HUD 提示**：canvas 左上角金币徽章旁新增「塔 x/6」，满 6 座变红；拖拽建塔已达上限时预览变红并提示「塔已达上限 6 座」。金币商店面板改为显示「全部卡牌已解锁 / 场上塔数量 x/6」，仍保留花金币提高费用上限。
- 缓存版本 o → p。

## 图标

`icons/` 下是 [Lucide](https://lucide.dev) v0.469.0 的原始 SVG（**ISC 许可**，可商用，保留版权声明即可）。
界面里按需内联成 `<svg>`（见 `src/render.js` 的 `ICONS` 常量），这样能直接吃 CSS 的 `currentColor`，
比 AI 生成的图标更清晰、风格也更统一。已下载：`target` `bomb` `snowflake` `hammer` `zap` `gauge`
`flame` `chevrons-up` `shield` `coins` `heart` `swords` `layers` `waves` `pause` `play`
`rotate-ccw` `volume-2` `volume-x` `crosshair` `trending-up` `circle-arrow-up` `arrow-up` `shield-check`。

## 音效

没有外链素材，全部用 **Web Audio API 现场合成**（方波/锯齿/正弦 + 噪声脉冲），
所以零下载、零许可风险，见 `src/render.js` 的 `playSound`：

| 事件 | 合成方式 |
| --- | --- |
| 箭塔开火 | 880 Hz 方波短促下滑 |
| 炮塔开火 | 带低通的白噪声爆点 + 180 Hz 锯齿下滑 |
| 击杀 | 520→760 Hz 三角波 |
| 城墙受击 | 300 ms 低通噪声 + 120→48 Hz 锯齿 |
| 修补 | 520→880 Hz 正弦上扬 |
| 换波 | 300/450 Hz 双音 |
| 胜利 / 失败 | 上行 / 下行琶音 |

静音按钮是运行时挂在 `#app` 里的 `.lw-audio`（**没有改 `index.html` 的结构**），
状态存 `localStorage['lastwall:muted']`，快捷键 `M`。

## 重新生成

素材由脚本生成，方便统一改色再出图；生成脚本已放进仓库 `tools/art/`（路径都相对仓库）：
`make_art_v2.py`（塔/卡面/塔形态）、`make_elite_art.py`（独立精英怪）、`make_boss_art.py`（五关 Boss 立绘 + 数值海报）、`make_showcase.py` / `make_elite_showcase.py`（预览图）。
预览图全部在 `docs/previews/`（`docs/previews/README.md` 有说明），不参与游戏加载。
如需替换单张图，只要**保持 512×512、透明背景、无文字、沿用上表调色板**，
`src/render.js` 里的 `TOWER_URLS` / `ENEMY_URLS` / `CARD_URLS` 会自动按 `id` 匹配，不用改代码。

## 2.5 在线「本地测试版」入口（2026-12-19）

- 仓库根目录新增 `test.html`：页面顶部有醒目的「本地测试版」红色标识条，写明「无限费用 + 金币充足 · 只用于测试卡牌与塔的表现，数值不代表正式平衡」，并提供「返回正式版」链接。
- 实现方式：`test.html` 在加载 `src/main.js` 前设置 `window.__LASTWALL_FREE_MODE__ = true`；`main.js` 的 `FREE_MODE` 只在这种情况下（或 URL 带 `?free=1`）生效，把能量补到 99（HUD 显示「费用 ∞」）、金币补到 9999。
- **正式入口 `index.html` 完全不受影响**：仍是原始费用/金币规则，只在底部加了一行「前往本地测试版」的灰色链接。
- 其它规则在测试版里与正式版一致：高级卡仍需金币解锁、场上塔上限 6 座、塔间距 34px。
- 缓存版本 q → r。
## 2.6 精英怪只出现在第 2/4/5 波（2026-12-19）

- `game.js` 新增 `ELITE_WAVES = new Set([2, 4, 5])` 与 `EXTRA_MINIONS_ON_NON_ELITE_WAVE = 3`。
- 精英波（第 2/4/5 波）：第 2 波 1 弓手；第 4、5 波 2 弓手 + 1 火术士（仍封顶 3 只）。
- 非精英波：**第 1 波保持原样不变**；第 3 波及以后每个非精英波额外 +3 小兵（普通 grunt）。
- 当前实际波次构成（5 波制）：第 1 波 4 小兵；第 2 波 7 基础 + 1 弓；第 3 波 10 基础 + 3 小兵；第 4 波 14 基础 + 3 精英；第 5 波 18 基础 + 3 精英。
## 2.7 波次定稿 + 塔血量成长（2026-12-19）

- **精英编成**（`ELITE_WAVE_PLAN`，第 1 波不变）：第 2 波 1 弓手；第 3 波 1 弓手；第 4 波 1 火术士；第 5 波 1 弓手 + 1 火术士。其它波（第 1 波除外）额外 +3 小兵。
- **小兵数量**：第 4 波 13 个小兵、第 5 波 15 个小兵（写进 `data/waves.json`，不再靠运行时追加）。
- **每波结束回血**：波次清空时场上每座塔 `hp += 2`，不超过各自 `maxHp`；每波只结算一次（`game.waveClearHandled`）。
- **升级成长**：每次升级 `maxHp += 2`（5 → 7 → 9）并立即回满；同时保留原有 伤害×1.5、射程+20、等级+1。
- 血点渲染会跟着上限增加（7 颗 / 9 颗），选中面板显示「生命 当前/上限」。
- 缓存版本 s → t。
## 2.8 刷怪编成限定第 1 关（2026-12-19）

- 「精英波 + 增补小兵」这套刷怪编成**只对第 1 关（`levelIndex === 0`）生效**，由 `ELITE_PLAN_LEVELS = new Set([0])` 控制。
- 其它关卡（熔岩峡谷 / 霜寒高地 / 幽暗密林 / 王城门扉）暂时沿用 `data/waves.json` 的原始配置：不加精英、不加增补小兵，等后续逐关单独设计刷怪机制。
- 以后要把某关也切到这套编成，把它的 `levelIndex` 加进 `ELITE_PLAN_LEVELS` 即可。
- 塔血量机制（每波回血 2、升级上限 +2）在所有关卡生效，不受此限制。
- 缓存版本 t → u。

## 2.9 五关最终 Boss（2026-12-21）

- 新增 5 张 Boss 立绘（768×768 透明底，均由 `tools/art/make_boss_art.py` 生成）：
  `boss-1-ironhorn.png`（铁角督军·霍恩）、`boss-2-magma.png`（熔核巨像·炎骸）、
  `boss-3-frost.png`（霜冠女王·凛冬）、`boss-4-thornroot.png`（腐沼树王·棘冠）、
  `boss-5-void.png`（虚空君王·夜冕）。
- `src/render.js` 的 `ENEMY_URLS` 增加 5 个 Boss 的 id / 名称映射；Boss 用 118px 绘制尺寸、独立主题色光环。
- 每关第 5 波（`maxWave = 5`）压轴追加 Boss；`data/enemies.json`、`data/levels.json`、`src/game.js`、
  `src/render.js` 均已接入（见根目录 `README.md` 与 `docs/关卡Boss设计草案.md`）。
- 数值海报 `docs/previews/bosses-draft.png` 与 `docs/previews/bosses/*.png` 是同一份图像的预览副本；
  游戏实际加载的是 `assets/boss-*.png`。
- 缓存版本 zf → zg。
