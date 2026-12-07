# 最后一道墙

一款浏览器端的塔防卡牌小游戏。玩家用卡牌在城墙前布置防御塔，抵挡一波又一波敌人。项目为四人小组结课作业，周期约两周。

> 仓库名：`Last-Wall`　|　游戏名：《最后一道墙》　|　语言：JavaScript（可选 TypeScript）

## 玩法简介

- 敌人沿固定路径向城墙前进，到达终点会扣减城防值。
- 玩家每回合获得费用和手牌，打出卡牌可建造/升级防御塔或释放效果。
- 抵御 10 波敌人即获胜；城防值归零则失败。
- MVP 范围：1 张地图、3 种塔、3 种敌人、8 张卡、10 波，单局 3～5 分钟。

> 详细规则与数值见 [docs/游戏规则.md](docs/游戏规则.md)。

## 技术栈

- **JavaScript（ES Modules）**：全项目唯一语言，不引入 C / Python。
- **Vite**：本地开发服务器与打包工具。
- **Canvas**：绘制战场、路径、敌人、塔与投射物。
- **DOM + CSS**：绘制手牌、HUD、菜单与文字信息（文字不画进图片）。
- **GitHub Pages**：部署静态页面，打开链接即可游玩。

## 快速开始

需要 Node.js 18 或更高版本。

```bash
git clone https://github.com/Zephyres65/Last-Wall.git
cd Last-Wall
npm install
npm run dev
```

浏览器打开终端提示的本地地址（默认 `http://localhost:5173`）即可试玩。

打包与预览：

```bash
npm run build
npm run preview
```

构建产物在 `dist/`，部署到 GitHub Pages 时可直接用该目录或仓库根目录。

## 目录结构

```
Last-Wall/
├── index.html          # 页面入口
├── package.json        # 依赖与脚本
├── src/
│   ├── main.js         # 程序入口，连接各模块
│   ├── types.js        # 共享数据结构与接口契约
│   ├── game.js         # 战斗核心：路径、波次、敌人、塔、伤害
│   ├── cards.js        # 卡牌系统：抽牌、弃牌、费用、效果
│   ├── render.js       # 渲染：Canvas 战场 + DOM 手牌/HUD
│   └── style.css       # 样式
├── data/
│   ├── cards.json      # 卡牌配置
│   ├── towers.json     # 防御塔配置
│   ├── enemies.json    # 敌人配置
│   └── waves.json      # 波次配置
├── assets/             # 图片、图标、音效等素材
├── tests/              # 基础测试
└── README.md
```

## 操作说明

- 从手牌区拖拽卡牌到战场上的建造位即可建塔。
- 点击已有塔可查看射程，再次打出同名卡牌可升级。
- 顶部显示城防值、当前波次和剩余费用。
- 点击「开始下一波」推进波次；城防归零或通关后可点击「重新开始」。

## 团队分工

| 成员 | 角色 | 负责内容 |
| --- | --- | --- |
| A | 组长 / 集成 | 玩法规则、`types.js` 接口、仓库与分支管理、`main.js` 集成、答辩稿 |
| B | 战斗核心 | `game.js`：地图路径、波次、敌人移动、塔索敌与伤害、胜负判定 |
| C | 卡牌与数据 | `cards.js` 与 `data/*.json`：抽弃牌、费用、卡牌效果、数值平衡 |
| D | 界面与呈现 | `render.js`、`style.css`、美术素材、GitHub Pages 部署、演示视频 |

## 协作约定

1. 每人从 `main` 切出自己的分支：`git checkout -b feature/xxx`。
2. 每天收工前提交并开 Pull Request 合并到 `main`，不要攒到最后一天。
3. `types.js` 中的接口契约由 A 统一维护，任何人不得修改他人负责的文件。
4. 新增想法记入下方「待办」，不在开发中期扩大范围。

## 待办

- [ ] 补充音效与背景音乐
- [ ] 增加第二张地图
- [ ] 加入卡牌升级路线
- [ ] 完善新手引导

## 说明

本项目为课程作业，代码与素材仅供学习交流。美术素材使用 AI 生成或开源图标库，文字信息均由代码绘制。
