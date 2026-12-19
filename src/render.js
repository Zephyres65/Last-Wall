// D 负责：渲染与界面。Canvas 画战场，DOM 画手牌和 HUD。
//
// 约定（见 src/types.js）：
//   initRenderer(canvas) -> { canvas, ctx }
//   render(renderer, game, cards) 每帧调用：只画画面 / 更新 DOM，不改游戏状态、不绑游戏事件。
//
// 本文件守住的边界：
//   * 不写 #wall-hp / #wave-info / #energy-info 的 textContent（main.js 每帧写），只用 CSS 变量喂样式。
//   * 不改 canvas 的 width/height（main.js 用 canvas.width / rect.width 换算鼠标坐标，改了会错位）。
//   * 不改 index.html 的 DOM 结构；运行时新增的元素全部挂 lw-* 前缀，尽量不落在既有 ID 里。
//   * 手牌只产出 .card 元素（draggable + data-index），拖拽出牌的事件委托留给 main.js。

// 用 new URL + import.meta.url 解析素材路径：浏览器原生支持，Vite 本地开发也支持。
// 之前用 `import x from '*.png'` 是 Vite 专有语法，GitHub Pages 直接托管源码时
// 浏览器会把 PNG 当 JS 模块加载（MIME 类型错误），导致整个模块加载失败白屏。
const asset = (name) => new URL(`../assets/${name}`, import.meta.url).href;
const coverUrl = asset('cover.png');
const towerArrowUrl = asset('tower-arrow.png');
const towerCannonUrl = asset('tower-cannon.png');
const towerIceUrl = asset('tower-ice.png');
const enemyGruntUrl = asset('enemy-grunt.png');
const enemyRunnerUrl = asset('enemy-runner.png');
const enemyBruteUrl = asset('enemy-brute.png');
const cardArrowTowerUrl = asset('card-arrow-tower.png');
const cardCannonTowerUrl = asset('card-cannon-tower.png');
const cardIceTowerUrl = asset('card-ice-tower.png');
const cardRepairWallUrl = asset('card-repair-wall.png');
const cardRallyUrl = asset('card-rally.png');
const cardHasteUrl = asset('card-haste.png');
const cardBarrageUrl = asset('card-barrage.png');
const cardUpgradeUrl = asset('card-upgrade.png');

/* ------------------------------------------------------------------ 常量 */

const W = 800;
const H = 480;

// 与 assets/README.md 里的色彩规范一致：暗色奇幻、低饱和、厚描边。
const C = {
  ink: '#12101a',
  inkSoft: '#1b1927',
  skyTop: '#1a182c',
  skyBottom: '#3a344c',
  ground: '#2e2c3c',
  groundL: '#3e3b4f',
  stone: '#5c5c6e',
  stoneL: '#7e7e94',
  stoneD: '#3a3a4a',
  gold: '#d6b26a',
  goldL: '#eed294',
  danger: '#f87171',
  ok: '#6ee7b7',
  arrow: '#6ee7b7',
  cannon: '#fca5a5',
  ice: '#93c5fd',
  text: '#e8e6f0',
  textDim: '#9a97ad'
};

// B 还没实现 game.path 时的兜底折线：左入口 → 右侧城墙。
const FALLBACK_PATH = [
  { x: -24, y: 332 },
  { x: 172, y: 332 },
  { x: 172, y: 232 },
  { x: 402, y: 232 },
  { x: 402, y: 338 },
  { x: 618, y: 338 },
  { x: 702, y: 338 }
];

const TOWER_URLS = {
  '1': towerArrowUrl,
  arrow: towerArrowUrl,
  'arrow-tower': towerArrowUrl,
  '箭塔': towerArrowUrl,
  '2': towerCannonUrl,
  cannon: towerCannonUrl,
  'cannon-tower': towerCannonUrl,
  '炮塔': towerCannonUrl,
  '3': towerIceUrl,
  ice: towerIceUrl,
  'ice-tower': towerIceUrl,
  '冰塔': towerIceUrl,
  // ctr2333 原设计的 8 种新塔：没有专属素材，就近复用同类塔图，颜色由 towerColor 区分
  '4': towerArrowUrl, '机枪': towerArrowUrl,
  '5': towerCannonUrl, '火炮': towerCannonUrl,
  '6': towerCannonUrl, '喷火器': towerCannonUrl,
  '7': towerIceUrl, '冰冻激光塔': towerIceUrl,
  '10': towerIceUrl, '毁灭激光': towerIceUrl,
  '11': towerArrowUrl, '重机枪': towerArrowUrl
};

const ENEMY_URLS = {
  grunt: enemyGruntUrl,
  '小兵': enemyGruntUrl,
  runner: enemyRunnerUrl,
  '疾行者': enemyRunnerUrl,
  brute: enemyBruteUrl,
  '重甲兵': enemyBruteUrl
};

const CARD_URLS = {
  'arrow-tower': cardArrowTowerUrl,
  'cannon-tower': cardCannonTowerUrl,
  'ice-tower': cardIceTowerUrl,
  'repair-wall': cardRepairWallUrl,
  'rally': cardRallyUrl,
  'call-to-arms': cardRallyUrl,
  'haste': cardHasteUrl,
  'all-haste': cardHasteUrl,
  'barrage': cardBarrageUrl,
  'fire-cover': cardBarrageUrl,
  'upgrade': cardUpgradeUrl,
  'fortify': cardUpgradeUrl,
  // ctr2333 原设计的 10 张卡：新建塔牌复用同类素材，豆子牌用增益/伤害素材兜底
  'machinegun': cardArrowTowerUrl,
  'artillery': cardCannonTowerUrl,
  'flamethrower': cardBarrageUrl,
  'ice-laser': cardIceTowerUrl,
  'energy-bean': cardHasteUrl,
  'volatile-bean': cardHasteUrl,
  'doom-laser': cardBarrageUrl,
  'heavy-machinegun': cardArrowTowerUrl
};

// 卡牌类型图标（Lucide，ISC 许可，见 assets/icons/）。
const ICONS = {
  tower: '<circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  up: '<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>',
  hammer: '<path d="m15 12-8.373 8.373a1 1 0 1 1-3-3L12 9"/><path d="m18 15 4-4"/><path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/>',
  volume: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  mute: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>'
};

const CARD_TYPE_LABEL = {
  tower: '建塔',
  effect: '效果'
};

/* ------------------------------------------------------------------ 小工具 */

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function alpha(hex, a) {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(255,255,255,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function keyOf(obj) {
  if (!obj) return 'none';
  if (obj.id !== undefined && obj.id !== null) return `id:${obj.id}`;
  if (obj.uid !== undefined) return `uid:${obj.uid}`;
  return obj;
}

// B 的敌人可能还没有 id，这时退化成数组下标，至少能追踪同一帧内的个体。
function enemyKey(enemy, index) {
  if (enemy && enemy.id !== undefined && enemy.id !== null) return `id:${enemy.id}`;
  if (enemy && enemy.uid !== undefined) return `uid:${enemy.uid}`;
  return `idx:${index}`;
}

/* ------------------------------------------------------------------ 全局共享状态 */

const shared = {
  images: {},
  thumbs: {},
  loaded: false,
  installed: false,
  hand: null,          // #hand
  handSig: '',
  handCards: [],
  hud: null,
  canvas: null,
  drag: {
    active: false,
    index: null,
    card: null,
    x: 0,
    y: 0,
    overCanvas: false
  },
  hover: { x: 0, y: 0, inside: false },
  handSource: [],
  sawRealHand: false,
  selectedIndex: null,   // 手机端点选卡牌时的下标（再点战场落点出牌）
  touch: { pointerId: null, startX: 0, startY: 0, moved: false },
  overlayLatch: null,
  overlay: null,
  audio: null,
  muted: false,
  errors: new Set()
};

function loadImage(url) {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
}

function makeThumb(img, size) {
  try {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = false;
    cx.drawImage(img, 0, 0, size, size);
    return c;
  } catch (err) {
    return img;
  }
}

function ensureAssets() {
  if (shared.loaded) return;
  shared.loaded = true;

  // key -> url：同一张图被多个 key 引用（比如 '1' / 'arrow' / '箭塔'），
  // 但只创建一个 <img>，缩略图也按 key 缓存，避免每帧对 512×512 原图做缩放。
  const sources = {
    ...TOWER_URLS,
    ...ENEMY_URLS,
    cover: coverUrl
  };
  Object.keys(CARD_URLS).forEach((k) => {
    sources[`card:${k}`] = CARD_URLS[k];
  });

  // url -> { img, keys:[...] }
  const byUrl = new Map();
  Object.keys(sources).forEach((key) => {
    const url = sources[key];
    let entry = byUrl.get(url);
    if (!entry) {
      const img = loadImage(url);
      entry = { img, keys: [] };
      byUrl.set(url, entry);
      img.addEventListener('load', () => {
        const thumb = makeThumb(img, 160);
        // 同一张图的所有 key 共享同一个缩略图对象
        entry.keys.forEach((k) => {
          shared.thumbs[k] = thumb;
        });
      });
    }
    entry.keys.push(key);
    shared.images[key] = entry.img;
  });
  shared.thumbs.cover = shared.images.cover;
}

/** 取 160px 预缩放版本；没加载好就返回 undefined，让调用方走几何兜底。 */
function sprite(keys) {
  for (const k of keys) {
    const img = shared.images[k];
    if (!img) continue;
    if (!img.complete || img.naturalWidth === 0) continue;
    return shared.thumbs[k] || img;
  }
  return undefined;
}

/* ------------------------------------------------------------------ 画布静态底图 */

function buildBackground(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // 天空
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, C.skyTop);
  sky.addColorStop(1, C.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 星点（固定随机种子）
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 90; i += 1) {
    const x = rnd() * w;
    const y = rnd() * h * 0.44;
    const r = rnd() * 1.4 + 0.4;
    ctx.fillStyle = `rgba(226,226,246,${0.18 + rnd() * 0.55})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 月亮
  const mx = 660;
  const my = 86;
  const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 96);
  halo.addColorStop(0, 'rgba(212,216,236,0.28)');
  halo.addColorStop(1, 'rgba(212,216,236,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - 110, my - 110, 220, 220);
  ctx.fillStyle = '#d7dae8';
  ctx.beginPath();
  ctx.arc(mx, my, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b9bdd0';
  ctx.beginPath();
  ctx.arc(mx - 9, my - 6, 5, 0, Math.PI * 2);
  ctx.arc(mx + 7, my + 8, 7, 0, Math.PI * 2);
  ctx.arc(mx + 10, my - 11, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // 远山剪影
  const hill = (baseY, color, pts) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-40, baseY);
    pts.forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.lineTo(w + 40, baseY);
    ctx.closePath();
    ctx.fill();
  };
  hill(300, '#262436', [[0, 262], [90, 214], [170, 254], [268, 200], [356, 250], [470, 212], [560, 256], [680, 206], [800, 250]]);
  hill(320, '#201e2e', [[0, 292], [110, 250], [212, 286], [330, 244], [430, 288], [560, 248], [690, 290], [800, 258]]);

  // 地面
  const ground = ctx.createLinearGradient(0, 300, 0, h);
  ground.addColorStop(0, '#332f42');
  ground.addColorStop(0.45, C.ground);
  ground.addColorStop(1, '#1d1b28');
  ctx.fillStyle = ground;
  ctx.fillRect(0, 300, w, h - 300);

  // 远处地平线雾
  const fog = ctx.createLinearGradient(0, 288, 0, 348);
  fog.addColorStop(0, 'rgba(120,118,150,0.22)');
  fog.addColorStop(1, 'rgba(120,118,150,0)');
  ctx.fillStyle = fog;
  ctx.fillRect(0, 288, w, 60);

  // 地面颗粒
  for (let i = 0; i < 900; i += 1) {
    const x = rnd() * w;
    const y = 306 + rnd() * (h - 306);
    const v = rnd();
    ctx.fillStyle = v > 0.72 ? 'rgba(150,150,180,0.10)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(Math.floor(x), Math.floor(y), 1 + (v > 0.9 ? 1 : 0), 1);
  }

  // 暗角
  const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.34, w / 2, h / 2, h * 0.92);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(6,5,12,0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  return c;
}

/* ------------------------------------------------------------------ 特效池 */

function createFx() {
  return {
    time: 0,
    particles: [],
    sparks: [],
    flashes: [],
    rings: [],
    floats: [],
    shake: 0,
    wallShake: 0,
    hurt: 0,
    heal: 0,
    enemyHp: new Map(),
    enemyFlash: new Map(),
    enemyPos: new Map(),
    towerCd: new Map(),
    lastWallHp: null,
    lastStatus: '',
    wavePulse: 0
  };
}

function spawnSparks(fx, x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    if (fx.sparks.length > 260) break;
    const ang = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 150;
    fx.sparks.push({
      x,
      y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp - 30,
      life: 0.18 + Math.random() * 0.24,
      max: 0.42,
      color
    });
  }
}

function spawnParticles(fx, x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    if (fx.particles.length > 220) break;
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const sp = 30 + Math.random() * 110;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp * 0.8,
      size: 1.6 + Math.random() * 3,
      life: 0.35 + Math.random() * 0.5,
      max: 0.85,
      color,
      spin: (Math.random() - 0.5) * 8,
      rot: Math.random() * Math.PI
    });
  }
}

function stepFx(fx, dt) {
  fx.time += dt;
  fx.shake = Math.max(0, fx.shake - dt * 3.2);
  fx.wallShake = Math.max(0, fx.wallShake - dt * 2.4);
  fx.hurt = Math.max(0, fx.hurt - dt * 1.8);
  fx.heal = Math.max(0, fx.heal - dt * 1.6);
  fx.wavePulse = Math.max(0, fx.wavePulse - dt * 1.4);

  for (let i = fx.particles.length - 1; i >= 0; i -= 1) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      fx.particles.splice(i, 1);
      continue;
    }
    p.vy += 320 * dt;
    p.vx *= 0.985;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.spin * dt;
  }
  for (let i = fx.sparks.length - 1; i >= 0; i -= 1) {
    const s = fx.sparks[i];
    s.life -= dt;
    if (s.life <= 0) {
      fx.sparks.splice(i, 1);
      continue;
    }
    s.vy += 210 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= 0.94;
  }
  for (let i = fx.flashes.length - 1; i >= 0; i -= 1) {
    const f = fx.flashes[i];
    f.life -= dt;
    if (f.life <= 0) fx.flashes.splice(i, 1);
  }
  for (let i = fx.rings.length - 1; i >= 0; i -= 1) {
    const r = fx.rings[i];
    r.life -= dt;
    if (r.life <= 0) fx.rings.splice(i, 1);
  }
  for (let i = fx.floats.length - 1; i >= 0; i -= 1) {
    const f = fx.floats[i];
    f.life -= dt;
    f.y -= dt * 26;
    if (f.life <= 0) fx.floats.splice(i, 1);
  }

  // 受击闪白必须自己衰减，否则敌人会一直停在白闪状态。
  fx.enemyFlash.forEach((v, key) => {
    const next = v - dt * 5.5;
    if (next <= 0) fx.enemyFlash.delete(key);
    else fx.enemyFlash.set(key, next);
  });
}

/* ------------------------------------------------------------------ 数据整理 */

/** 只保留坐标都有限的折线点，避免 NaN 渗进 Canvas 渐变 / 圆弧调用。 */
function sanitizePath(raw) {
  if (!Array.isArray(raw)) return null;
  const pts = raw.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length !== raw.length) return null; // 含坏点就整条弃用，走兜底路径
  return pts.length >= 2 ? pts : null;
}

/** 丢掉数组里的 null / 非对象元素，渲染层不替 B/C 做业务校验，只保证不炸。 */
function sanitizeList(raw) {
  return Array.isArray(raw) ? raw.filter((item) => item && typeof item === 'object') : [];
}

function normalizeState(game, cards) {
  const g = game || {};
  const cs = cards || {};
  return {
    path: sanitizePath(g.path) || FALLBACK_PATH,
    wallHp: Number.isFinite(g.wallHp) ? g.wallHp : 20,
    maxWallHp: Number.isFinite(g.maxWallHp) && g.maxWallHp > 0 ? g.maxWallHp : 20,
    wave: Number.isFinite(g.wave) ? g.wave : 0,
    maxWave: Number.isFinite(g.maxWave) && g.maxWave > 0 ? g.maxWave : 10,
    gold: Number.isFinite(g.gold) ? g.gold : 0,
    status: typeof g.status === 'string' ? g.status : 'ready',
    towers: sanitizeList(g.towers),
    enemies: sanitizeList(g.enemies),
    projectiles: sanitizeList(g.projectiles),
    hand: sanitizeList(cs.hand),
    energy: Number.isFinite(cs.energy) ? cs.energy : 0,
    maxEnergy: Number.isFinite(cs.maxEnergy) && cs.maxEnergy > 0 ? cs.maxEnergy : 3
  };
}

/* ------------------------------------------------------------------ 战场绘制 */

function pathLength(path) {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  return total;
}

function pointOnPath(path, dist) {
  let rest = dist;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (rest <= seg || i === path.length - 1) {
      const t = seg === 0 ? 0 : clamp(rest / seg, 0, 1);
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    rest -= seg;
  }
  return { x: path[path.length - 1].x, y: path[path.length - 1].y, angle: 0 };
}

function tracePath(ctx, path) {
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i += 1) ctx.lineTo(path[i].x, path[i].y);
}

function drawPath(ctx, path, time) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 路基投影
  tracePath(ctx, path);
  ctx.strokeStyle = 'rgba(8,7,14,0.55)';
  ctx.lineWidth = 58;
  ctx.stroke();

  // 泥土边
  tracePath(ctx, path);
  ctx.strokeStyle = '#3b3648';
  ctx.lineWidth = 52;
  ctx.stroke();

  // 路面
  tracePath(ctx, path);
  ctx.strokeStyle = '#4a4560';
  ctx.lineWidth = 44;
  ctx.stroke();

  // 中央亮面
  tracePath(ctx, path);
  ctx.strokeStyle = '#565073';
  ctx.lineWidth = 30;
  ctx.stroke();

  // 路缘高光
  tracePath(ctx, path);
  ctx.strokeStyle = 'rgba(140,134,170,0.28)';
  ctx.lineWidth = 47;
  ctx.stroke();

  // 内侧压暗，让路面显得凹下去
  tracePath(ctx, path);
  ctx.strokeStyle = 'rgba(28,25,42,0.45)';
  ctx.lineWidth = 38;
  ctx.stroke();

  // 中央踏板
  tracePath(ctx, path);
  ctx.strokeStyle = 'rgba(88,82,114,0.9)';
  ctx.lineWidth = 26;
  ctx.stroke();

  // 行进虚线（朝城墙方向流动）
  tracePath(ctx, path);
  ctx.strokeStyle = 'rgba(214,178,106,0.32)';
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 26]);
  ctx.lineDashOffset = -time * 46;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPathDetails(ctx, path, time) {
  const len = pathLength(path);
  if (len <= 0) return;
  ctx.save();
  // 方向箭头
  const step = 76;
  const offset = (time * 26) % step;
  for (let d = offset; d < len - 10; d += step) {
    const p = pointOnPath(path, d);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = 'rgba(226,222,244,0.30)';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // 路边碎石
  let seed = 77;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 44; i += 1) {
    const d = rnd() * len;
    const p = pointOnPath(path, d);
    const side = rnd() > 0.5 ? 1 : -1;
    const off = 26 + rnd() * 22;
    const x = p.x - Math.sin(p.angle) * off * side;
    const y = p.y + Math.cos(p.angle) * off * side;
    const r = 1 + rnd() * 2.6;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(140,136,166,0.42)' : 'rgba(20,18,30,0.55)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.6, r, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPortal(ctx, path, time) {
  const start = path[0];
  const p = pointOnPath(path, 6);
  const x = Math.max(14, start.x);
  const y = start.y;
  ctx.save();
  ctx.translate(x, y);
  const pulse = 0.6 + Math.sin(time * 2.4) * 0.18;
  const grd = ctx.createRadialGradient(0, 0, 4, 0, 0, 52);
  grd.addColorStop(0, `rgba(190,150,255,${0.30 * pulse})`);
  grd.addColorStop(1, 'rgba(120,90,200,0)');
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(196,166,255,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 34, p.angle * 0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function wallMetrics(path) {
  const last = path[path.length - 1];
  // 城墙整体左移，避免高塔盖住上方通道；底部仍对齐路径终点。
  const x = clamp(last.x - 44, 24, W - 30);
  const y = last.y;
  return { x, y, top: y - 104, bottom: y + 72 };
}

function drawWall(ctx, state, fx, time) {
  const { x, y, top, bottom } = wallMetrics(state.path);
  const ratio = clamp(state.wallHp / state.maxWallHp, 0, 1);
  const shake = fx.wallShake;
  const sx = shake > 0 ? Math.sin(time * 90) * shake * 5 : 0;
  const sy = shake > 0 ? Math.cos(time * 74) * shake * 3 : 0;

  ctx.save();
  ctx.translate(sx, sy);

  const width = 46;
  const left = x - width / 2;

  // 城墙投影
  ctx.fillStyle = 'rgba(6,5,12,0.5)';
  ctx.beginPath();
  ctx.ellipse(x + 8, bottom + 8, 46, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // 墙体
  const bodyGrad = ctx.createLinearGradient(left, 0, left + width, 0);
  bodyGrad.addColorStop(0, '#4a4a5e');
  bodyGrad.addColorStop(0.55, '#5e5e74');
  bodyGrad.addColorStop(1, '#3a3a4a');
  ctx.fillStyle = bodyGrad;
  roundRect(ctx, left, top, width, bottom - top, 5);
  ctx.fill();

  // 顶面
  ctx.fillStyle = '#6e6e86';
  roundRect(ctx, left - 6, top - 10, width + 12, 14, 4);
  ctx.fill();

  // 砖缝
  ctx.strokeStyle = 'rgba(18,16,26,0.55)';
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 14; row += 1) {
    const yy = top + 12 + row * 15;
    if (yy > bottom - 4) break;
    ctx.beginPath();
    ctx.moveTo(left + 1, yy);
    ctx.lineTo(left + width - 1, yy);
    ctx.stroke();
    const mid = left + (row % 2 === 0 ? width * 0.42 : width * 0.62);
    ctx.beginPath();
    ctx.moveTo(mid, yy);
    ctx.lineTo(mid, Math.min(yy + 15, bottom - 2));
    ctx.stroke();
  }

  // 城垛
  for (let i = 0; i < 3; i += 1) {
    const bx = left - 4 + i * 18;
    ctx.fillStyle = '#7a7a92';
    roundRect(ctx, bx, top - 22, 13, 16, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(ctx, bx, top - 22, 13, 5, 3);
    ctx.fill();
  }

  // 破损：血越少裂越多
  const cracks = Math.round((1 - ratio) * 5);
  ctx.strokeStyle = 'rgba(12,10,20,0.85)';
  ctx.lineWidth = 2;
  let cs = 991;
  const crnd = () => {
    cs = (cs * 1103515245 + 12345) & 0x7fffffff;
    return cs / 0x7fffffff;
  };
  for (let i = 0; i < cracks; i += 1) {
    let cx = left + 6 + crnd() * (width - 12);
    let cy = top + 20 + crnd() * (bottom - top - 50);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 4; s += 1) {
      cx += (crnd() - 0.5) * 12;
      cy += 8 + crnd() * 10;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // 火把
  for (const ty of [top + 52, bottom - 46]) {
    ctx.fillStyle = '#3a3a4a';
    roundRect(ctx, left - 12, ty - 4, 10, 9, 2);
    ctx.fill();
    const flick = 0.72 + Math.sin(time * 9 + ty) * 0.18 + Math.sin(time * 21) * 0.06;
    const g = ctx.createRadialGradient(left - 7, ty, 2, left - 7, ty, 34);
    g.addColorStop(0, `rgba(255,196,110,${0.5 * flick})`);
    g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(left - 7, ty, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,214,140,${0.9 * flick})`;
    ctx.beginPath();
    ctx.ellipse(left - 7, ty - 3, 3.4, 6.4 * flick, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 受击红晕
  if (fx.hurt > 0.01) {
    const hg = ctx.createRadialGradient(x, (top + bottom) / 2, 10, x, (top + bottom) / 2, 90);
    hg.addColorStop(0, `rgba(248,113,113,${0.34 * fx.hurt})`);
    hg.addColorStop(1, 'rgba(248,113,113,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(x, (top + bottom) / 2, 90, 0, Math.PI * 2);
    ctx.fill();
  }

  // 修补绿光
  if (fx.heal > 0.01) {
    const hg = ctx.createRadialGradient(x, (top + bottom) / 2, 8, x, (top + bottom) / 2, 84);
    hg.addColorStop(0, `rgba(110,231,183,${0.26 * fx.heal})`);
    hg.addColorStop(1, 'rgba(110,231,183,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(x, (top + bottom) / 2, 84, 0, Math.PI * 2);
    ctx.fill();
  }

  // 城墙血条
  const barW = 74;
  const barX = x - barW / 2;
  const barY = top - 42;
  ctx.fillStyle = 'rgba(10,9,16,0.78)';
  roundRect(ctx, barX - 1, barY - 1, barW + 2, 10, 4);
  ctx.fill();
  const barColor = ratio > 0.55 ? '#6ee7b7' : ratio > 0.28 ? '#fbbf24' : '#f87171';
  ctx.fillStyle = barColor;
  roundRect(ctx, barX, barY, Math.max(2, barW * ratio), 8, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1;
  roundRect(ctx, barX - 1, barY - 1, barW + 2, 10, 4);
  ctx.stroke();

  ctx.fillStyle = C.text;
  ctx.font = '600 11px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`${state.wallHp} / ${state.maxWallHp}`, x, barY - 4);

  ctx.restore();
}

// ctr2333 原设计 11 种塔的主题色（与 data/towers.json 的 color 一致）
const TOWER_COLORS = {
  '1': '#6ee7b7', '2': '#fca5a5', '3': '#93c5fd',
  '4': '#e8d3a0', '5': '#c9a2a2', '6': '#f5b883',
  '7': '#93c5fd', '8': '#f3e98a', '9': '#d98fe0',
  '10': '#f87171', '11': '#fbbf24'
};

function towerColor(tower) {
  const id = String(tower.configId ?? tower.id ?? '');
  if (TOWER_COLORS[id]) return TOWER_COLORS[id];
  if (tower.color) return tower.color;
  if (id.includes('cannon') || id === '2') return C.cannon;
  if (id.includes('ice') || id === '3') return C.ice;
  return C.arrow;
}

function towerSpriteKeys(tower) {
  const id = tower.configId ?? tower.id;
  const keys = [];
  if (id !== undefined) keys.push(String(id));
  const name = tower.name ?? tower.config?.name;
  if (name) keys.push(String(name));
  return keys;
}

function drawTowerShape(ctx, x, y, color) {
  // 几何兜底：素材没加载出来也能看清塔的位置。
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(6,5,12,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 14, 24, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#565068';
  roundRect(ctx, -18, -14, 36, 30, 5);
  ctx.fill();
  ctx.fillStyle = '#6c6684';
  roundRect(ctx, -22, -22, 44, 12, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -28, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = alpha(color, 0.28);
  ctx.beginPath();
  ctx.arc(0, 10, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTowers(ctx, state, fx, time) {
  const hover = shared.hover;
  state.towers.forEach((tower) => {
    const x = Number.isFinite(tower.x) ? tower.x : 0;
    const y = Number.isFinite(tower.y) ? tower.y : 0;
    const color = towerColor(tower);
    const img = sprite(towerSpriteKeys(tower));
    const isHover =
      hover.inside && Math.hypot(hover.x - x, hover.y - (y - 8)) < 30;

    // 射程圈（悬停时）
    if (isHover) {
      const range = Number.isFinite(tower.range) ? tower.range : tower.config?.range ?? 120;
      ctx.save();
      ctx.fillStyle = alpha(color, 0.09);
      ctx.strokeStyle = alpha(color, 0.55);
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -time * 20;
      ctx.beginPath();
      ctx.arc(x, y, range, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 投影
    ctx.fillStyle = 'rgba(6,5,12,0.42)';
    ctx.beginPath();
    ctx.ellipse(x, y + 16, 24, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    if (img) {
      // 塔基对齐落点：素材底部压到 y + 12，视觉上「站在」格子上。
      const size = 72;
      ctx.drawImage(img, x - size / 2, y + 12 - size, size, size);
    } else {
      drawTowerShape(ctx, x, y - 12, color);
    }

    // 等级 / 攻速提升标记
    const lvl = Number.isFinite(tower.level) ? tower.level : 0;
    if (lvl > 0) {
      ctx.fillStyle = C.gold;
      ctx.font = '700 10px "Microsoft YaHei", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${lvl}`, x + 20, y - 30);
    }
  });
}

function enemyInfo(enemy) {
  const id = String(enemy.configId ?? enemy.id ?? '');
  if (id.includes('brute') || id.includes('重甲')) return { size: 62, color: '#a78bfa' };
  if (id.includes('runner') || id.includes('疾行')) return { size: 52, color: '#fb923c' };
  if (id.includes('grunt') || id.includes('小兵')) return { size: 50, color: '#facc15' };
  return { size: 50, color: C.arrow };
}

function enemySpriteKeys(enemy) {
  const keys = [];
  const id = enemy.configId ?? enemy.id;
  if (id !== undefined) {
    keys.push(String(id));
    const short = String(id).split('-')[0];
    keys.push(short);
  }
  if (enemy.name) keys.push(String(enemy.name));
  return keys;
}

function drawEnemies(ctx, state, fx, time) {
  // 按 y 排序只影响前后遮挡；用原数组下标做兜底 key，和 detectChanges 保持一致。
  const order = state.enemies.map((enemy, index) => ({ enemy, index }));
  order.sort((a, b) => (a.enemy.y ?? 0) - (b.enemy.y ?? 0));
  order.forEach(({ enemy, index }) => {
    const x = Number.isFinite(enemy.x) ? enemy.x : 0;
    const y = Number.isFinite(enemy.y) ? enemy.y : 0;
    const info = enemyInfo(enemy);
    const img = sprite(enemySpriteKeys(enemy));
    const size = info.size;
    const flash = fx.enemyFlash.get(enemyKey(enemy, index)) || 0;
    const maxHp = Number.isFinite(enemy.maxHp) && enemy.maxHp > 0 ? enemy.maxHp : Number.isFinite(enemy.hp) ? enemy.hp : 1;
    const hp = Number.isFinite(enemy.hp) ? enemy.hp : maxHp;
    const ratio = clamp(hp / maxHp, 0, 1);
    const slowed = enemy.slowUntil || enemy.slowed || enemy.slow;

    // 投影
    ctx.fillStyle = 'rgba(6,5,12,0.40)';
    ctx.beginPath();
    ctx.ellipse(x, y + 6, size * 0.32, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();

    if (img) {
      ctx.drawImage(img, x - size / 2, y + 14 - size, size, size);
    } else {
      ctx.fillStyle = info.color;
      ctx.beginPath();
      ctx.arc(x, y - size * 0.3, size * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 减速冰霜
    if (slowed) {
      ctx.fillStyle = 'rgba(147,197,253,0.26)';
      ctx.beginPath();
      ctx.ellipse(x, y - size * 0.22, size * 0.34, size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(147,197,253,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, y - size * 0.22, size * 0.34, size * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 受击闪白
    if (flash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(flash, 0, 1) * 0.75;
      ctx.globalCompositeOperation = 'lighter';
      if (img) {
        ctx.drawImage(img, x - size / 2, y + 14 - size, size, size);
      } else {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, y - size * 0.3, size * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 血条
    if (ratio < 0.999) {
      const bw = size * 0.66;
      const bx = x - bw / 2;
      const by = y - size * 0.86;
      ctx.fillStyle = 'rgba(8,7,14,0.82)';
      roundRect(ctx, bx - 1, by - 1, bw + 2, 6, 2);
      ctx.fill();
      ctx.fillStyle = ratio > 0.5 ? '#7ee787' : ratio > 0.25 ? '#fbbf24' : '#f87171';
      roundRect(ctx, bx, by, Math.max(1.5, bw * ratio), 4, 2);
      ctx.fill();
    }
  });
}

function drawProjectiles(ctx, state, fx) {
  state.projectiles.forEach((p) => {
    const x = Number.isFinite(p.x) ? p.x : 0;
    const y = Number.isFinite(p.y) ? p.y : 0;
    const tx = Number.isFinite(p.targetX) ? p.targetX : x;
    const ty = Number.isFinite(p.targetY) ? p.targetY : y;
    const ang = Math.atan2(ty - y, tx - x);
    const isCannon = Number.isFinite(p.damage) && p.damage >= 15;
    const color = isCannon ? C.cannon : C.arrow;
    const len = 16;

    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    grad.addColorStop(0, alpha(color, 0.85));
    grad.addColorStop(1, alpha(color, 0));
    ctx.strokeStyle = grad;
    ctx.lineWidth = isCannon ? 5 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    ctx.fillStyle = alpha(color, 0.24);
    ctx.beginPath();
    ctx.arc(x, y, isCannon ? 9 : 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7e6';
    ctx.beginPath();
    ctx.arc(x, y, isCannon ? 3.2 : 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function drawFx(ctx, fx) {
  // 枪口闪光
  fx.flashes.forEach((f) => {
    const t = clamp(f.life / f.max, 0, 1);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.globalAlpha = t;
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 22);
    g.addColorStop(0, 'rgba(255,240,200,0.95)');
    g.addColorStop(0.4, alpha(f.color, 0.55));
    g.addColorStop(1, alpha(f.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(16, -2.4);
    ctx.lineTo(16, 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  // 冲击环
  fx.rings.forEach((r) => {
    const t = 1 - r.life / r.max;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.8;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3 * (1 - t) + 1;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r0 + t * r.r1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  // 火花
  fx.sparks.forEach((s) => {
    const t = clamp(s.life / s.max, 0, 1);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
    ctx.stroke();
    ctx.restore();
  });

  // 碎片
  fx.particles.forEach((p) => {
    const t = clamp(p.life / p.max, 0, 1);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
    ctx.restore();
  });

  // 飘字
  fx.floats.forEach((f) => {
    const t = clamp(f.life / f.max, 0, 1);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.fillStyle = f.color;
    ctx.font = `700 ${f.size || 13}px "Microsoft YaHei", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  });
}

function drawCanvasHud(ctx, state, fx, time) {
  // 金币：HUD 里没有对应元素，画在画布左上，不抢 #hud 的 DOM。
  ctx.save();
  ctx.font = '700 15px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // 徽章宽度跟随数字长度，金币涨到三位数也不会溢出边框。
  const goldText = String(Math.max(0, Math.round(state.gold)));
  const textW = ctx.measureText(goldText).width;
  const badgeW = Math.max(96, 66 + textW);

  ctx.fillStyle = 'rgba(12,11,20,0.62)';
  roundRect(ctx, 14, 12, badgeW, 30, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214,178,106,0.35)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 14, 12, badgeW, 30, 8);
  ctx.stroke();

  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.arc(34, 27, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8a6a2f';
  ctx.beginPath();
  ctx.arc(34, 27, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.goldL;
  ctx.fillText(goldText, 52, 28);
  ctx.restore();

  // 波次脉冲提示
  if (fx.wavePulse > 0.01) {
    ctx.save();
    ctx.globalAlpha = fx.wavePulse;
    ctx.fillStyle = C.text;
    ctx.font = '700 26px "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 12;
    ctx.fillText(`第 ${state.wave} 波`, W / 2, 76);
    ctx.restore();
  }

  // 准备状态的操作提示
  if (state.status === 'ready' && state.towers.length === 0) {
    ctx.save();
    const bob = Math.sin(time * 2) * 3;
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = 'rgba(12,11,20,0.6)';
    roundRect(ctx, W / 2 - 148, H - 58 + bob, 296, 32, 9);
    ctx.fill();
    ctx.fillStyle = C.textDim;
    ctx.font = '600 14px "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('拖拽手牌到战场空位建造防御塔', W / 2, H - 42 + bob);
    ctx.restore();
  }
}

function drawGhost(ctx, state, time) {
  if (!shared.drag.active) return;
  const card = shared.drag.card;
  if (!card) return;
  if (!shared.drag.overCanvas) return;
  // dpsBuff（能量豆）也是「指定塔」类卡牌：拖到塔附近才有效。
  const isTargetCard = card.effect === 'upgrade' || card.effect === 'dpsBuff';
  if (card.type === 'effect' && !isTargetCard) return;

  const { x, y } = shared.drag;
  if (!shared.drag.x && !shared.drag.y) return;

  const onTower = state.towers.some((t) => Math.hypot((t.x ?? 0) - x, (t.y ?? 0) - y) < 34);
  const onPath = distanceToPath(state.path, x, y) < 40;
  const valid = isTargetCard ? onTower : !onTower && !onPath;
  const color = valid ? C.ok : C.danger;

  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.setLineDash([6, 6]);
  ctx.lineDashOffset = -time * 18;
  ctx.strokeStyle = alpha(color, 0.9);
  ctx.lineWidth = 2;
  ctx.fillStyle = alpha(color, 0.10);
  ctx.beginPath();
  ctx.arc(x, y, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 射程预示
  const range = Number.isFinite(card.range) ? card.range : card.value === 2 ? 100 : 120;
  ctx.setLineDash([4, 8]);
  ctx.strokeStyle = alpha(color, 0.42);
  ctx.beginPath();
  ctx.arc(x, y, range, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 半透明塔预览
  const img = sprite(cardSpriteKeys(card));
  ctx.globalAlpha = 0.55;
  if (img) {
    const size = 72;
    ctx.drawImage(img, x - size / 2, y + 12 - size, size, size);
  } else {
    drawTowerShape(ctx, x, y - 12, color);
  }
  ctx.restore();
}

function distanceToPath(path, x, y) {
  let best = Infinity;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / len2, 0, 1);
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    best = Math.min(best, Math.hypot(x - px, y - py));
  }
  return best;
}

function cardSpriteKeys(card) {
  const id = String(card.id ?? '');
  const keys = [];
  if (TOWER_URLS[id]) keys.push(id);
  const v = card.value;
  if (v !== undefined) keys.push(String(v));
  const effect = String(card.effect ?? '');
  if (effect === 'placeTower') keys.push(id.includes('ice') ? '3' : id.includes('cannon') ? '2' : '1');
  return keys;
}

/* ------------------------------------------------------------------ 状态变化 → 特效 */

function detectChanges(fx, state, dt) {
  // 城墙
  if (fx.lastWallHp === null) fx.lastWallHp = state.wallHp;
  if (state.wallHp < fx.lastWallHp) {
    fx.wallShake = 1;
    fx.hurt = 1;
    const { x, y } = wallMetrics(state.path);
    spawnParticles(fx, x, y, '#7a7a92', 16);
    playSound('wallHit');
  } else if (state.wallHp > fx.lastWallHp) {
    fx.heal = 1;
    playSound('heal');
  }
  fx.lastWallHp = state.wallHp;

  // 敌人：掉血 / 减速 / 死亡
  const seen = new Set();
  const prevCount = fx.enemyHp.size;
  state.enemies.forEach((enemy, index) => {
    const key = enemyKey(enemy, index);
    seen.add(key);
    const hp = Number.isFinite(enemy.hp) ? enemy.hp : 0;
    const prev = fx.enemyHp.get(key);
    if (prev !== undefined && hp < prev - 0.01) {
      fx.enemyFlash.set(key, 1);
      spawnSparks(fx, enemy.x ?? 0, (enemy.y ?? 0) - 10, '#fff1c9', 5);
    }
    fx.enemyHp.set(key, hp);
    fx.enemyPos.set(key, {
      x: enemy.x ?? 0,
      y: enemy.y ?? 0,
      color: enemyInfo(enemy).color,
      size: enemyInfo(enemy).size
    });
  });

  // 消失的敌人 = 击杀（波次切换时整体清空则跳过，避免误报）
  const stale = [];
  fx.enemyHp.forEach((_v, key) => {
    if (!seen.has(key)) stale.push(key);
  });
  // 一帧内整批消失（换波 / 重置）不当作击杀，避免刷屏粒子。
  const wholeWaveCleared = state.enemies.length === 0 && prevCount > 1;
  stale.forEach((key) => {
    fx.enemyHp.delete(key);
    fx.enemyFlash.delete(key);
    const pos = fx.enemyPos.get(key);
    fx.enemyPos.delete(key);
    if (!pos || wholeWaveCleared) return;
    spawnParticles(fx, pos.x, pos.y - pos.size * 0.3, pos.color, 14);
    spawnSparks(fx, pos.x, pos.y - pos.size * 0.3, '#fff6d8', 8);
    fx.rings.push({ x: pos.x, y: pos.y - 12, r0: 4, r1: 26, life: 0.3, max: 0.3, color: alpha(pos.color, 0.8) });
    playSound('kill');
  });

  // 塔开火：cooldown 被重置回高位 = 刚打出一发
  state.towers.forEach((tower) => {
    const key = keyOf(tower);
    const cd = Number.isFinite(tower.cooldown) ? tower.cooldown : null;
    const prev = fx.towerCd.get(key);
    if (cd !== null && prev !== null && prev !== undefined) {
      if (cd > prev + 0.04) {
        const x = tower.x ?? 0;
        const y = (tower.y ?? 0) - 26;
        const target = nearestEnemy(state.enemies, tower);
        const ang = target ? Math.atan2((target.y ?? 0) - y, (target.x ?? 0) - x) : -Math.PI / 2;
        const color = towerColor(tower);
        fx.flashes.push({ x: x + Math.cos(ang) * 16, y: y + Math.sin(ang) * 16, angle: ang, life: 0.12, max: 0.12, color });
        playSound(towerColor(tower) === C.cannon ? 'cannon' : 'shoot');
      }
    }
    if (cd !== null) fx.towerCd.set(key, cd);
  });

  // 波次变化
  if (fx.wavePulse <= 0 && state.wave !== (fx.lastWave ?? state.wave)) {
    fx.wavePulse = 1.2;
    playSound('wave');
  }
  fx.lastWave = state.wave;

  // 胜负
  const status = state.status;
  if (status !== fx.lastStatus) {
    if (status === 'won') {
      playSound('win');
    } else if (status === 'lost') {
      playSound('lose');
    }
    fx.lastStatus = status;
  }
}

function nearestEnemy(enemies, tower) {
  let best = null;
  let bestD = Infinity;
  const tx = tower.x ?? 0;
  const ty = tower.y ?? 0;
  for (const e of enemies) {
    const d = Math.hypot((e.x ?? 0) - tx, (e.y ?? 0) - ty);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ HUD（只改样式，不写文字） */

function syncHud(state) {
  const hud = shared.hud || document.querySelector('#hud');
  shared.hud = hud;
  if (!hud) return;

  const hpRatio = clamp(state.wallHp / state.maxWallHp, 0, 1);
  const energyRatio = clamp(state.energy / state.maxEnergy, 0, 1);
  const waveRatio = clamp(state.wave / state.maxWave, 0, 1);

  hud.style.setProperty('--hp-ratio', hpRatio.toFixed(3));
  hud.style.setProperty('--energy-ratio', energyRatio.toFixed(3));
  hud.style.setProperty('--wave-ratio', waveRatio.toFixed(3));

  hud.classList.toggle('is-critical', hpRatio <= 0.3 && state.wallHp > 0);

  const body = document.body;
  if (body) {
    body.classList.toggle('lw-status-ready', state.status === 'ready');
    body.classList.toggle('lw-status-running', state.status === 'running');
    body.classList.toggle('lw-status-won', state.status === 'won');
    body.classList.toggle('lw-status-lost', state.status === 'lost');
  }
}

/* ------------------------------------------------------------------ 手牌 DOM */

const EFFECT_LABELS = {
  placeTower: '建塔',
  healWall: '修补',
  gainEnergy: '费用',
  haste: '增益',
  barrage: '伤害',
  upgrade: '升级',
  dpsBuff: '增益',
  hasteTowers: '增益',
  nukeEnemies: '伤害',
  upgradeTower: '升级'
};

function cardTypeLabel(card) {
  if (card.type === 'tower') return CARD_TYPE_LABEL.tower;
  return EFFECT_LABELS[card.effect] || CARD_TYPE_LABEL.effect;
}

function cardIcon(card) {
  if (card.effect === 'placeTower' || card.type === 'tower') return ICONS.tower;
  if (card.effect === 'healWall') return ICONS.shield;
  if (card.effect === 'gainEnergy') return ICONS.zap;
  if (card.effect === 'haste' || card.effect === 'hasteTowers') return ICONS.gauge;
  if (card.effect === 'barrage' || card.effect === 'nukeEnemies') return ICONS.flame;
  if (card.effect === 'upgrade' || card.effect === 'upgradeTower') return ICONS.up;
  if (card.effect === 'dpsBuff') return ICONS.zap;
  return ICONS.layers;
}

function cardArt(card) {
  const id = String(card.id ?? '');
  if (CARD_URLS[id]) return CARD_URLS[id];
  if (/(arrow|箭)/.test(id)) return cardArrowTowerUrl;
  if (/(cannon|炮)/.test(id)) return cardCannonTowerUrl;
  if (/(ice|冰)/.test(id)) return cardIceTowerUrl;
  if (/(repair|heal|修)/.test(id)) return cardRepairWallUrl;
  if (/(rally|召)/.test(id)) return cardRallyUrl;
  if (/(haste|速)/.test(id)) return cardHasteUrl;
  if (/(barrage|cover|火力)/.test(id)) return cardBarrageUrl;
  if (/(upgrade|fortify|工事)/.test(id)) return cardUpgradeUrl;
  return coverUrl;
}

// C 的 cards.json 还没填满 8 张时，给个示例手牌，方便 A 看界面；有真牌就不出现。
const DEMO_HAND = [
  { id: 'arrow-tower', name: '箭塔', cost: 2, type: 'tower', effect: 'placeTower', value: 1, description: '在空位建造一座箭塔，射速快。' },
  { id: 'cannon-tower', name: '炮塔', cost: 4, type: 'tower', effect: 'placeTower', value: 2, description: '范围伤害，对成群敌人有效。' },
  { id: 'ice-tower', name: '冰塔', cost: 3, type: 'tower', effect: 'placeTower', value: 3, description: '减速 40%，持续 2 秒。' },
  { id: 'repair-wall', name: '修补城墙', cost: 1, type: 'effect', effect: 'healWall', value: 3, description: '恢复 3 点城防值。' }
];

function buildCardElement(card, index, energy, demo) {
  const cost = Number.isFinite(card.cost) ? card.cost : 0;
  const affordable = cost <= energy;

  const el = document.createElement('article');
  el.className = 'card';
  if (!affordable) el.classList.add('is-locked');
  if (demo) el.classList.add('is-demo');
  el.draggable = true;
  el.dataset.index = String(index);
  el.dataset.type = card.type === 'tower' ? 'tower' : 'effect';
  el.dataset.cardId = String(card.id ?? '');
  el.dataset.effect = String(card.effect ?? '');
  if (card.value !== undefined) el.dataset.value = String(card.value);
  el.setAttribute('aria-label', `${card.name ?? '卡牌'}，费用 ${cost}`);
  el.style.setProperty('--i', String(index));

  const art = document.createElement('div');
  art.className = 'card-art';
  const img = document.createElement('img');
  img.src = cardArt(card);
  img.alt = '';
  img.draggable = false;
  img.loading = 'lazy';
  art.appendChild(img);

  const costEl = document.createElement('span');
  costEl.className = 'card-cost';
  costEl.textContent = String(cost);

  const body = document.createElement('div');
  body.className = 'card-body';
  const name = document.createElement('h3');
  name.className = 'card-name';
  name.textContent = String(card.name ?? '未知卡牌');
  const desc = document.createElement('p');
  desc.className = 'card-desc';
  desc.textContent = String(card.description ?? '');
  body.append(name, desc);

  const type = document.createElement('div');
  type.className = 'card-type';
  type.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cardIcon(card)}</svg><span></span>`;
  type.querySelector('span').textContent = cardTypeLabel(card);

  if (demo) {
    const tag = document.createElement('span');
    tag.className = 'card-demo-tag';
    tag.textContent = '示例';
    tag.title = '等待 C 组接入 cards.json 后自动消失';
    el.appendChild(tag);
  }

  el.append(art, costEl, body, type);
  return el;
}

function clearSelection() {
  shared.selectedIndex = null;
  if (shared.handCards) shared.handCards.forEach((el) => el.classList.remove('is-selected'));
  document.body.classList.remove('lw-selected-card');
}

function syncHand(state, cards) {
  const hand = shared.hand || document.querySelector('#hand');
  shared.hand = hand;
  if (!hand) return;

  // 示例手牌只在「C 组还没接入」时出现：一旦真手牌出现过一次，就永不再回退，
  // 否则玩家打光手牌时会凭空看到 4 张假牌。
  if (state.hand.length > 0) shared.sawRealHand = true;
  const demo = state.hand.length === 0 && !shared.sawRealHand;
  const source = demo ? DEMO_HAND : state.hand;
  const energy = state.energy;
  shared.handSource = source;
  // 签名只描述「手牌内容」，不含费用：费用变化只切换 is-locked，不重建 DOM。
  const sig = [demo ? 'demo' : 'real', source.map((c) => `${c.id}:${c.cost}:${c.name}`).join('|')].join('#');

  if (sig === shared.handSig) {
    // 只刷新可负担状态，不重建 DOM（避免拖拽中途被打断）
    if (!shared.drag.active) {
      shared.handCards.forEach((el, i) => {
        const c = source[i];
        if (!c) return;
        el.classList.toggle('is-locked', (c.cost ?? 0) > energy);
      });
      // 手牌变少后旧的选中下标可能越界，及时清掉，免得点战场时瞄到不存在的牌。
      if (shared.selectedIndex !== null && shared.selectedIndex >= source.length) clearSelection();
    }
    return;
  }
  if (shared.drag.active) return;

  clearSelection();
  shared.handSig = sig;
  shared.handCards = [];
  hand.textContent = '';
  hand.classList.toggle('is-demo', demo);
  hand.dataset.count = String(source.length);

  const frag = document.createDocumentFragment();
  source.forEach((card, i) => {
    const el = buildCardElement(card, i, energy, demo);
    shared.handCards.push(el);
    frag.appendChild(el);
  });
  hand.appendChild(frag);

  if (demo) {
    const hint = document.createElement('p');
    hint.className = 'hand-hint';
    hint.textContent = '示例手牌 · 等 C 组 cards.json 接入后自动替换';
    hand.appendChild(hint);
  }
}

/* ------------------------------------------------------------------ 拖拽 / 悬停交互（纯视觉） */

function clientToCanvas(clientX, clientY) {
  const canvas = shared.canvas || document.querySelector('#battlefield');
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  const sx = rect.width ? canvas.width / rect.width : 1;
  const sy = rect.height ? canvas.height / rect.height : 1;
  return { x: (clientX - rect.left) * sx, y: (clientY - rect.top) * sy };
}

function installGlobalListeners() {
  if (shared.installed) return;
  shared.installed = true;

  document.addEventListener(
    'dragstart',
    (event) => {
      const cardEl = event.target && event.target.closest ? event.target.closest('.card') : null;
      if (!cardEl) return;
      const index = Number(cardEl.dataset.index);
      const source = shared.handSource || [];
      shared.drag.active = true;
      shared.drag.index = Number.isFinite(index) ? index : null;
      // 预览用的卡牌数据直接从本帧的 cards.hand 里取，不在拖拽过程中再解析 DOM。
      shared.drag.card = Number.isFinite(index) ? source[index] || null : null;
      shared.drag.overCanvas = false;
      document.body.classList.add('lw-dragging');
      const canvas = shared.canvas || document.querySelector('#battlefield');
      if (canvas) canvas.classList.add('lw-drop-target');
    },
    true
  );

  document.addEventListener(
    'dragend',
    () => {
      shared.drag.active = false;
      shared.drag.card = null;
      shared.drag.index = null;
      shared.drag.overCanvas = false;
      document.body.classList.remove('lw-dragging');
      const canvas = shared.canvas || document.querySelector('#battlefield');
      if (canvas) {
        canvas.classList.remove('lw-drop-target');
        canvas.classList.remove('lw-drop-hover');
      }
    },
    true
  );

  document.addEventListener(
    'dragover',
    (event) => {
      const canvas = shared.canvas || document.querySelector('#battlefield');
      if (!canvas || event.target !== canvas) return;
      const p = clientToCanvas(event.clientX, event.clientY);
      shared.drag.x = p.x;
      shared.drag.y = p.y;
      shared.drag.overCanvas = true;
      canvas.classList.add('lw-drop-hover');
    },
    true
  );

  document.addEventListener(
    'dragleave',
    (event) => {
      const canvas = shared.canvas || document.querySelector('#battlefield');
      if (!canvas || event.target !== canvas) return;
      shared.drag.overCanvas = false;
      canvas.classList.remove('lw-drop-hover');
    },
    true
  );

  document.addEventListener(
    'drop',
    () => {
      // main.js 负责出牌；这里只收视觉状态，且不 preventDefault，避免抢它的默认行为。
      shared.drag.overCanvas = false;
      const canvas = shared.canvas || document.querySelector('#battlefield');
      if (canvas) canvas.classList.remove('lw-drop-hover');
    },
    true
  );

  /* ---- 手机端触屏出牌：HTML5 drag&drop 在触屏上不生效，这里用 Pointer Events 补一套 ----
   * 两种手势都支持：
   *   1) 按住卡牌拖到战场上松手 —— 等同桌面拖拽；
   *   2) 轻点卡牌选中，再轻点战场落点 —— 适合单手 / 小屏。
   * 落点统一换算成 800×480 画布坐标，通过 lastwall:cardplay 交给 main.js 调 C 的 playCard。
   */
  const isTouchPointer = (event) => event.pointerType === 'touch' || event.pointerType === 'pen';

  const resetTouchVisual = () => {
    shared.touch.pointerId = null;
    shared.touch.moved = false;
    shared.drag.active = false;
    shared.drag.index = null;
    shared.drag.card = null;
    shared.drag.overCanvas = false;
    document.body.classList.remove('lw-dragging');
    const canvas = shared.canvas || document.querySelector('#battlefield');
    if (canvas) canvas.classList.remove('lw-drop-target', 'lw-drop-hover');
  };

  const pointInsideRect = (rect, clientX, clientY) =>
    clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;

  const dispatchCardPlay = (index, clientX, clientY) => {
    const p = clientToCanvas(clientX, clientY);
    clearSelection();
    window.dispatchEvent(new CustomEvent('lastwall:cardplay', {
      detail: { index, x: p.x, y: p.y }
    }));
  };

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!isTouchPointer(event)) return;
      document.documentElement.classList.add('lw-touch');
      const target = event.target;
      const canvas = shared.canvas || document.querySelector('#battlefield');
      const cardEl = target && target.closest ? target.closest('.card') : null;

      if (cardEl) {
        // 按住卡牌：进入拖拽（也会 preventDefault 阻止页面滚动 / 长按菜单）。
        event.preventDefault();
        const index = Number(cardEl.dataset.index);
        if (!Number.isFinite(index)) return;
        const source = shared.handSource || [];
        shared.touch.pointerId = event.pointerId;
        shared.touch.startX = event.clientX;
        shared.touch.startY = event.clientY;
        shared.touch.moved = false;
        shared.drag.active = true;
        shared.drag.index = index;
        shared.drag.card = source[index] || null;
        shared.drag.x = 0;
        shared.drag.y = 0;
        shared.drag.overCanvas = false;
        document.body.classList.add('lw-dragging');
        if (canvas) canvas.classList.add('lw-drop-target');
        return;
      }

      // 已选中卡牌时轻点战场 → 直接在那个位置出牌。
      if (canvas && target === canvas && shared.selectedIndex !== null) {
        const rect = canvas.getBoundingClientRect();
        if (!pointInsideRect(rect, event.clientX, event.clientY)) return;
        event.preventDefault();
        dispatchCardPlay(shared.selectedIndex, event.clientX, event.clientY);
      }
    },
    { capture: true, passive: false }
  );

  document.addEventListener(
    'pointermove',
    (event) => {
      if (shared.touch.pointerId !== event.pointerId) return;
      const dx = event.clientX - shared.touch.startX;
      const dy = event.clientY - shared.touch.startY;
      if (!shared.touch.moved && Math.hypot(dx, dy) > 8) {
        shared.touch.moved = true;
        // 从「选中态」改为拖拽时，把旧的选中高亮清掉，免得两张牌同时亮着。
        clearSelection();
      }
      const canvas = shared.canvas || document.querySelector('#battlefield');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (shared.drag.active && pointInsideRect(rect, event.clientX, event.clientY)) {
        const p = clientToCanvas(event.clientX, event.clientY);
        shared.drag.x = p.x;
        shared.drag.y = p.y;
        shared.drag.overCanvas = true;
        canvas.classList.add('lw-drop-hover');
      } else {
        shared.drag.overCanvas = false;
        canvas.classList.remove('lw-drop-hover');
      }
    },
    true
  );

  const onTouchEnd = (event) => {
    if (shared.touch.pointerId !== event.pointerId) return;
    const index = shared.drag.index;
    const moved = shared.touch.moved;
    const canvas = shared.canvas || document.querySelector('#battlefield');
    const rect = canvas ? canvas.getBoundingClientRect() : null;
    const overCanvas = !!rect && shared.drag.active && pointInsideRect(rect, event.clientX, event.clientY);
    resetTouchVisual();
    if (event.type === 'pointercancel') return;

    if (!moved) {
      // 只是轻点卡牌：选中 / 再点取消。
      if (index === null || index === undefined) return;
      if (shared.selectedIndex === index) {
        clearSelection();
        return;
      }
      clearSelection();
      shared.selectedIndex = index;
      const el = shared.handCards ? shared.handCards[index] : null;
      if (el) el.classList.add('is-selected');
      document.body.classList.add('lw-selected-card');
      return;
    }

    if (overCanvas && index !== null && index !== undefined) {
      dispatchCardPlay(index, event.clientX, event.clientY);
    }
  };
  document.addEventListener('pointerup', onTouchEnd, true);
  document.addEventListener('pointercancel', onTouchEnd, true);

  const onMove = (event) => {
    const canvas = shared.canvas || document.querySelector('#battlefield');
    if (!canvas) return;
    if (event.target !== canvas) {
      shared.hover.inside = false;
      return;
    }
    const p = clientToCanvas(event.clientX, event.clientY);
    shared.hover.x = p.x;
    shared.hover.y = p.y;
    shared.hover.inside = true;
    if (shared.drag.active) {
      shared.drag.x = p.x;
      shared.drag.y = p.y;
      shared.drag.overCanvas = true;
    }
  };
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('mouseleave', () => {
    shared.hover.inside = false;
  });

  // 静音按钮：运行时挂在 #app 里，不改 index.html 结构；A 想挪位置直接改 CSS。
  ensureAudioButton();

  document.addEventListener(
    'keydown',
    (event) => {
      // 按住 M 会连发 keydown；忽略系统的重复事件，避免静音状态被反复翻转。
      if (event.repeat) return;
      // 输入框里打字时不抢按键。
      const tag = event.target && event.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
      if (event.key && event.key.toLowerCase() === 'm') toggleMute();
    },
    true
  );

  window.addEventListener('lastwall:reset', () => {
    shared.handSig = '';
    shared.handSource = [];
    shared.sawRealHand = false;
    shared.overlayLatch = null;
    clearSelection();
    shared.drag.active = false;
    shared.touch.pointerId = null;
    shared.touch.moved = false;
    document.body.classList.remove('lw-dragging', 'lw-gameover');
    const canvas = shared.canvas || document.querySelector('#battlefield');
    if (canvas) canvas.classList.remove('lw-drop-target', 'lw-drop-hover');
    if (shared.overlay) {
      shared.overlay.classList.remove('is-visible');
      shared.overlay.setAttribute('aria-hidden', 'true');
    }
  });

  window.addEventListener('lastwall:gameover', (event) => {
    const status = event && event.detail ? event.detail.status : '';
    if (status === 'won' || status === 'lost') shared.overlayLatch = status;
    showOverlay(status);
  });
}

/* ------------------------------------------------------------------ 胜负遮罩 */

function ensureOverlay() {
  if (shared.overlay && document.body.contains(shared.overlay)) return shared.overlay;
  const app = document.querySelector('#app');
  if (!app) return null;
  const el = document.createElement('div');
  el.className = 'lw-overlay';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <div class="lw-overlay-card">
      <p class="lw-overlay-kicker"></p>
      <h2 class="lw-overlay-title"></h2>
      <p class="lw-overlay-sub"></p>
      <button type="button" class="lw-overlay-restart" data-restart>重新开始</button>
      <p class="lw-overlay-hint">也可以按 R 再来一局</p>
    </div>`;
  app.appendChild(el);
  el.addEventListener('click', (event) => {
    const button = event.target.closest('[data-restart]');
    if (!button) return;
    window.dispatchEvent(new CustomEvent('lastwall:restart-request'));
  });
  shared.overlay = el;
  return el;
}

function showOverlay(status) {
  const el = ensureOverlay();
  if (!el) return;
  if (status !== 'won' && status !== 'lost') {
    el.classList.remove('is-visible');
    el.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('lw-gameover');
    return;
  }
  const won = status === 'won';
  el.classList.toggle('is-won', won);
  el.classList.toggle('is-lost', !won);
  el.querySelector('.lw-overlay-kicker').textContent = won ? 'LAST WALL HELD' : 'THE WALL BROKE';
  el.querySelector('.lw-overlay-title').textContent = won ? '城墙守住了' : '城墙失守';
  el.querySelector('.lw-overlay-sub').textContent = won
    ? '十波敌人全部击退，最后一道墙依然挺立。'
    : '敌人突破了防线，再布置一次塔位吧。';
  el.classList.add('is-visible');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('lw-gameover');
}

/* ------------------------------------------------------------------ 音效（Web Audio 合成，无素材依赖） */

function createAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    // 手机浏览器（尤其 iOS Safari）希望小延迟：有 latencyHint 就传，老浏览器退回无参构造。
    let ctx;
    try {
      ctx = new Ctx({ latencyHint: 'interactive' });
    } catch (errOpt) {
      ctx = new Ctx();
    }
    const master = ctx.createGain();
    // 手机外放偏小，触屏设备稍微抬一点总音量。
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    master.gain.value = coarse ? 0.62 : 0.5;
    master.connect(ctx.destination);
    return { ctx, master, last: {}, baseGain: coarse ? 0.62 : 0.5 };
  } catch (err) {
    return null;
  }
}

function audioGuard(name, minGap) {
  const a = shared.audio;
  if (!a) return false;
  const t = nowMs();
  if (a.last[name] && t - a.last[name] < minGap) return false;
  a.last[name] = t;
  return true;
}

function blip(type, freq, dur, gain, freqEnd) {
  const a = shared.audio;
  if (!a || a.ctx.state === 'suspended') return;
  const t0 = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(a.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, gain, cutoff) {
  const a = shared.audio;
  if (!a || a.ctx.state === 'suspended') return;
  const ctx = a.ctx;
  const frames = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter);
  filter.connect(g);
  g.connect(a.master);
  src.start();
}

function playSound(name) {
  if (shared.muted) return;
  if (!shared.audio) return;
  try {
    switch (name) {
      case 'shoot':
        if (!audioGuard('shoot', 60)) return;
        blip('square', 880, 0.06, 0.05, 420);
        break;
      case 'cannon':
        if (!audioGuard('cannon', 120)) return;
        noiseBurst(0.16, 0.14, 900);
        blip('sawtooth', 180, 0.12, 0.07, 70);
        break;
      case 'kill':
        if (!audioGuard('kill', 40)) return;
        blip('triangle', 520, 0.09, 0.05, 760);
        break;
      case 'wallHit':
        noiseBurst(0.3, 0.2, 520);
        blip('sawtooth', 120, 0.24, 0.1, 48);
        break;
      case 'heal':
        blip('sine', 520, 0.28, 0.07, 880);
        break;
      case 'wave':
        blip('sine', 300, 0.25, 0.08, 460);
        blip('sine', 450, 0.3, 0.05, 620);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip('triangle', f, 0.34, 0.09), i * 130));
        break;
      case 'lose':
        [392, 330, 262].forEach((f, i) => setTimeout(() => blip('sawtooth', f, 0.42, 0.09, f * 0.8), i * 170));
        break;
      default:
        break;
    }
  } catch (err) {
    /* 音效失败不影响画面 */
  }
}

function toggleMute() {
  shared.muted = !shared.muted;
  try {
    window.localStorage.setItem('lastwall:muted', shared.muted ? '1' : '0');
  } catch (err) {
    /* 隐私模式忽略 */
  }
  const btn = document.querySelector('.lw-audio');
  if (btn) {
    btn.classList.toggle('is-muted', shared.muted);
    btn.setAttribute('aria-label', shared.muted ? '打开音效' : '关闭音效');
    btn.innerHTML = svgIcon(shared.muted ? ICONS.mute : ICONS.volume);
  }
  if (shared.audio) {
    try {
      shared.audio.master.gain.value = shared.muted ? 0 : (shared.audio.baseGain || 0.5);
    } catch (err) {
      /* ignore */
    }
  }
}

function svgIcon(inner) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

function ensureAudioButton() {
  if (document.querySelector('.lw-audio')) return;
  const app = document.querySelector('#app');
  if (!app) return;
  try {
    shared.muted = window.localStorage.getItem('lastwall:muted') === '1';
  } catch (err) {
    shared.muted = false;
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'lw-audio';
  btn.classList.toggle('is-muted', shared.muted);
  btn.setAttribute('aria-label', shared.muted ? '打开音效' : '关闭音效');
  btn.title = '音效开关（M）';
  btn.innerHTML = svgIcon(shared.muted ? ICONS.mute : ICONS.volume);
  btn.addEventListener('click', () => {
    unlockAudio();
    toggleMute();
  });
  app.appendChild(btn);

  // 手机端音频策略：AudioContext 必须在用户手势里创建 / 恢复。
  // 不能只解锁一次——切后台、锁屏、接电话后 iOS / Android 会把 ctx 挂起（suspended / interrupted），
  // 所以每次触摸 / 点击都顺手尝试 resume，成本极低。
  const unlock = () => unlockAudio();
  document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  document.addEventListener('touchstart', unlock, { capture: true, passive: true });
  document.addEventListener('touchend', unlock, { capture: true, passive: true });
  document.addEventListener('click', unlock, { capture: true, passive: true });
  document.addEventListener('keydown', unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && shared.audio && shared.audio.ctx.state !== 'running') {
      shared.audio.ctx.resume().catch(() => {});
    }
  });
}

function unlockAudio() {
  if (!shared.audio) shared.audio = createAudio();
  const a = shared.audio;
  if (!a) return;
  // running 以外（suspended / interrupted）都尝试恢复
  if (a.ctx.state !== 'running') {
    try {
      const p = a.ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (err) {
      /* 某些旧内核调用 resume 会抛错，忽略即可 */
    }
  }
  a.master.gain.value = shared.muted ? 0 : (a.baseGain || 0.5);
}

/* ------------------------------------------------------------------ 对外接口 */

export function initRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const renderer = {
    canvas,
    ctx,
    fx: createFx(),
    last: 0,
    background: null
  };
  shared.canvas = canvas;
  ensureAssets();
  installGlobalListeners();
  try {
    renderer.background = buildBackground(canvas.width || W, canvas.height || H);
  } catch (err) {
    renderer.background = null;
  }
  return renderer;
}

export function render(renderer, game, cards) {
  if (!renderer || !renderer.ctx) return;
  try {
    const canvas = renderer.canvas || shared.canvas;
    const ctx = renderer.ctx;
    if (!renderer.fx) renderer.fx = createFx();
    const fx = renderer.fx;

    const t = nowMs();
    const dt = renderer.last ? clamp((t - renderer.last) / 1000, 0, 0.08) : 0.016;
    renderer.last = t;

    const state = normalizeState(game, cards);
    detectChanges(fx, state, dt);
    stepFx(fx, dt);

    const w = canvas.width || W;
    const h = canvas.height || H;

    ctx.clearRect(0, 0, w, h);
    ctx.save();

    // 屏幕震动（城墙受击 / 波次开始）
    if (fx.shake > 0.01) {
      const s = fx.shake * 4;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }

    if (renderer.background) {
      ctx.drawImage(renderer.background, 0, 0, w, h);
    } else {
      ctx.fillStyle = C.inkSoft;
      ctx.fillRect(0, 0, w, h);
    }

    drawPath(ctx, state.path, fx.time);
    drawPathDetails(ctx, state.path, fx.time);
    drawPortal(ctx, state.path, fx.time);
    drawTowers(ctx, state, fx, fx.time);
    drawEnemies(ctx, state, fx, fx.time);
    // 城墙最后绘制：敌人走到终点时被墙体挡住，而不是浮在城墙之上。
    drawWall(ctx, state, fx, fx.time);
    drawProjectiles(ctx, state, fx);
    drawFx(ctx, fx);
    drawGhost(ctx, state, fx.time);

    // 受击全屏红晕
    if (fx.hurt > 0.01) {
      const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.78);
      g.addColorStop(0, 'rgba(248,113,113,0)');
      g.addColorStop(1, `rgba(248,113,113,${0.22 * fx.hurt})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    drawCanvasHud(ctx, state, fx, fx.time);
    ctx.restore();

    syncHud(state);
    syncHand(state, cards);
    syncOverlay(state);
  } catch (err) {
    const key = String(err && err.message);
    if (!shared.errors.has(key)) {
      shared.errors.add(key);
      console.error('[最后一道墙] render 出错', err);
    }
  }
}

function syncOverlay(state) {
  if (state.status === 'won' || state.status === 'lost') {
    const el = ensureOverlay();
    if (el && !el.classList.contains('is-visible')) showOverlay(state.status);
    return;
  }
  // 事件已经报过胜负时以事件为准，避免 A 晚一帧改 status 导致遮罩闪一下就没。
  if (shared.overlayLatch) return;
  if (shared.overlay && shared.overlay.classList.contains('is-visible')) showOverlay('');
}
