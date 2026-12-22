import { createGame, updateGame, startWave, setLevel, LEVELS } from './game.js?v=20261222zb';
import { initCardSystem, drawCard, playCard, refreshHand } from './cards.js?v=20261222zb';
import { initRenderer, render } from './render.js?v=20261222zb';

// A 负责：总集成层。这里只调用 B/C/D 导出的接口，不修改他们文件里的实现。

const $ = (selector) => document.querySelector(selector);
const dom = {
  canvas: $('#battlefield'),
  levelInfo: $('#level-info'),
  wallHp: $('#wall-hp'),
  waveInfo: $('#wave-info'),
  energyInfo: $('#energy-info'),
  refreshHand: $('#refresh-hand'),
  speedToggle: $('#speed-toggle'),
  pause: $('#toggle-pause'),
  restart: $('#restart'),
  hand: $('#hand')
};

let game = createGame();
let cards = initCardSystem(game);
let renderer = initRenderer(dom.canvas);

let paused = false;
let clock = 0;
let lastTime = 0;
let frameId = 0;
let waveStartedAt = 0;
let gameOverReported = false;
const loggedErrors = new Set();

// 自动下一波：波次清空后进入 intermission 倒计时（游戏内秒），到点自动开下一波。
const INTERMISSION_SECONDS = 6;
let intermission = INTERMISSION_SECONDS;
// B6：刷新手牌消耗 1 点费用（快捷键 E）。
const REFRESH_HAND_COST = 1;
// 游戏速度：1x / 2x / 3x，只放大游戏时间流速，不改真实帧率。
const SPEED_STEPS = [1, 2, 3];
let speedIndex = 0;

/* ------------------------------------------------------------------ 测试版（免费模式） */
// 只有 test.html（本地/在线测试版）会在加载前设置 window.__LASTWALL_FREE_MODE__ = true，
// 或者用 ?free=1 打开；正常入口 index.html 不设置，保持原始费用规则。
// 免费模式下：能量持续补到 99（HUD 显示「费用 ∞」），金币补到 9999，
// 方便连续测试卡牌与塔的表现。这是「本地测试版」专用，不代表正式平衡。
const FREE_ENERGY = 99;
const FREE_GOLD = 9999;
const FREE_MODE = (() => {
  try {
    if (typeof window !== 'undefined' && window.__LASTWALL_FREE_MODE__ === true) return true;
    if (typeof window !== 'undefined' && window.location) {
      return new URLSearchParams(window.location.search).get('free') === '1';
    }
  } catch (err) {
    /* 非浏览器环境（测试）直接当普通模式 */
  }
  return false;
})();

/** 免费模式：把能量与金币补到测试用量；普通模式下什么都不做。 */
function applyFreeMode() {
  if (!FREE_MODE) return;
  if (cards) {
    cards.maxEnergy = Math.max(FREE_ENERGY, Number(cards.maxEnergy) || 0);
    if (!Number.isFinite(cards.energy) || cards.energy < FREE_ENERGY) cards.energy = FREE_ENERGY;
  }
  if (game && (!Number.isFinite(game.gold) || game.gold < FREE_GOLD)) game.gold = FREE_GOLD;
}

function normalize() {
  game.maxWallHp ??= 20;
  game.maxWave ??= 10;
  game.wave ??= 0;
  game.gold ??= 0;
  game.path ??= [];
  game.enemies ??= [];
  game.towers ??= [];
  game.projectiles ??= [];
  game.status ??= 'ready';
  game.elapsed ??= 0;
  cards.hand ??= [];
  cards.drawPile ??= [];
  cards.discardPile ??= [];
  cards.energy ??= 4;
  cards.maxEnergy ??= 4;
}

function safe(key, fn, ...args) {
  if (typeof fn !== 'function') return undefined;
  try {
    return fn(...args);
  } catch (error) {
    if (!loggedErrors.has(key)) {
      console.error(`[最后一道墙] ${key} 调用失败`, error);
      loggedErrors.add(key);
    }
    return undefined;
  }
}

function emitHud() {
  const detail = {
    wallHp: game.wallHp,
    wave: game.wave,
    maxWave: game.maxWave,
    // BGM 按关卡切换：把当前关卡号一并发给 cards.js 的音乐模块（0-based）。
    levelIndex: game.levelIndex ?? 0,
    energy: cards.energy,
    gold: game.gold,
    status: game.status
  };
  window.dispatchEvent(new CustomEvent('lastwall:hudchange', { detail }));

  dom.levelInfo.textContent = `第 ${(game.levelIndex ?? 0) + 1} 关 ${game.levelName || ''}`;
  dom.wallHp.textContent = `城墙 ${game.wallHp}/${game.maxWallHp}`;
  // 波间倒计时显示「下一波 N 秒」，战斗中显示常规波次。
  const inCountdown = game.status === 'ready' && intermission > 0 && !gameOverReported;
  dom.waveInfo.textContent = inCountdown
    ? `下一波 ${Math.ceil(intermission)} 秒`
    : `第 ${game.wave} / ${game.maxWave} 波`;
  dom.energyInfo.textContent = FREE_MODE ? '费用 ∞' : `费用 ${cards.energy}`;
  if (FREE_MODE) {
    dom.energyInfo.title = '本地测试版：无限费用 + 金币充足，仅用于测试卡牌与塔的表现。';
    document.body.classList.add('lw-free-mode');
  }
  dom.speedToggle.textContent = `速度 ${SPEED_STEPS[speedIndex]}x`;
  dom.speedToggle.classList.toggle('is-fast', SPEED_STEPS[speedIndex] > 1);
  const gameOver = game.status === 'won' || game.status === 'lost';
  dom.speedToggle.disabled = gameOver;
  dom.pause.disabled = gameOver;
  // 刷新按钮：结束后或费用不足 1 点时禁用。
  dom.refreshHand.disabled = gameOver || (Number(cards.energy) || 0) < REFRESH_HAND_COST;
}

function refillHand() {
  // 手牌上限：正式版 4 张；测试版 cards.handLimit 会等于全部卡牌数（摊开所有卡）。
  const limit = Number(cards.handLimit) > 0 ? Number(cards.handLimit) : 4;
  for (let i = 0; i < limit + 4 && cards.hand.length < limit; i += 1) {
    const card = safe('drawCard', drawCard, cards);
    if (!card) break;
    cards.hand.push(card);
  }
}

function reportGameOver() {
  if (gameOverReported) return;
  if (game.wallHp <= 0) game.status = 'lost';
  // 第 5 波 Boss 延迟入场：场上暂时无敌人但出生队列仍有单位时不能判通关。
  else if (game.wave >= game.maxWave
    && game.enemies.length === 0
    && (!Array.isArray(game.spawnQueue) || game.spawnQueue.length === 0)) {
    game.status = 'won';
  }

  if (game.status === 'won' || game.status === 'lost') {
    gameOverReported = true;
    window.dispatchEvent(new CustomEvent('lastwall:gameover', { detail: { status: game.status } }));
  }
}

function checkWaveComplete() {
  if (game.status !== 'running') return;
  if (clock - waveStartedAt < 0.5) return;
  // 必须同时等出生队列清空：Boss 在开波后 1.5 秒才入场，
  // 若只看场上敌人，清怪快的阵容可能提前把第 5 波判完成。
  if (game.enemies.length !== 0) return;
  if (Array.isArray(game.spawnQueue) && game.spawnQueue.length !== 0) return;
  game.status = 'ready';
  // 回合开始：费用补满至上限（规则文档要求，之前遗漏）
  cards.energy = cards.maxEnergy ?? 3;
  refillHand();
  // 不再等玩家点按钮，进入倒计时自动开下一波。
  intermission = INTERMISSION_SECONDS;
}

function loop(timestamp) {
  const realDt = Math.min((timestamp - lastTime) / 1000 || 0, 0.05);
  lastTime = timestamp;
  const dt = realDt * SPEED_STEPS[speedIndex];
  clock += dt;
  applyFreeMode();

  if (!paused && game.status !== 'won' && game.status !== 'lost') {
    safe('updateGame', updateGame, game, dt);
    checkWaveComplete();
    // 波间倒计时同样受速度影响：加速时准备时间也更快结束。
    if (game.status === 'ready' && intermission > 0 && !gameOverReported) {
      intermission -= dt;
      if (intermission <= 0) {
        intermission = 0;
        beginWave();
      }
    }
    reportGameOver();
    // 五关系统：通关后自动进入下一关；最后一关通关才真正结束。
    if (game.status === 'won' && (game.levelIndex ?? 0) < LEVELS.length - 1) {
      advanceLevel();
    }
  }

  safe('render', render, renderer, game, cards);
  emitHud();
  frameId = requestAnimationFrame(loop);
}

function beginWave() {
  if (game.status !== 'ready') return;
  intermission = 0;
  safe('startWave', startWave, game);
  game.status = 'running';
  waveStartedAt = clock;
}

// B6：消耗 1 点费用刷新手牌。
function refreshHandNow() {
  if (game.status === 'won' || game.status === 'lost') return false;
  const ok = safe('refreshHand', refreshHand, cards, REFRESH_HAND_COST) === true;
  if (ok) {
    emitHud();
    // 明确反馈：按钮闪一下 + 短暂提示，避免玩家以为"点了没反应"。
    dom.refreshHand.classList.remove('is-flash');
    void dom.refreshHand.offsetWidth;
    dom.refreshHand.classList.add('is-flash');
    showToast('手牌已刷新（-1 费）');
  } else if ((Number(cards.energy) || 0) < REFRESH_HAND_COST) {
    showToast('费用不足，无法刷新');
  }
  return ok;
}

// 轻量提示：HUD 下方短暂显示一行文字，不依赖渲染层。
let toastTimer = 0;
function showToast(text) {
  let el = document.querySelector('#lw-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lw-toast';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 1400);
}

// C7：通关后进入下一关。保留卡牌/费用状态，重置战场与波次，回到未开始状态。
function advanceLevel() {
  const next = (game.levelIndex ?? 0) + 1;
  if (next >= LEVELS.length) return false;
  const ok = safe('setLevel', setLevel, game, next) === true;
  if (!ok) return false;
  gameOverReported = false;
  intermission = INTERMISSION_SECONDS;
  paused = false;
  cards.energy = cards.maxEnergy ?? 4;
  refillHand();
  dom.pause.textContent = '暂停';
  window.dispatchEvent(new CustomEvent('lastwall:reset'));
  emitHud();
  return true;
}

function cycleSpeed(step = null) {
  if (step === null) {
    speedIndex = (speedIndex + 1) % SPEED_STEPS.length;
  } else {
    speedIndex = Math.max(0, Math.min(SPEED_STEPS.length - 1, step));
  }
  window.dispatchEvent(new CustomEvent('lastwall:speedchange', {
    detail: { speed: SPEED_STEPS[speedIndex] }
  }));
}

function togglePause() {
  if (game.status === 'won' || game.status === 'lost') return;
  paused = !paused;
  dom.pause.textContent = paused ? '继续' : '暂停';
}

function reset() {
  cancelAnimationFrame(frameId);
  game = createGame();
  cards = initCardSystem(game);
  renderer = initRenderer(dom.canvas);
  paused = false;
  gameOverReported = false;
  clock = 0;
  waveStartedAt = 0;
  intermission = INTERMISSION_SECONDS;
  speedIndex = 0;
  dom.pause.textContent = '暂停';
  normalize();
  refillHand();
  window.dispatchEvent(new CustomEvent('lastwall:reset'));
  lastTime = performance.now();
  frameId = requestAnimationFrame(loop);
}

dom.refreshHand.addEventListener('click', () => refreshHandNow());
dom.speedToggle.addEventListener('click', () => cycleSpeed());
dom.pause.addEventListener('click', togglePause);
dom.restart.addEventListener('click', reset);

// 手牌拖拽：D 渲染出的 .card 元素带 data-index 即可，事件委托在这里统一处理。
dom.hand.addEventListener('dragstart', (event) => {
  const card = event.target.closest('.card');
  if (!card || card.dataset.index === undefined) return;
  event.dataTransfer.setData('text/plain', card.dataset.index);
  event.dataTransfer.effectAllowed = 'move';
});

dom.canvas.addEventListener('dragover', (event) => event.preventDefault());
dom.canvas.addEventListener('drop', (event) => {
  event.preventDefault();
  const raw = event.dataTransfer.getData('text/plain');
  if (raw === '') return;
  const index = Number(raw);
  if (!Number.isInteger(index)) return;

  const rect = dom.canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (dom.canvas.width / rect.width);
  const y = (event.clientY - rect.top) * (dom.canvas.height / rect.height);
  safe('playCard', playCard, cards, index, game, { x, y });
});

window.addEventListener('lastwall:restart-request', reset);

// 手机端触屏出牌：render.js 把触摸拖拽 / 点选卡牌后的落点换算成画布坐标，
// 通过 lastwall:cardplay 抛过来，这里统一走 C 的 playCard（和桌面端 drop 同一入口）。
window.addEventListener('lastwall:cardplay', (event) => {
  const detail = event && event.detail ? event.detail : {};
  const index = Number(detail.index);
  const x = Number(detail.x);
  const y = Number(detail.y);
  if (!Number.isInteger(index) || !Number.isFinite(x) || !Number.isFinite(y)) return;
  safe('playCard', playCard, cards, index, game, { x, y });
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (event.code === 'Space') {
    event.preventDefault();
    togglePause();
  } else if (key === 'r') {
    reset();
  } else if (key === 'e') {
    refreshHandNow();
  } else if (key === 'f') {
    // F：循环切换 1x → 2x → 3x → 1x
    cycleSpeed();
  } else if (key === '1' || key === '2' || key === '3') {
    // 数字键直接选速度
    cycleSpeed(Number(key) - 1);
  }
});

normalize();
refillHand();
lastTime = performance.now();
frameId = requestAnimationFrame(loop);

// 方便浏览器控制台调试
window.lastWall = {
  get game() { return game; },
  get cards() { return cards; },
  get speed() { return SPEED_STEPS[speedIndex]; },
  get intermission() { return intermission; },
  reset,
  beginWave,
  advanceLevel,
  cycleSpeed,
  get levelIndex() { return game.levelIndex ?? 0; }
};

console.log('[最后一道墙] 集成层已就绪：波次自动开始，E 刷新手牌，F/1/2/3 切换速度。');
