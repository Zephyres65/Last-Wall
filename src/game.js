// B 负责：战斗核心。纯逻辑，不碰任何界面 / 画布接口，可在 Node 里单独跑测试。
//
// 对外契约（与 src/types.js 完全一致）：
//   createGame() -> GameState
//   updateGame(game, dt) -> void
//   placeTower(game, configId, x, y) -> boolean
//   startWave(game) -> void
//   getState(game) -> GameState
//
// 额外导出（给 C 的 playCard 调用卡牌效果，已在 PR 描述里告知 A 和 C）：
//   applyEffect(game, effect, value, target) -> number | boolean
//     'hasteTowers'  全体塔攻速 ×1.5，持续 value 秒（value 缺省为 5 秒）
//     'nukeEnemies'  全场敌人各扣 value 点血（缺省 15），死亡照常结算金币，返回击杀数
//     'upgradeTower' 升级 target 附近最近的一座塔：damage×1.5、range+20、level+1，返回是否成功
//
// 在 GameState 上新增的字段（不改契约原字段，只做追加）：
//   game.buffs        { hasteUntil }        —— 全体加速的结束时刻（绝对秒，和 elapsed 比较）
//   game.spawnQueue   [{ at, configId }]    —— 本波还没出生的敌人队列，at 为出生时刻
//   game.nextIds      { tower, enemy }      —— 递增 id 计数
// 在 Tower 上新增：damage / range / fireRate / level / kind / color / name
//   （建塔时从 towers.json 复制，升级只改这座塔自己的数值，不碰配置表）
//   ctr2333 原设计的塔机制字段也一并复制：projectile / attackArcDeg / sweepArcDeg /
//   aoeRadius / burnDamage / burnDuration / slowFactor / slowDuration / pierce /
//   barrageCount / spreadArcDeg / costPerShot，由 updateTowers 读取并生效。
// 在 Enemy 上新增：name / baseSpeed / progress / slowUntil / slowFactor / reward /
//   leakDamage / color / burn —— speed 始终是「当前实际速度」，减速时按 slowFactor 缩放。
//
// 卡牌效果（C 的 playCard 调用）：
//   applyEffect(game, 'dpsBuff', {multiplier,duration,destroyAfter}, tower)
//     —— 给指定塔挂 buff；到期自动恢复，不稳定能量豆到期后损毁该塔。

import towersData from '../data/towers.json' with { type: 'json' };
import enemiesData from '../data/enemies.json' with { type: 'json' };
import wavesData from '../data/waves.json?v=20261222zd' with { type: 'json' };
import levelsData from '../data/levels.json?v=20261222zd' with { type: 'json' };

// C 负责的五关配置：每关一条路线 + 一套环境主题。
// 关卡 1 的路线必须与历史 MAP_PATH 一致，保证既有测试（路径距离）与存档兼容。
export const LEVELS = Array.isArray(levelsData) ? levelsData : [];

// 逐波强度：第 1、2 波保持配置血量（兼容既有契约），第 3 波起每波 +25%。
const WAVE_HP_GROWTH = 0.25;
export function waveHpMultiplier(wave) {
  const w = Math.max(1, Math.floor(Number(wave) || 1));
  return 1 + Math.max(0, w - 2) * WAVE_HP_GROWTH;
}

/* ------------------------------ 常量 / 数值 ------------------------------ */

export const FIELD_WIDTH = 800;
export const FIELD_HEIGHT = 480;

const INITIAL_WALL_HP = 20;
const MAX_WAVE = 10;
const INITIAL_GOLD = 10;

// 地图路径：按群里确认的「保卫萝卜」蛇形折线模板 —— 敌人从右上角入口进场，
// 沿三条横向通道来回折返，终点「家 / 城墙」在左下角。通道间距 120px，
// 中间留出的两条空带（y=170、y=290）刚好能放塔、同时覆盖上下两条通道。
const MAP_PATH = Object.freeze([
  Object.freeze({ x: 800, y: 110 }),   // 入口（画面右侧边缘，向左进场）
  Object.freeze({ x: 150, y: 110 }),   // 第一通道：向左
  Object.freeze({ x: 150, y: 230 }),   // 右端折返向下
  Object.freeze({ x: 650, y: 230 }),   // 第二通道：向右
  Object.freeze({ x: 650, y: 350 }),   // 左端折返向下
  Object.freeze({ x: 150, y: 350 })    // 第三通道：向左 → 城墙（家）
]);

// 建塔位置约束（与 render.js 拖拽预览的判定保持一致：离路径 <40 或离已有塔 <34 的位置预览是红的）
const PATH_CLEARANCE = 40;   // 塔中心到路径折线的最短距离必须 ≥ 40px
const TOWER_GAP = 34;        // 塔与塔中心距必须 ≥ 34px
const EDGE_MARGIN = 18;      // 塔中心不能贴边
// 场上塔的数量上限：每关在 levels.json 的 maxTowers 里按可用塔位数配置，缺省 6 座。
// 被摧毁/卖掉后才腾出名额；render.js 的 HUD 直接复用 getTowerLimit。
const DEFAULT_MAX_TOWERS = 6;

/** 当前关卡允许同时存在的塔数上限。 */
export function getTowerLimit(game) {
  const n = Number(game && game.maxTowers);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_MAX_TOWERS;
}

function levelTowerLimit(level) {
  return getTowerLimit({ maxTowers: level && level.maxTowers });
}

/**
 * 每关可选的建塔位：levels.json 里配了 buildSlots 就用它（如第 3 关单独设计的 10 个位置），
 * 否则 render.js 回落到默认的 4 行 × 9 列网格。只做有限数校验，合法性仍由 placeTower 负责。
 */
function levelBuildSlots(level) {
  const raw = Array.isArray(level && level.buildSlots) ? level.buildSlots : null;
  if (!raw) return null;
  const list = [];
  for (const point of raw) {
    const x = Number(point && point.x);
    const y = Number(point && point.y);
    if (Number.isFinite(x) && Number.isFinite(y)) list.push({ x, y });
  }
  return list.length > 0 ? list : null;
}

// 波次编成已改为每关独立配置（见 data/levels.json 的 waves 字段），
// 旧的全局精英追加规则（ELITE_WAVE_PLAN / 额外小兵）已移除，避免两套逻辑叠加。

// 特殊效果参数
const HASTE_FACTOR = 1.5;      // 全体加速：攻速 ×1.5
const HASTE_DURATION = 5;      // 默认持续 5 秒
const SLOW_FACTOR = 0.6;       // 冰塔减速：速度降到 60%
const SLOW_DURATION = 2;       // 持续 2 秒
const SPLASH_RADIUS = 40;      // 炮塔：命中点 40px 内全部受伤
const UPGRADE_RADIUS = 40;     // 修复工事：target 周围 40px 内找最近的塔
const UPGRADE_DAMAGE_MULT = 1.5;
const UPGRADE_RANGE_BONUS = 20;

// 塔的血量（2.1 新增）：被精英怪的远程攻击打空后，这座塔会从场上移除。
const TOWER_MAX_HP = 5;

// 每波结束时所有塔回复的血量（2.7 新增），以及升级时提升的血量上限。
const TOWER_HEAL_PER_WAVE = 2;
const TOWER_MAX_HP_UPGRADE_BONUS = 2;

// 精英怪（2.1 新增，2.6 改为按波次编成）：由 ELITE_WAVE_PLAN 决定出现在哪几波、各几弓几火。
// 精英会在自己的攻击范围内远程攻击「最近的塔或城墙」；范围是硬限制，不在范围里不会开火。
// 精英是 data/enemies.json 里的独立怪种，不会替换基础怪。
const ELITE_PROFILES = {
  archer: {
    kind: 'archer', label: '精英弓手', range: 100, interval: 2.2, damage: 1,
    shotSpeed: 300, shotKind: 'enemy-arrow', color: '#fde68a', firstDelay: 0.5
  },
  firebomber: {
    kind: 'firebomber', label: '精英火术士', range: 92, interval: 2.3, damage: 1,
    shotSpeed: 190, shotKind: 'fireball', color: '#fb923c', firstDelay: 0.6
  }
};

// 2.8 关卡 Boss：每关最后一波压轴追加一只独立 Boss。
//   * 血量取 enemies.json 里的实际值，不再乘逐波 +25%；
//   * 技能参数统一放在这里，数据只有 hp / speed / reward / leakDamage / bossKind；
//   * 所有 Boss 原始减速只生效 50%（霜冠女王免疫减速），由 applySlow 统一处理。
const BOSS_APPEAR_DELAY = 1.5;
const BOSS_PROFILES = {
  ironhorn: {
    slowResist: 0.5,
    auraSpeed: 1.15,                      // 军团号令：其余敌人移速 +15%
    hammer: { interval: 6.5, range: 90, damage: 1, firstDelay: 2.5,
      enrageAt: 0.5, enrageSpeed: 1.2 }   // 破阵重击 / 半血激怒
  },
  magma: {
    slowResist: 0.5,
    burnImmune: true,                     // 熔岩之躯：免疫灼烧 DoT
    shot: { interval: 5, range: 160, damage: 2, speed: 180, firstDelay: 2.5,
      overdriveAt: 0.5, overdriveInterval: 3, overdriveSpeed: 1.2, color: '#fb923c' }
  },
  frost: {
    slowImmune: true,                     // 极寒之躯：免疫冰冻减速
    nova: { interval: 7.5, range: 200, count: 2, duration: 2.5, firstDelay: 2.6 },
    ring: { interval: 8, range: 150, damage: 1, firstDelay: 4.4 }
  },
  thornroot: {
    slowResist: 0.5,
    root: { interval: 9, range: 200, count: 2, duration: 2, firstDelay: 3.0 },
    regenPerSecond: 8,                    // 腐生：每秒回复 8 生命
    damageTakenMult: 0.85                  // 根须护甲：受到伤害 -15%
  },
  void: {
    slowResist: 0.5,
    shot: { interval: 6, range: 180, damage: 2, speed: 220, firstDelay: 2.6,
      intervalPhase3: 4, color: '#c084fc' },
    phases: {
      secondAt: 0.66, thirdAt: 0.33, speedMult: 1.15,
      secondSummons: ['elite-archer', 'elite-firebomber'] // 复用精英弓手 / 火术士数值
    }
  }
};

// 子弹飞行速度（像素/秒）。ctr2333 的 11 种塔按 projectile 字段归类：
//   arrow 单体 / cannon 范围 / ice 减速 / beam 穿透直线 / cone 扇形灼烧 /
//   barrage 弹幕 / hitscan 瞬发。未知类型回落到 arrow。
const PROJECTILE_SPEED = {
  arrow: 480, cannon: 280, ice: 360,
  beam: 900, cone: 260, barrage: 620, hitscan: 1200
};

// 漏怪扣城防：enemies.json 暂无该字段，先按规则文档写一张小表；
// 若以后 C 在配置里补了 leakDamage 字段，优先读配置。
const LEAK_DAMAGE = { grunt: 1, runner: 1, brute: 3 };

/* ------------------------------ 配置读取 ------------------------------ */

/** 把数组 / 对象形式的配置统一成 Map<id, config>，对 C 后续调整格式更宽容。 */
function toConfigMap(data) {
  const map = new Map();
  const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : Object.values(data || {});
  for (const item of list) {
    if (item && item.id !== undefined) map.set(String(item.id), item);
  }
  return map;
}

const towerConfigs = toConfigMap(towersData);
const enemyConfigs = toConfigMap(enemiesData);

function getWaveConfig(wave) {
  const list = Array.isArray(wavesData) ? wavesData : Array.isArray(wavesData?.waves) ? wavesData.waves : [];
  return list.find((w) => Number(w?.wave) === Number(wave)) || null;
}

/**
 * 按关卡读取波次编成：每关自己的 waves 优先，没配则回退到 data/waves.json。
 * 这样五关可以各自安排怪物种类与数量，而不用叠加全局的精英追加规则。
 */
function getWaveConfigForLevel(levelIndex, wave) {
  const level = LEVELS[levelIndex];
  const own = Array.isArray(level?.waves) ? level.waves : null;
  if (own) {
    const found = own.find((w) => Number(w?.wave) === Number(wave));
    if (found) return found;
  }
  return getWaveConfig(wave);
}

/**
 * 塔的流派：优先读配置里的 kind / projectile 字段，否则按 id 判断。
 * ctr2333 的 11 种塔 id → 流派：
 *   1 箭塔 arrow / 2 炮塔 cannon / 3 冰塔 ice / 4 机枪 hitscan /
 *   5 火炮 cannon / 6 喷火器 cone / 7 冰冻激光 beam / 10 毁灭激光 beam /
 *   11 重机枪 barrage；8/9 是能量豆效果牌，不作为塔建造。
 */
const TOWER_KIND_BY_ID = {
  '1': 'arrow', '2': 'cannon', '3': 'ice', '4': 'hitscan',
  '5': 'cannon', '6': 'cone', '7': 'beam', '10': 'beam', '11': 'barrage'
};

function getTowerKind(cfg) {
  const raw = String(cfg.kind || cfg.type || '').toLowerCase();
  if (raw.includes('cannon') || raw.includes('splash') || raw.includes('炮')) return 'cannon';
  if (raw.includes('ice') || raw.includes('slow') || raw.includes('冰') || raw.includes('激光')) return 'ice';
  if (raw.includes('arrow') || raw.includes('箭')) return 'arrow';
  if (raw.includes('beam')) return 'beam';
  if (raw.includes('cone') || raw.includes('火')) return 'cone';
  if (raw.includes('barrage')) return 'barrage';
  if (raw.includes('hitscan') || raw.includes('机枪')) return 'hitscan';
  const id = String(cfg.id);
  return TOWER_KIND_BY_ID[id] || 'arrow';
}

/* ------------------------------ 几何工具 ------------------------------ */

/** 点到线段的最短距离：建塔时判断「是否压在路径上」用。 */
export function pointToSegmentDistance(px, py, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - a.x, py - a.y);
  let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/** 点到整条折线路径的最短距离（逐段取最小）。 */
export function distanceToPath(path, x, y) {
  let best = Infinity;
  for (let i = 1; i < path.length; i += 1) {
    const d = pointToSegmentDistance(x, y, path[i - 1], path[i]);
    if (d < best) best = d;
  }
  return best;
}

/* ------------------------------ 创建游戏 ------------------------------ */

/**
 * 创建一局游戏。
 * @param {number} [levelIndex=0] 关卡序号（0 起）。默认第 1 关，路线与历史 MAP_PATH 一致。
 * @returns {import('./types.js').GameState}
 */
export function createGame(levelIndex = 0) {
  const level = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Number(levelIndex) || 0))];
  const path = level && Array.isArray(level.path) && level.path.length >= 2
    ? level.path.map((p) => ({ x: p.x, y: p.y }))
    : MAP_PATH.map((p) => ({ x: p.x, y: p.y }));
  return {
    // —— types.js 契约字段 ——
    wallHp: INITIAL_WALL_HP,
    maxWallHp: INITIAL_WALL_HP,
    wave: 0,
    maxWave: MAX_WAVE,
    gold: INITIAL_GOLD,
    path,
    maxTowers: levelTowerLimit(level),
    buildSlots: levelBuildSlots(level),
    // —— 五关系统追加字段（不改契约）——
    levelIndex: level ? LEVELS.indexOf(level) : 0,
    levelName: level ? level.name : '边境哨站',
    theme: level && level.theme ? level.theme : null,
    towers: [],
    enemies: [],
    projectiles: [],
    // 敌人（精英怪）打出的箭矢 / 小火球；与塔的 projectiles 分开存，互不干扰。
    enemyProjectiles: [],
    // Boss 技能的表现层事件（重击尘土、冰封新星、阶段冲击波等），只供 render 读取。
    bossEffects: [],
    status: 'ready',
    elapsed: 0,
    // —— 战斗核心自用的追加字段 ——
    buffs: { hasteUntil: 0 },
    spawnQueue: [],
    nextIds: { tower: 1, enemy: 1 }
  };
}

/** @param {import('./types.js').GameState} game */
export function getState(game) {
  return game;
}

/* ------------------------------ 波次与出怪 ------------------------------ */

/**
 * 切换关卡：保留卡组/金币等进度，重置战场到新关卡的第 0 波。
 * @param {import('./types.js').GameState} game
 * @param {number} levelIndex 目标关卡序号（0 起）
 * @returns {boolean} 是否切换成功
 */
export function setLevel(game, levelIndex) {
  if (!game || !LEVELS.length) return false;
  const idx = Number(levelIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= LEVELS.length) return false;
  const level = LEVELS[idx];
  game.levelIndex = idx;
  game.levelName = level.name;
  game.theme = level.theme || null;
  game.path = level.path.map((p) => ({ x: p.x, y: p.y }));
  game.maxTowers = levelTowerLimit(level);
  game.buildSlots = levelBuildSlots(level);
  game.wave = 0;
  game.status = 'ready';
  game.elapsed = 0;
  game.towers = [];
  game.enemies = [];
  game.projectiles = [];
  game.enemyProjectiles = [];
  game.bossEffects = [];
  game.spawnQueue = [];
  if (game.buffs) game.buffs = { hasteUntil: 0 };
  return true;
}

/**
 * 开下一波：波次 +1、状态置 running，并按 waves.json 把每种敌人的出生时刻排进队列。
 * 同一波里多种敌人「并行」计时：每种的第一只都在开波瞬间出生，之后各自按 interval 递增。
 * @param {import('./types.js').GameState} game
 */
export function startWave(game) {
  if (!game || !Array.isArray(game.path) || game.path.length < 2) return;
  if (game.status === 'won' || game.status === 'lost' || game.status === 'running') return;
  if (game.wave >= game.maxWave) return;

  game.wave += 1;
  game.status = 'running';

  const levelIndex = Number.isInteger(Number(game.levelIndex)) ? Number(game.levelIndex) : 0;
  const waveCfg = getWaveConfigForLevel(levelIndex, game.wave);
  const groups = Array.isArray(waveCfg?.enemies) ? waveCfg.enemies : [];
  const queue = [];
  for (const group of groups) {
    const count = Math.max(0, Math.floor(Number(group?.count) || 0));
    const interval = Number.isFinite(Number(group?.interval)) && Number(group.interval) > 0
      ? Number(group.interval)
      : 1;
    // delay：让精英/重甲兵稍晚于小兵出生，形成「小兵先行、硬怪压阵」的节奏。
    const delay = Number.isFinite(Number(group?.delay)) && Number(group.delay) > 0
      ? Number(group.delay)
      : 0;
    for (let i = 0; i < count; i += 1) {
      // 走在前面的先出生：第 i 只在该类型首只出生后 i×interval 秒出现
      queue.push({ at: game.elapsed + delay + i * interval, configId: String(group.id) });
    }
  }
  // 每关最后一波压轴追加 Boss（作为独立单位，不替换当波小怪）。
  // 实际对局中 initCardSystem 会把 maxWave 校正为 5，因此就是第 5 波。
  const bossId = LEVELS[levelIndex] && LEVELS[levelIndex].boss ? String(LEVELS[levelIndex].boss) : '';
  if (bossId && game.wave === game.maxWave && enemyConfigs.has(bossId)) {
    queue.push({ at: game.elapsed + BOSS_APPEAR_DELAY, configId: bossId });
  }
  queue.sort((a, b) => a.at - b.at);
  game.spawnQueue = queue;
  // 新一波开始：重置「本波结束回血已结算」标记。
  game.waveClearHandled = false;

  // 立刻把「出生时刻已到」的敌人（即每种的第一只）放进场上：
  // main.js 开波 0.5 秒后会检查 enemies.length===0 判波次结束，首只必须马上在场。
  spawnDueEnemies(game);
}

function spawnDueEnemies(game) {
  const queue = game.spawnQueue;
  if (!Array.isArray(queue) || queue.length === 0) return;
  while (queue.length > 0 && queue[0].at <= game.elapsed + 1e-9) {
    const item = queue.shift();
    spawnEnemy(game, item.configId);
  }
}

/** Boss 各技能的首次冷却（秒）。 */
function initialBossCooldowns(profile) {
  const cooldowns = {};
  if (!profile) return cooldowns;
  for (const key of ['hammer', 'shot', 'nova', 'ring', 'root']) {
    const spec = profile[key];
    if (spec) cooldowns[key] = Math.max(0, Number(spec.firstDelay) || 0);
  }
  return cooldowns;
}

function spawnEnemy(game, configId) {
  const cfg = enemyConfigs.get(String(configId));
  if (!cfg) return null;
  const start = game.path[0];
  const isBoss = cfg.boss === true;
  const bossKind = isBoss ? String(cfg.bossKind || '') : '';
  const bossProfile = bossKind ? (BOSS_PROFILES[bossKind] || null) : null;
  // 逐波加血：第 1 波倍率为 1（与配置一致），第 3 波起逐波增强。
  // Boss 使用 enemies.json 里的实际血量，不参与逐波 +25%。
  const hpScale = isBoss ? 1 : waveHpMultiplier(game.wave);
  const hp = Math.max(1, Math.round((Number(cfg.hp) || 1) * hpScale));
  const speed = Math.max(0, Number(cfg.speed) || 0);
  const eliteKind = cfg.eliteKind ? String(cfg.eliteKind) : '';
  const eliteProfile = eliteKind ? (ELITE_PROFILES[eliteKind] || ELITE_PROFILES.archer) : null;
  const enemy = {
    id: `e${game.nextIds.enemy}`,
    configId: String(cfg.id),
    name: cfg.name || String(cfg.id),
    x: start.x,
    y: start.y,
    hp,
    maxHp: hp,
    speed,
    baseSpeed: speed,
    pathIndex: 0,
    progress: 0,
    slowUntil: 0,
    reward: Number(cfg.reward) || 0,
    leakDamage: Math.max(1, Number(cfg.leakDamage ?? LEAK_DAMAGE[String(cfg.id)] ?? 1)),
    color: cfg.color
  };
  if (eliteProfile) {
    enemy.elite = true;
    enemy.eliteKind = eliteKind;
    enemy.attackRange = Number(cfg.attackRange) || eliteProfile.range;
    enemy.attackInterval = Number(cfg.attackInterval) || eliteProfile.interval;
    enemy.attackDamage = Number(cfg.attackDamage) || eliteProfile.damage;
    enemy.attackCooldown = eliteProfile.firstDelay;
    enemy.attackShotSpeed = Number(cfg.shotSpeed) || eliteProfile.shotSpeed;
    enemy.attackShotKind = cfg.shotKind || eliteProfile.shotKind;
    enemy.eliteLabel = cfg.name || eliteProfile.label;
    enemy.eliteColor = cfg.color || eliteProfile.color;
  } else {
    enemy.elite = false;
  }
  if (isBoss) {
    enemy.boss = true;
    enemy.bossKind = bossKind;
    enemy.bossPhase = 1;
    enemy.bossEnraged = false;
    enemy.bossOverdrive = false;
    enemy.slowImmune = Boolean(bossProfile && bossProfile.slowImmune);
    enemy.slowResist = enemy.slowImmune ? 1 : (Number(bossProfile && bossProfile.slowResist) || 0);
    enemy.burnImmune = Boolean(bossProfile && bossProfile.burnImmune);
    const takenMult = Number(bossProfile && bossProfile.damageTakenMult);
    enemy.damageTakenMult = Number.isFinite(takenMult) && takenMult > 0 ? takenMult : 1;
    const auraMult = Number(bossProfile && bossProfile.auraSpeed);
    enemy.auraSpeed = Number.isFinite(auraMult) && auraMult > 1 ? auraMult : 1;
    enemy.bossCooldowns = initialBossCooldowns(bossProfile);
    enemy.bossHealTick = 0;
  } else {
    enemy.boss = false;
  }
  game.nextIds.enemy += 1;
  game.enemies.push(enemy);
  return enemy;
}

/* ------------------------------ 主更新循环 ------------------------------ */

/**
 * 每帧调用一次。dt 单位为秒（main.js 已限制 ≤0.05）。
 * 顺序：出怪 → 敌人移动/漏怪 → 塔索敌开火 → 子弹飞行命中 → 清理死亡 → 胜负判定。
 * @param {import('./types.js').GameState} game
 * @param {number} dt
 */
export function updateGame(game, dt) {
  if (!game || !Array.isArray(game.path) || game.path.length < 2) return;
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (game.status === 'won' || game.status === 'lost') return;

  game.spawnQueue = Array.isArray(game.spawnQueue) ? game.spawnQueue : [];
  game.enemyProjectiles = Array.isArray(game.enemyProjectiles) ? game.enemyProjectiles : [];
  if (!game.buffs) game.buffs = { hasteUntil: 0 };
  if (!game.nextIds) game.nextIds = { tower: 1, enemy: 1 };

  game.elapsed += dt;
  _now = game.elapsed;

  // 0. 塔的 buff 到期结算（能量豆 / 不稳定能量豆）
  updateTowerBuffs(game);

  // 1. 到点的敌人出生
  spawnDueEnemies(game);

  // 1.5 Boss 阶段/被动：半血激怒、熔核过载、腐生回复、三相王权、虚弱/召唤。
  updateBossPhases(game, dt);

  // 2. 敌人沿路径移动
  updateEnemies(game, dt);

  // 3. 城墙被突破就直接判负，不再让塔开火
  if (game.wallHp <= 0) {
    game.wallHp = 0;
    game.status = 'lost';
    return;
  }

  // 3.5 精英怪的远程攻击：先结算冷却并出箭/火球，再飞向塔或城墙。
  updateEnemyAttacks(game, dt);
  // 3.6 Boss 技能：重击 / 火球 / 冰封新星 / 根须 / 虚空弹 / 虚空弹。
  updateBossSkills(game, dt);
  updateEnemyProjectiles(game, dt);
  if (game.wallHp <= 0) {
    game.wallHp = 0;
    game.status = 'lost';
    return;
  }

  // 4. 塔索敌开火
  updateTowers(game, dt);

  // 5. 子弹飞行与伤害结算
  updateProjectiles(game, dt);

  // 6. 清理死亡敌人并结算金币
  cleanupDeadEnemies(game);
  updateBossEffects(game, dt);

  // 7. 胜负判定：城防归零 → lost；最后一波清空且城防剩余 → won
  if (game.wallHp <= 0) {
    game.wallHp = 0;
    game.status = 'lost';
    return;
  }

  // 7.5 每波结束：场上每座塔回复 2 点血（不会超过各自的血量上限）。
  if (!game.waveClearHandled
    && game.status === 'running'
    && game.spawnQueue.length === 0
    && game.enemies.length === 0) {
    healTowersAtWaveEnd(game);
    game.waveClearHandled = true;
  }

  if (game.wave >= game.maxWave && game.spawnQueue.length === 0 && game.enemies.length === 0) {
    game.status = 'won';
  }
}

/** 每波结束：每座塔回复 TOWER_HEAL_PER_WAVE 点血，但不超过自身 maxHp。 */
function healTowersAtWaveEnd(game) {
  if (!Array.isArray(game.towers)) return;
  for (const tower of game.towers) {
    if (!tower || !(Number(tower.hp) > 0)) continue;
    const maxHp = Number.isFinite(Number(tower.maxHp)) && Number(tower.maxHp) > 0
      ? Number(tower.maxHp)
      : TOWER_MAX_HP;
    tower.maxHp = maxHp;
    tower.hp = Math.min(maxHp, Number(tower.hp) + TOWER_HEAL_PER_WAVE);
  }
}

/* ------------------------------ 敌人移动 ------------------------------ */

function updateEnemies(game, dt) {
  const path = game.path;
  const lastIndex = path.length - 1;
  const keep = [];
  // 军团号令：铁角督军存活时，其余敌人移速 +15%（多只不叠加）。
  let commandAura = 1;
  for (const other of game.enemies || []) {
    if (other && other.boss && other.hp > 0 && Number(other.auraSpeed) > commandAura) {
      commandAura = Number(other.auraSpeed);
    }
  }

  for (const enemy of game.enemies) {
    // 减速到期自动恢复；enemy.speed 始终存「当前实际速度」。
    // slowFactor 由冰塔 / 冰冻激光塔写入，缺省 0.6。
    if (enemy.slowUntil && game.elapsed >= enemy.slowUntil) {
      enemy.slowUntil = 0;
      enemy.slowFactor = 0;
    }
    const factor = Number(enemy.slowFactor) || SLOW_FACTOR;
    const aura = !enemy.boss && commandAura > 1 ? commandAura : 1;
    enemy.speed = enemy.slowUntil > game.elapsed ? enemy.baseSpeed * aura * factor : enemy.baseSpeed * aura;

    // 灼烧 DoT（喷火器）：每隔 burnTickInterval 扣 burnDamage，直到 burnUntil。
    // 熔核巨像的「熔岩之躯」免疫灼烧持续伤害。
    if (!enemy.burnImmune && enemy.burnUntil && game.elapsed < enemy.burnUntil) {
      const interval = Math.max(0.1, Number(enemy.burnTickInterval) || 1);
      if (game.elapsed >= (enemy.burnNextTick || 0)) {
        damageEnemy(enemy, enemy.burnDamage || 0);
        enemy.burnNextTick = game.elapsed + interval;
      }
    } else if (enemy.burnUntil) {
      enemy.burnUntil = 0;
    }

    let remaining = enemy.speed * dt;
    let reachedEnd = false;

    // 沿折线一段一段往前走：每段算「还能在当前线段上走多远」，
    // 走完就把 pathIndex +1 并把多出来的路程带进下一段，保证拐弯处速度不丢。
    while (remaining > 0) {
      if (enemy.pathIndex >= lastIndex) {
        reachedEnd = true;
        break;
      }
      const a = path[enemy.pathIndex];
      const b = path[enemy.pathIndex + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen === 0) {
        enemy.pathIndex += 1;
        continue;
      }
      const curDist = Math.hypot(enemy.x - a.x, enemy.y - a.y);
      const left = Math.max(0, segLen - curDist);
      if (remaining < left) {
        const nx = (b.x - a.x) / segLen;
        const ny = (b.y - a.y) / segLen;
        enemy.x += nx * remaining;
        enemy.y += ny * remaining;
        enemy.progress += remaining;
        remaining = 0;
      } else {
        remaining -= left;
        enemy.progress += left;
        enemy.x = b.x;
        enemy.y = b.y;
        enemy.pathIndex += 1;
      }
    }

    if (reachedEnd) {
      // 走到城墙：按敌人类型扣城防，自己移出数组；wallHp 不会小于 0
      game.wallHp = Math.max(0, game.wallHp - enemy.leakDamage);
      continue;
    }
    keep.push(enemy);
  }

  game.enemies = keep;
}

/* ------------------------------ 精英怪：远程攻击 ------------------------------ */

/**
 * 城墙中心坐标：顺着最后一段路径的前进方向外推 44px（墙立在终点前方），
 * 若墙体越出画布则退回原来的「左移 44px」方案，兼容旧路线。
 * render.js 的 wallMetrics 直接复用这个结果，保证画面与受击点一致。
 */
export function wallAnchor(path) {
  const last = path[path.length - 1];
  const prev = path[path.length - 2] || last;
  const dx = last.x - prev.x;
  const dy = last.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  const clampX = (v) => Math.max(24, Math.min(FIELD_WIDTH - 30, v));
  const ax = clampX(last.x + (dx / len) * 44);
  const ay = last.y + (dy / len) * 44;
  const fits = ax - 23 >= 0 && ax + 23 <= FIELD_WIDTH && ay - 104 >= 0 && ay + 72 <= FIELD_HEIGHT;
  if (fits) return { x: ax, y: ay };
  return { x: clampX(last.x - 44), y: last.y };
}

/** 城墙的受击点，与 render.js 的 wallMetrics（墙体中心）保持一致。 */
function wallTargetPoint(path) {
  const anchor = wallAnchor(path);
  return {
    x: anchor.x,
    y: anchor.y - 16
  };
}

/**
 * 精英怪的远程索敌：只在自己的攻击范围（attackRange）内找目标。
 * 射程内同时有塔和城墙时，优先打「离自己最近」的那个；没有目标就停火等待。
 */
function findEliteTarget(game, enemy) {
  const range = Number(enemy.attackRange) || 0;
  if (!(range > 0)) return null;
  let best = null;
  let bestDist = Infinity;

  for (const tower of game.towers || []) {
    if (!tower || tower.hp <= 0) continue;
    const tx = Number(tower.x) || 0;
    const ty = Number(tower.y) || 0;
    const dist = Math.hypot(tx - enemy.x, ty - enemy.y);
    if (dist > range || dist >= bestDist) continue;
    bestDist = dist;
    best = { type: 'tower', id: tower.id, x: tx, y: ty - 18 };
  }

  if ((Number(game.wallHp) || 0) > 0 && Array.isArray(game.path) && game.path.length >= 2) {
    const wall = wallTargetPoint(game.path);
    const dist = Math.hypot(wall.x - enemy.x, wall.y - enemy.y);
    if (dist <= range && dist < bestDist) {
      bestDist = dist;
      best = { type: 'wall', x: wall.x, y: wall.y };
    }
  }
  return best;
}

/** 给塔扣血；血量为 0 时把这座塔从 game.towers 移除（返回是否被摧毁）。 */
function applyTowerDamage(game, tower, amount) {
  if (!tower) return false;
  const maxHp = Number.isFinite(Number(tower.maxHp)) && Number(tower.maxHp) > 0
    ? Number(tower.maxHp)
    : TOWER_MAX_HP;
  if (!Number.isFinite(Number(tower.hp))) tower.hp = maxHp;
  tower.hp = Math.max(0, Number(tower.hp) - Math.max(0, Number(amount) || 0));
  if (tower.hp > 0) return false;
  const index = Array.isArray(game.towers) ? game.towers.indexOf(tower) : -1;
  if (index >= 0) game.towers.splice(index, 1);
  return true;
}

/**
 * 精英怪每帧：推进攻击冷却 → 冷却好了就在 attackRange 内找最近的塔/城墙 →
 * 生成 enemyProjectiles（弓手 shotKind='enemy-arrow'，火术士 'fireball'）。
 */
function updateEnemyAttacks(game, dt) {
  if (!Array.isArray(game.enemies) || !Array.isArray(game.enemyProjectiles)) return;
  for (const enemy of game.enemies) {
    if (!enemy || !enemy.elite || !(Number(enemy.hp) > 0)) continue;
    const profile = ELITE_PROFILES[enemy.eliteKind] || ELITE_PROFILES.archer;
    let cd = Number(enemy.attackCooldown);
    if (!Number.isFinite(cd)) cd = 0;
    cd = Math.max(0, cd - dt);
    enemy.attackCooldown = cd;
    if (cd > 0) continue;

    const target = findEliteTarget(game, enemy);
    if (!target) {
      enemy.attackCooldown = 0;
      continue;
    }
    const damage = Number(enemy.attackDamage) > 0 ? Number(enemy.attackDamage) : profile.damage;
    const shotSpeed = Number(enemy.attackShotSpeed) > 0 ? Number(enemy.attackShotSpeed) : profile.shotSpeed;
    const shotKind = enemy.attackShotKind || profile.shotKind;
    game.enemyProjectiles.push({
      x: Number(enemy.x) || 0,
      y: (Number(enemy.y) || 0) - 14,
      targetX: target.x,
      targetY: target.y,
      speed: shotSpeed,
      damage,
      kind: shotKind,
      targetType: target.type,
      targetId: target.type === 'tower' ? target.id : null,
      sourceId: enemy.id,
      eliteKind: enemy.eliteKind,
      color: enemy.eliteColor || profile.color
    });
    const interval = Number(enemy.attackInterval) > 0 ? Number(enemy.attackInterval) : profile.interval;
    enemy.attackCooldown = interval;
    enemy.attackFlashUntil = game.elapsed + 0.25;
  }
}

function updateEnemyProjectiles(game, dt) {
  const list = Array.isArray(game.enemyProjectiles) ? game.enemyProjectiles : [];
  if (list.length === 0) return;
  const keep = [];
  for (const shot of list) {
    const tx = Number.isFinite(shot.targetX) ? shot.targetX : shot.x;
    const ty = Number.isFinite(shot.targetY) ? shot.targetY : shot.y;
    const dx = tx - shot.x;
    const dy = ty - shot.y;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(40, Number(shot.speed) || 180) * dt;
    if (dist > step && dist > 1e-6) {
      shot.x += (dx / dist) * step;
      shot.y += (dy / dist) * step;
      keep.push(shot);
      continue;
    }
    const damage = Math.max(0, Number(shot.damage) || 0);
    if (shot.targetType === 'tower') {
      const tower = (game.towers || []).find((t) => t.id === shot.targetId);
      if (tower) applyTowerDamage(game, tower, damage);
    } else if (shot.targetType === 'wall') {
      game.wallHp = Math.max(0, (Number(game.wallHp) || 0) - damage);
    }
  }
  game.enemyProjectiles = keep;
}

/* ------------------------------ Boss：阶段 / 技能 ------------------------------ */

/** 记录一次 Boss 技能表现事件，render 读取后画冲击波/冰圈/治疗等。 */
function pushBossEffect(game, effect) {
  if (!Array.isArray(game.bossEffects)) game.bossEffects = [];
  const life = Number(effect.life) > 0 ? Number(effect.life) : 0.5;
  game.bossEffects.push({ max: life, ...effect, life });
}

function updateBossEffects(game, dt) {
  if (!Array.isArray(game.bossEffects) || game.bossEffects.length === 0) {
    if (!Array.isArray(game.bossEffects)) game.bossEffects = [];
    return;
  }
  const keep = [];
  for (const effect of game.bossEffects) {
    effect.life = Number(effect.life) - dt;
    if (effect.life > 0) keep.push(effect);
  }
  game.bossEffects = keep;
}

/** 找范围内最近的 N 座活塔（用于 Boss 点杀 / 冰封 / 定身）。 */
function findNearestTowers(game, enemy, range, count = 1) {
  if (!Array.isArray(game.towers)) return [];
  const list = [];
  for (const tower of game.towers) {
    if (!tower || !(Number(tower.hp) > 0)) continue;
    const d = Math.hypot((Number(tower.x) || 0) - (Number(enemy.x) || 0),
      (Number(tower.y) || 0) - (Number(enemy.y) || 0));
    if (d <= range) list.push({ tower, d });
  }
  list.sort((a, b) => a.d - b.d);
  return list.slice(0, Math.max(0, count)).map((item) => item.tower);
}

function clearEnemySlow(enemy) {
  enemy.slowUntil = 0;
  enemy.slowFactor = 0;
}

function queueBossSummons(game, configIds, delay = 0.8) {
  if (!Array.isArray(game.spawnQueue)) game.spawnQueue = [];
  const ids = Array.isArray(configIds) ? configIds : [];
  ids.forEach((configId, index) => {
    game.spawnQueue.push({
      at: game.elapsed + Math.max(0, Number(delay) || 0) + index * 0.65,
      configId: String(configId)
    });
  });
  game.spawnQueue.sort((a, b) => a.at - b.at);
}

function spawnBossShot(game, enemy, spec, target) {
  game.enemyProjectiles = Array.isArray(game.enemyProjectiles) ? game.enemyProjectiles : [];
  game.enemyProjectiles.push({
    x: Number(enemy.x) || 0,
    y: (Number(enemy.y) || 0) - 18,
    targetX: Number(target.x) || 0,
    targetY: Number(target.y) || 0,
    speed: Number(spec.speed) || 200,
    damage: Number(spec.damage) || 1,
    kind: 'fireball',
    targetType: 'tower',
    targetId: target.id,
    sourceId: enemy.id,
    color: spec.color || enemy.color || '#fb923c',
    bossShot: true
  });
  enemy.attackFlashUntil = game.elapsed + 0.3;
}

/**
 * Boss 被动 / 阶段转换：
 *   铁角督军：半血激怒（自身移速 +20%）
 *   熔核巨像：半血熔核过载（攻击间隔 5→3s、移速 +20%）
 *   腐沼树王：每秒回复 8 生命（不超上限）
 *   虚空君王：66% 进入第二相（召唤 1 弓卫 + 1 火卫、移速 +15%）
 *             33% 进入第三相（移速再 +15%、虚空弹冷却 6→4s，清空减速）
 */
function updateBossPhases(game, dt) {
  if (!Array.isArray(game.enemies)) return;
  for (const enemy of game.enemies) {
    if (!enemy || !enemy.boss || !(Number(enemy.hp) > 0)) continue;
    const profile = BOSS_PROFILES[enemy.bossKind];
    if (!profile) continue;
    const ratio = Number(enemy.maxHp) > 0 ? Number(enemy.hp) / Number(enemy.maxHp) : 1;

    // 腐生：每秒回复 8 生命；每满 1 秒推一次治疗波表现。
    if (Number(profile.regenPerSecond) > 0) {
      const before = Number(enemy.hp) || 0;
      enemy.hp = Math.min(Number(enemy.maxHp) || before, before + Number(profile.regenPerSecond) * dt);
      enemy.bossHealTick = (Number(enemy.bossHealTick) || 0) + dt;
      if (enemy.bossHealTick >= 1) {
        enemy.bossHealTick -= 1;
        pushBossEffect(game, {
          type: 'heal', x: enemy.x, y: enemy.y - 26, color: '#86efac',
          r0: 8, r1: 30, life: 0.5
        });
      }
    }

    if (profile.hammer && profile.hammer.enrageAt > 0
      && !enemy.bossEnraged && ratio <= Number(profile.hammer.enrageAt)) {
      enemy.bossEnraged = true;
      enemy.baseSpeed = (Number(enemy.baseSpeed) || 0) * (Number(profile.hammer.enrageSpeed) || 1.2);
      pushBossEffect(game, {
        type: 'phase', x: enemy.x, y: enemy.y - 28, color: enemy.color || '#fbbf24',
        r0: 16, r1: 96, life: 0.8, label: '狂怒'
      });
    }

    if (profile.shot && profile.shot.overdriveAt > 0
      && !enemy.bossOverdrive && ratio <= Number(profile.shot.overdriveAt)) {
      enemy.bossOverdrive = true;
      enemy.baseSpeed = (Number(enemy.baseSpeed) || 0) * (Number(profile.shot.overdriveSpeed) || 1.2);
      if (enemy.bossCooldowns && Number(enemy.bossCooldowns.shot) > (Number(profile.shot.overdriveInterval) || 3)) {
        enemy.bossCooldowns.shot = Number(profile.shot.overdriveInterval) || 3;
      }
      pushBossEffect(game, {
        type: 'phase', x: enemy.x, y: enemy.y - 28, color: enemy.color || '#fb923c',
        r0: 16, r1: 110, life: 0.8, label: '熔核过载'
      });
    }

    if (profile.phases) {
      const phases = profile.phases;
      if (enemy.bossPhase < 2 && ratio <= Number(phases.secondAt)) {
        enemy.bossPhase = 2;
        clearEnemySlow(enemy);
        enemy.baseSpeed = (Number(enemy.baseSpeed) || 0) * (Number(phases.speedMult) || 1.15);
        queueBossSummons(game, phases.secondSummons, 0.9);
        pushBossEffect(game, {
          type: 'phase', x: enemy.x, y: enemy.y - 28, color: enemy.color || '#e879f9',
          r0: 18, r1: 130, life: 0.9, label: '第二相 · 王权'
        });
      }
      if (enemy.bossPhase < 3 && ratio <= Number(phases.thirdAt)) {
        enemy.bossPhase = 3;
        clearEnemySlow(enemy);
        enemy.baseSpeed = (Number(enemy.baseSpeed) || 0) * (Number(phases.speedMult) || 1.15);
        if (enemy.bossCooldowns && profile.shot && profile.shot.intervalPhase3) {
          enemy.bossCooldowns.shot = Math.min(
            Number(enemy.bossCooldowns.shot) || Number(profile.shot.intervalPhase3),
            Number(profile.shot.intervalPhase3)
          );
        }
        pushBossEffect(game, {
          type: 'phase', x: enemy.x, y: enemy.y - 28, color: '#f0abfc',
          r0: 22, r1: 160, life: 1.0, label: '终焉'
        });
      }
    }
  }
}

/**
 * Boss 技能计时器：
 *   铁角督军：破阵重击（6.5s，90px，1 塔伤）
 *   熔核巨像：熔岩炮击（5s，160px，2 塔伤，弹速 180）
 *   霜冠女王：冰封新星（7.5s，200px 最近 2 塔冻结 2.5s）+ 霜环（8s，150px，1 塔伤）
 *   腐沼树王：根须缠绕（9s，200px 最近 2 塔定身 2s）
 *   虚空君王：虚空凝视（6s，180px，2 塔伤，弹速 220；第三相 4s）
 */
function updateBossSkills(game, dt) {
  if (!Array.isArray(game.enemies)) return;
  for (const enemy of game.enemies) {
    if (!enemy || !enemy.boss || !(Number(enemy.hp) > 0)) continue;
    const profile = BOSS_PROFILES[enemy.bossKind];
    if (!profile) continue;
    const cd = enemy.bossCooldowns || (enemy.bossCooldowns = {});

    if (profile.hammer) {
      cd.hammer = Math.max(0, (Number(cd.hammer) || 0) - dt);
      if (cd.hammer <= 0) {
        const [tower] = findNearestTowers(game, enemy, profile.hammer.range, 1);
        if (tower) {
          applyTowerDamage(game, tower, profile.hammer.damage);
          pushBossEffect(game, {
            type: 'slam', x: tower.x, y: tower.y - 12, color: enemy.color || '#d6b26a',
            r0: 6, r1: 42, life: 0.5
          });
          cd.hammer = Number(profile.hammer.interval) || 6.5;
          enemy.attackFlashUntil = game.elapsed + 0.3;
        }
      }
    }

    if (profile.shot) {
      cd.shot = Math.max(0, (Number(cd.shot) || 0) - dt);
      if (cd.shot <= 0) {
        const [target] = findNearestTowers(game, enemy, profile.shot.range, 1);
        if (target) {
          spawnBossShot(game, enemy, profile.shot, target);
          let interval = Number(profile.shot.interval) || 5;
          if (enemy.bossOverdrive && profile.shot.overdriveInterval) interval = Number(profile.shot.overdriveInterval);
          if (enemy.bossPhase >= 3 && profile.shot.intervalPhase3) interval = Number(profile.shot.intervalPhase3);
          cd.shot = interval;
        }
      }
    }

    if (profile.nova) {
      cd.nova = Math.max(0, (Number(cd.nova) || 0) - dt);
      if (cd.nova <= 0) {
        const targets = findNearestTowers(game, enemy, profile.nova.range, profile.nova.count);
        if (targets.length > 0) {
          for (const tower of targets) {
            tower.frozenUntil = Math.max(Number(tower.frozenUntil) || 0,
              game.elapsed + (Number(profile.nova.duration) || 2.5));
          }
          pushBossEffect(game, {
            type: 'nova', x: enemy.x, y: enemy.y - 18, color: '#bfe8ff',
            r0: 18, r1: Number(profile.nova.range) || 200, life: 0.65
          });
          cd.nova = Number(profile.nova.interval) || 7.5;
          enemy.attackFlashUntil = game.elapsed + 0.3;
        }
      }
    }

    if (profile.ring) {
      cd.ring = Math.max(0, (Number(cd.ring) || 0) - dt);
      if (cd.ring <= 0) {
        const [tower] = findNearestTowers(game, enemy, profile.ring.range, 1);
        if (tower) {
          applyTowerDamage(game, tower, profile.ring.damage);
          pushBossEffect(game, {
            type: 'frost-ring', x: tower.x, y: tower.y - 12, color: '#93c5fd',
            r0: 4, r1: 32, life: 0.45
          });
          cd.ring = Number(profile.ring.interval) || 8;
          enemy.attackFlashUntil = game.elapsed + 0.25;
        }
      }
    }

    if (profile.root) {
      cd.root = Math.max(0, (Number(cd.root) || 0) - dt);
      if (cd.root <= 0) {
        const targets = findNearestTowers(game, enemy, profile.root.range, profile.root.count);
        if (targets.length > 0) {
          for (const tower of targets) {
            tower.rootedUntil = Math.max(Number(tower.rootedUntil) || 0,
              game.elapsed + (Number(profile.root.duration) || 2));
            pushBossEffect(game, {
              type: 'root', x: tower.x, y: tower.y - 12, color: '#86efac',
              r0: 4, r1: 32, life: 0.55
            });
          }
          cd.root = Number(profile.root.interval) || 9;
          enemy.attackFlashUntil = game.elapsed + 0.3;
        }
      }
    }
  }
}

/* ------------------------------ 塔：索敌与开火 ------------------------------ */

/** 当前攻速倍率：在 buffs.hasteUntil 之前为 1.5 倍，否则 1 倍。 */
function getHasteMultiplier(game) {
  return game.elapsed < (game.buffs?.hasteUntil ?? 0) ? HASTE_FACTOR : 1;
}

function angleDiffDeg(a, b) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * 机枪类 `rotationMode === 'sweep'` 的炮管朝向：在 `sweepArcDeg` 范围内来回扫，
 * 每秒扫 `sweepSpeedDeg` 度。当前朝向 angleDeg 是后面判断 120°/60° 扇形射界的中心。
 */
function advanceTowerAim(tower, dt) {
  if (!tower || tower.rotationMode !== 'sweep') return;
  const sweep = Math.max(0, Number(tower.sweepArcDeg) || 0);
  if (!(sweep > 0)) return;
  const center = Number(tower.arcCenterDeg) || 0;
  const speed = Math.max(1, Number(tower.sweepSpeedDeg) || 90);
  const lo = center - sweep / 2;
  const hi = center + sweep / 2;
  let angle = Number(tower.aimAngleDeg);
  if (!Number.isFinite(angle)) angle = center;
  let dir = Number(tower.aimDir) || 1;
  angle += dir * speed * dt;
  if (angle >= hi) {
    angle = hi;
    dir = -1;
  } else if (angle <= lo) {
    angle = lo;
    dir = 1;
  }
  tower.aimAngleDeg = angle;
  tower.aimDir = dir;
}

/**
 * 索敌优先级：射程内 progress 最大的敌人 —— 也就是沿路径走得最远、离城墙最近的那个。
 * 先打离城墙最近的，能最大限度减少漏怪；progress 相同则保留先遇到的。
 * `rotationMode === 'sweep'` 且配置了 attackArcDeg 的塔（机枪）只能打当前朝向的扇形内；
 * rotationMode === 'full' 的塔（喷火器/重机枪等）可以 360° 转向任何敌人。
 */
// B5：塔只攻击「临近道路」上的小怪。以离塔最近的路段为基准，距离差在这个范围内的
// 路段都算临近；这样塔不会隔着几条路打到远处通道的怪。测试里手动摆放的敌人可能
// pathIndex 无效，用坐标兜底找最近路段，保证既有测试不受影响。
const ROAD_ADJACENT_EXTRA = 130;
const towerNearbyRoadCache = new WeakMap();

function getTowerNearbySegments(tower, path) {
  const cached = towerNearbyRoadCache.get(tower);
  if (cached && cached.path === path) return cached.segments;
  const segments = new Set();
  if (!Array.isArray(path) || path.length < 2) {
    towerNearbyRoadCache.set(tower, { path, segments });
    return segments;
  }
  const dists = [];
  let minDist = Infinity;
  for (let i = 1; i < path.length; i += 1) {
    const d = pointToSegmentDistance(tower.x, tower.y, path[i - 1], path[i]);
    dists.push(d);
    if (d < minDist) minDist = d;
  }
  const limit = minDist + ROAD_ADJACENT_EXTRA + 1e-9;
  for (let s = 0; s < dists.length; s += 1) {
    if (dists[s] <= limit) segments.add(s);
  }
  towerNearbyRoadCache.set(tower, { path, segments });
  return segments;
}

function getEnemySegmentIndex(enemy, path) {
  const count = path.length - 1;
  const idx = Number(enemy.pathIndex);
  if (Number.isInteger(idx) && idx >= 0 && idx < count) return idx;
  let best = Infinity;
  let bestIdx = 0;
  for (let s = 0; s < count; s += 1) {
    const d = pointToSegmentDistance(enemy.x, enemy.y, path[s], path[s + 1]);
    if (d < best) { best = d; bestIdx = s; }
  }
  return bestIdx;
}

function findTarget(game, tower) {
  const useArc = tower.rotationMode === 'sweep' && Number(tower.attackArcDeg) > 0;
  const halfArc = useArc ? Number(tower.attackArcDeg) / 2 : 0;
  const aim = Number(tower.aimAngleDeg) || 0;
  const path = game.path;
  const nearbySegments = Array.isArray(path) && path.length >= 2
    ? getTowerNearbySegments(tower, path)
    : null;
  let best = null;
  for (const enemy of game.enemies) {
    if (enemy.hp <= 0) continue;
    if (nearbySegments && !nearbySegments.has(getEnemySegmentIndex(enemy, path))) continue;
    const dist = Math.hypot(enemy.x - tower.x, enemy.y - tower.y);
    if (dist > tower.range) continue;
    if (useArc) {
      const toEnemy = Math.atan2(enemy.y - tower.y, enemy.x - tower.x) * 180 / Math.PI;
      if (Math.abs(angleDiffDeg(toEnemy, aim)) > halfArc + 0.01) continue;
    }
    if (!best || enemy.progress > best.progress) best = enemy;
  }
  return best;
}

/**
 * 塔 buff 到期结算：能量豆在 expiresAt 到期后恢复；
 * 不稳定能量豆（destroyAfter）到期后把这座塔从场上移除。
 */
function updateTowerBuffs(game) {
  if (!Array.isArray(game.towers)) return;
  const keep = [];
  for (const tower of game.towers) {
    const buff = tower.buff;
    if (buff && buff.expiresAt > 0 && game.elapsed >= buff.expiresAt) {
      if (buff.destroyAfter) {
        // 效果结束后损毁该塔，不留在场上
        continue;
      }
      tower.buff = null;
    }
    keep.push(tower);
  }
  game.towers = keep;
}

/** 塔当前伤害：ct2333 的能量豆 buff 在此乘算。 */
function getTowerDamage(tower) {
  let dmg = Number(tower.damage) || 0;
  const buff = tower.buff;
  if (buff && buff.multiplier > 0 && (buff.expiresAt === 0 || gameTimeAllows(buff))) {
    dmg *= buff.multiplier;
  }
  return dmg;
}

// dpsBuff 的到期判定放在 updateGame 里统一处理；这里的 helper 只做「未到期」判断。
// 用一个模块级的当前时刻（每次 updateGame 开头写入），避免改函数签名。
let _now = 0;
function gameTimeAllows(buff) {
  return _now < (Number(buff.expiresAt) || 0);
}

function updateTowers(game, dt) {
  const haste = getHasteMultiplier(game);
  for (const tower of game.towers) {
    // Boss 控制：霜冠女王冰封 / 腐沼树王根须缠绕期间，塔不能攻击（仍可被升级 / 回血）。
    const frozen = Number(tower.frozenUntil) > game.elapsed;
    const rooted = Number(tower.rootedUntil) > game.elapsed;
    if (frozen || rooted) {
      tower.cooldown = Math.max(0, Number(tower.cooldown) || 0);
      continue;
    }
    advanceTowerAim(tower, dt);
    tower.cooldown = Math.max(0, (Number(tower.cooldown) || 0) - dt * haste);
    if (tower.cooldown > 0) continue;

    const target = findTarget(game, tower);
    if (!target) {
      tower.cooldown = 0;
      continue;
    }

    // costPerShot：毁灭激光 / 重机枪每次开火消耗金币；金币不足则本轮不开火。
    const perShot = Number(tower.costPerShot) || 0;
    if (perShot > 0 && (Number(game.gold) || 0) < perShot) {
      tower.cooldown = 0.1;
      continue;
    }
    if (perShot > 0) game.gold -= perShot;

    // 360° 旋转的塔（喷火器/重机枪/火炮/激光）开火时把朝向对准当前目标：
    // 喷火器的 60° 扇形伤害以这个方向为中轴；渲染的扇形范围也用它。
    if (tower.rotationMode === 'full') {
      tower.aimAngleDeg = Math.atan2(target.y - tower.y, target.x - tower.x) * 180 / Math.PI;
    }

    // cooldown 是「距离下一次开火还差多少秒」：接下来要等 1 / 每秒攻击次数
    const fireRate = Math.max(0.01, Number(tower.fireRate) || 1);
    tower.cooldown = 1 / fireRate;

    const kind = tower.kind;
    const damage = getTowerDamage(tower);

    // barrage：重机枪一次倾泻多发弹幕，每发独立追踪目标（穿声明：pierce 由命中点附近的溅射体现）。
    if (kind === 'barrage') {
      const count = Math.max(1, Number(tower.barrageCount) || 1);
      const spread = Number(tower.spreadArcDeg) || 0;
      for (let i = 0; i < count; i += 1) {
        const angle = spread > 0 ? (i / Math.max(1, count - 1) - 0.5) * spread * Math.PI / 180 : 0;
        const dx = target.x - tower.x;
        const dy = target.y - tower.y;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        game.projectiles.push({
          x: tower.x,
          y: tower.y,
          targetX: tower.x + dx * cos - dy * sin,
          targetY: tower.y + dx * sin + dy * cos,
          damage,
          speed: PROJECTILE_SPEED.barrage,
          kind: 'barrage',
          splashRadius: 0,
          targetId: target.id,
          color: tower.color,
          pierce: Number(tower.pierce) || 0
        });
      }
      continue;
    }

    game.projectiles.push({
      x: tower.x,
      y: tower.y,
      targetX: target.x,
      targetY: target.y,
      damage,
      speed: PROJECTILE_SPEED[kind] || PROJECTILE_SPEED.arrow,
      kind,
      splashRadius: kind === 'cannon' ? (Number(tower.aoeRadius) || SPLASH_RADIUS) : SPLASH_RADIUS,
      targetId: target.id,
      color: tower.color,
      pierce: Number(tower.pierce) || 0,
      // 扇形喷火（cone）的命中判定用：起点、扇面角度、扇面长度。
      originX: tower.x,
      originY: tower.y,
      attackArcDeg: Number(tower.attackArcDeg) || 0,
      coneLength: Number(tower.coneLength) || Number(tower.range) || 0,
      pierceFalloff: Number(tower.pierceFalloff) || 0,
      slowFactor: Number(tower.slowFactor) || 0,
      slowDuration: Number(tower.slowDuration) || 0,
      burnDamage: Number(tower.burnDamage) || 0,
      burnDuration: Number(tower.burnDuration) || 0,
      burnTickInterval: Number(tower.burnTickInterval) || 1
    });
  }
}

/* ------------------------------ 子弹：飞行与结算 ------------------------------ */

function findEnemyById(game, id) {
  for (const enemy of game.enemies) {
    if (enemy.id === id && enemy.hp > 0) return enemy;
  }
  return null;
}

function damageEnemy(enemy, amount) {
  if (!enemy || enemy.hp <= 0) return;
  // Boss 的伤害修正（腐沼树王「根须护甲」：受到伤害 -15%），普通敌人没有这个字段。
  const mult = Number(enemy.damageTakenMult);
  const raw = Math.max(0, Number(amount) || 0);
  const actual = Number.isFinite(mult) && mult > 0 ? raw * mult : raw;
  enemy.hp = Math.max(0, enemy.hp - actual);
}

function updateProjectiles(game, dt) {
  const keep = [];
  for (const proj of game.projectiles) {
    // 追踪弹：目标还活着就更新瞄准点，目标已死则飞向最后记录的位置
    const target = proj.targetId !== undefined ? findEnemyById(game, proj.targetId) : null;
    if (target) {
      proj.targetX = target.x;
      proj.targetY = target.y;
    }

    const dx = proj.targetX - proj.x;
    const dy = proj.targetY - proj.y;
    const dist = Math.hypot(dx, dy);
    const step = (Number(proj.speed) || 300) * dt;

    if (dist > step && dist > 1e-6) {
      proj.x += (dx / dist) * step;
      proj.y += (dy / dist) * step;
      keep.push(proj);
      continue;
    }

    // 命中：结算伤害
    proj.x = proj.targetX;
    proj.y = proj.targetY;
    resolveHit(game, proj, target);
  }
  game.projectiles = keep;
}

/**
 * 伤害结算：
 *  - 箭塔 arrow ：只打主目标
 *  - 冰塔 ice   ：打主目标并让它减速 40%（slowUntil = 当前时刻 + 2 秒），重复命中只刷新时间
 *  - 炮塔 cannon：以命中点为圆心 40px 内所有敌人一起吃满伤害（主目标也在圈内，只结算一次）
 */
function resolveHit(game, proj, target) {
  const damage = Number(proj.damage) || 0;

  // 炮塔 / 火炮：命中点范围内的敌人一起吃满伤害
  if (proj.kind === 'cannon') {
    const radius = Number(proj.splashRadius) || SPLASH_RADIUS;
    for (const enemy of game.enemies) {
      if (enemy.hp <= 0) continue;
      if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) <= radius) damageEnemy(enemy, damage);
    }
    return;
  }

  // beam（冰冻激光 / 毁灭激光）：pierce<0 表示穿透直线上全部敌人；否则只打主目标。
  // pierceFalloff>0 时伤害按命中顺序逐个衰减，避免一发清空整列。
  if (proj.kind === 'beam') {
    const pierce = Number(proj.pierce) || 0;
    if (pierce < 0) {
      const dx = proj.targetX - proj.x;
      const dy = proj.targetY - proj.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const falloff = Number(proj.pierceFalloff) || 0;
      const hits = [];
      for (const enemy of game.enemies) {
        if (enemy.hp <= 0) continue;
        const ex = enemy.x - proj.x;
        const ey = enemy.y - proj.y;
        const along = ex * ux + ey * uy;
        if (along < 0 || along > len) continue;
        const perp = Math.abs(ex * uy - ey * ux);
        if (perp <= 18) hits.push({ enemy, along });
      }
      // 按离塔由近到远结算，保证衰减顺序与光束方向一致
      hits.sort((a, b) => a.along - b.along);
      hits.forEach((hit, index) => {
        const hitDamage = falloff > 0 ? damage * Math.pow(falloff, index) : damage;
        applyOnHit(game, proj, hit.enemy, hitDamage);
      });
      return;
    }
    if (target && target.hp > 0) applyOnHit(game, proj, target, damage);
    return;
  }

  // cone（喷火器）：真正的 60° 扇形喷火（以开火时朝向为中轴、长度 tower.range）。
  // 以前是「命中点周围 40px 的圆」，和卡牌说明里的“60度射角范围”不符，2.1 修正为扇形。
  if (proj.kind === 'cone') {
    const ox = Number.isFinite(proj.originX) ? proj.originX : proj.x;
    const oy = Number.isFinite(proj.originY) ? proj.originY : proj.y;
    const reach = Number(proj.coneLength) || Math.max(1, Math.hypot(proj.targetX - ox, proj.targetY - oy));
    const halfArc = Math.max(1, Number(proj.attackArcDeg) || 60) * Math.PI / 360;
    const aim = Math.atan2(proj.targetY - oy, proj.targetX - ox);
    for (const enemy of game.enemies) {
      if (enemy.hp <= 0) continue;
      const dx = enemy.x - ox;
      const dy = enemy.y - oy;
      if (dx * dx + dy * dy > reach * reach) continue;
      const diff = Math.atan2(Math.sin(Math.atan2(dy, dx) - aim), Math.cos(Math.atan2(dy, dx) - aim));
      if (Math.abs(diff) > halfArc + 1e-6) continue;
      applyOnHit(game, proj, enemy, damage);
    }
    return;
  }

  if (proj.kind === 'barrage' && (Number(proj.pierce) || 0) > 0) {
    const radius = 26;
    for (const enemy of game.enemies) {
      if (enemy.hp <= 0) continue;
      if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) <= radius) damageEnemy(enemy, damage);
    }
    return;
  }

  // arrow / ice / hitscan / barrage(默认)：单体
  if (!target || target.hp <= 0) return;
  applyOnHit(game, proj, target, damage);
}

/** 命中后附加减速 / 灼烧（冰塔、冰冻激光、喷火器）。 */
function applyOnHit(game, proj, enemy, damage) {
  damageEnemy(enemy, damage);
  if (enemy.hp <= 0) return;
  const sFactor = Number(proj.slowFactor) || 0;
  if (sFactor > 0) {
    applySlow(enemy, sFactor, game.elapsed + (Number(proj.slowDuration) || 2));
  } else if (proj.kind === 'ice') {
    applySlow(enemy, SLOW_FACTOR, game.elapsed + SLOW_DURATION);
  }
  const burnDamage = Number(proj.burnDamage) || 0;
  // 熔核巨像的「熔岩之躯」免疫灼烧持续伤害。
  if (burnDamage > 0 && !enemy.burnImmune) {
    enemy.burnDamage = burnDamage;
    enemy.burnTickInterval = Number(proj.burnTickInterval) || 1;
    // 只续灼烧时长，不重置下一跳时间：喷火器每秒命中 6 次，
    // 若每次命中都把 burnNextTick 推到未来一个周期，灼烧永远等不到结算。
    enemy.burnUntil = game.elapsed + (Number(proj.burnDuration) || 3);
    if (!enemy.burnNextTick || enemy.burnNextTick <= game.elapsed) {
      enemy.burnNextTick = game.elapsed + enemy.burnTickInterval;
    }
  }
}

/**
 * 对敌人施加减速：普通敌人按原值生效；
 * Boss 有 slowResist（0.5 = 减速幅度减半，例如 0.6 → 0.8），霜冠女王 slowImmune 完全免疫。
 */
function applySlow(enemy, factor, until) {
  if (!enemy || enemy.hp <= 0 || enemy.slowImmune) return;
  let applied = Math.max(0.05, Number(factor) || SLOW_FACTOR);
  const resist = Math.max(0, Math.min(1, Number(enemy.slowResist) || 0));
  if (resist > 0) applied = 1 - (1 - applied) * (1 - resist);
  enemy.slowFactor = applied;
  enemy.slowUntil = until;
  enemy.speed = enemy.baseSpeed * applied;
}

/** 把血量 ≤0 的敌人移出数组，同时按 reward 加金币（每只只结算一次，因为移出后再也扫不到）。 */
function cleanupDeadEnemies(game) {
  if (!game.enemies.some((e) => e.hp <= 0)) return;
  const alive = [];
  for (const enemy of game.enemies) {
    if (enemy.hp <= 0) {
      game.gold += Number(enemy.reward) || 0;
    } else {
      alive.push(enemy);
    }
  }
  game.enemies = alive;
}

/* ------------------------------ 建塔 ------------------------------ */

/**
 * @param {import('./types.js').GameState} game
 * @param {string} configId 塔配置 id（"1"/"2"/"3"），C 已把卡牌 value 转成字符串
 * @param {number} x
 * @param {number} y
 * @returns {boolean} 是否建造成功
 *
 * 说明：塔的「费用」是卡牌费用（energy），由 C 的 playCard 扣除；towers.json 里也没有
 * 金币价格，所以这里不扣金币，gold 只作为击杀奖励。位置校验与 D 的拖拽预览阈值一致。
 */
export function placeTower(game, configId, x, y) {
  if (!game) return false;
  if (game.status === 'won' || game.status === 'lost') return false;

  const cfg = towerConfigs.get(String(configId));
  if (!cfg) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

  // 0. 到达当前关卡的塔位上限后，必须先腾出位置（被精英怪摧毁）才能继续建。
  if (Array.isArray(game.towers) && game.towers.length >= getTowerLimit(game)) return false;

  // 1. 必须在画布内（留一点边距，避免塔画一半在屏幕外）
  if (x < EDGE_MARGIN || x > FIELD_WIDTH - EDGE_MARGIN) return false;
  if (y < EDGE_MARGIN || y > FIELD_HEIGHT - EDGE_MARGIN) return false;

  // 2. 不能压在路径上：点到折线最短距离必须 ≥ 40px
  if (!Array.isArray(game.path) || game.path.length < 2) return false;
  if (distanceToPath(game.path, x, y) < PATH_CLEARANCE) return false;

  // 3. 不能和已有塔挤在一起：中心距 ≥ 34px
  for (const tower of game.towers) {
    if (Math.hypot(tower.x - x, tower.y - y) < TOWER_GAP) return false;
  }

  if (!game.nextIds) game.nextIds = { tower: 1, enemy: 1 };
  const kind = getTowerKind(cfg);
  const tower = {
    id: `t${game.nextIds.tower}`,
    configId: String(cfg.id),
    x,
    y,
    cooldown: 0,
    hp: TOWER_MAX_HP,
    maxHp: TOWER_MAX_HP,
    // 以下为追加字段：复制一份配置数值，升级只改塔对象本身
    kind,
    damage: Number(cfg.damage) || 0,
    range: Number(cfg.range) || 0,
    fireRate: Number(cfg.fireRate) || 1,
    level: 0,
    color: cfg.color,
    name: cfg.name || String(cfg.id),
    // ctr2333 原设计的机制字段（缺省值为 0/false，updateTowers 只在 >0 时读取）
    projectile: cfg.projectile || kind,
    attackArcDeg: Number(cfg.attackArcDeg) || 0,
    sweepArcDeg: Number(cfg.sweepArcDeg) || 0,
    arcCenterDeg: Number(cfg.arcCenterDeg) || 0,
    sweepSpeedDeg: Number(cfg.sweepSpeedDeg) || 0,
    coneLength: Number(cfg.coneLength) || 0,
    minRange: Number(cfg.minRange) || 0,
    maxRange: Number(cfg.maxRange) || 0,
    // 当前炮管/瞄准朝向（度）。sweep 模式每帧由 advanceTowerAim 更新；full 模式开火时对准目标。
    aimAngleDeg: Number(cfg.arcCenterDeg) || 0,
    aimDir: 1,
    aoeRadius: Number(cfg.aoeRadius) || 0,
    burnDamage: Number(cfg.burnDamage) || 0,
    burnDuration: Number(cfg.burnDuration) || 0,
    burnTickInterval: Number(cfg.burnTickInterval) || 1,
    slowFactor: Number(cfg.slowFactor) || 0,
    slowDuration: Number(cfg.slowDuration) || 0,
    pierce: cfg.pierce === undefined ? 0 : Number(cfg.pierce),
    pierceFalloff: Number(cfg.pierceFalloff) || 0,
    barrageCount: Number(cfg.barrageCount) || 0,
    spreadArcDeg: Number(cfg.spreadArcDeg) || 0,
    costPerShot: Number(cfg.costPerShot) || 0,
    rotationMode: cfg.rotationMode || 'none',
    rangeBand: cfg.rangeBand || ''
  };
  game.nextIds.tower += 1;
  game.towers.push(tower);
  return true;
}

/* ------------------------------ 卡牌效果入口（供 C 调用） ------------------------------ */

/**
 * 统一执行战斗类卡牌效果。
 * @param {import('./types.js').GameState} game
 * @param {string} effect
 * @param {number} [value]
 * @param {{x:number,y:number}} [target]
 * @returns {number|boolean} nukeEnemies 返回击杀数，upgradeTower 返回是否成功，其余返回 true/false
 */
export function applyEffect(game, effect, value, target) {
  if (!game) return false;
  if (!game.buffs) game.buffs = { hasteUntil: 0 };

  // dpsBuff：能量豆 / 不稳定能量豆。value 是 { multiplier, duration, destroyAfter } 对象，
  // target 是要 buff 的塔实例（由 C 的 applyDpsBuff 选定）。
  if (effect === 'dpsBuff') {
    if (!target || !Array.isArray(game.towers) || !game.towers.includes(target)) return false;
    const multiplier = Number(value?.multiplier) || 2;
    const duration = Number(value?.duration) || 0;
    target.buff = {
      multiplier,
      duration,
      expiresAt: duration > 0 ? game.elapsed + duration : 0,
      destroyAfter: Boolean(value?.destroyAfter)
    };
    return true;
  }

  const amount = value === undefined || value === null || !Number.isFinite(Number(value)) ? null : Number(value);

  switch (effect) {
    case 'hasteTowers': {
      // value 表示持续秒数；不传或 ≤0 时用默认 5 秒。攻速倍率固定 ×1.5。
      const duration = amount !== null && amount > 0 ? amount : HASTE_DURATION;
      const base = Math.max(game.elapsed, game.buffs.hasteUntil || 0);
      game.buffs.hasteUntil = base + duration;
      return true;
    }
    case 'nukeEnemies': {
      // 全场敌人各扣 value 点血（默认 15），死亡立即清理并结算金币
      const damage = amount !== null && amount > 0 ? amount : 15;
      for (const enemy of game.enemies) {
        if (enemy.hp > 0) damageEnemy(enemy, damage);
      }
      const killed = game.enemies.filter((e) => e.hp <= 0).length;
      cleanupDeadEnemies(game);
      return killed;
    }
    case 'upgradeTower': {
      if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return false;
      let nearest = null;
      let nearestDist = Infinity;
      for (const tower of game.towers) {
        const d = Math.hypot(tower.x - target.x, tower.y - target.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = tower;
        }
      }
      if (!nearest || nearestDist > UPGRADE_RADIUS) return false;
      nearest.damage = nearest.damage * UPGRADE_DAMAGE_MULT;
      nearest.range = nearest.range + UPGRADE_RANGE_BONUS;
      nearest.level = (Number(nearest.level) || 0) + 1;
      // 2.7 新机制：升级时血量上限 +2，并把血量回满（被精英怪打残后可用升级修好）。
      const hpMax = Number.isFinite(Number(nearest.maxHp)) && Number(nearest.maxHp) > 0
        ? Number(nearest.maxHp)
        : TOWER_MAX_HP;
      nearest.maxHp = hpMax + TOWER_MAX_HP_UPGRADE_BONUS;
      nearest.hp = nearest.maxHp;
      return true;
    }
    default:
      return false;
  }
}
