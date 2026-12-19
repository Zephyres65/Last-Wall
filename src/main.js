import { createGame, updateGame, startWave } from './game.js?v=20261219h';
import { initCardSystem, drawCard, playCard, refreshHand } from './cards.js?v=20261219h';
import { initRenderer, render } from './render.js?v=20261219h';

// A 负责：总集成层。这里只调用 B/C/D 导出的接口，不修改他们文件里的实现。

const $ = (selector) => document.querySelector(selector);
const dom = {
  canvas: $('#battlefield'),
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
// 刷新卡牌按钮消耗的点数（费用）。规则由群内新分工（B #6）确定：刷新手牌消耗 1 点。
const REFRESH_HAND_COST = 1;
// 游戏速度：1x / 2x / 3x，只放大游戏时间流速，不改真实帧率。
const SPEED_STEPS = [1, 2, 3];
let speedIndex = 0;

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
  cards.energy ??= 3;
  cards.maxEnergy ??= 3;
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
    energy: cards.energy,
    gold: game.gold,
    status: game.status
  };
  window.dispatchEvent(new CustomEvent('lastwall:hudchange', { detail }));

  dom.wallHp.textContent = `城墙 ${game.wallHp}/${game.maxWallHp}`;
  // 波间倒计时显示「下一波 N 秒」，战斗中显示常规波次。
  const inCountdown = game.status === 'ready' && intermission > 0 && !gameOverReported;
  dom.waveInfo.textContent = inCountdown
    ? `下一波 ${Math.ceil(intermission)} 秒`
    : `第 ${game.wave} / ${game.maxWave} 波`;
  dom.energyInfo.textContent = `费用 ${cards.energy}`;
  dom.speedToggle.textContent = `速度 ${SPEED_STEPS[speedIndex]}x`;
  dom.speedToggle.classList.toggle('is-fast', SPEED_STEPS[speedIndex] > 1);
  const gameOver = game.status === 'won' || game.status === 'lost';
  dom.speedToggle.disabled = gameOver;
  dom.pause.disabled = gameOver;
  // 刷新手牌按钮：结束后或费用不足 1 点时禁用（费用在波次结算后会补满，自动恢复可点）
  dom.refreshHand.disabled = gameOver || (Number(cards.energy) || 0) < REFRESH_HAND_COST;
  dom.refreshHand.title = `消耗 ${REFRESH_HAND_COST} 点费用，弃掉当前手牌并重新抽 4 张（快捷键 E）`;
}

function refillHand() {
  for (let i = 0; i < 8 && cards.hand.length < 4; i += 1) {
    const card = safe('drawCard', drawCard, cards);
    if (!card) break;
    cards.hand.push(card);
  }
}

function reportGameOver() {
  if (gameOverReported) return;
  if (game.wallHp <= 0) game.status = 'lost';
  else if (game.wave >= game.maxWave && game.enemies.length === 0) game.status = 'won';

  if (game.status === 'won' || game.status === 'lost') {
    gameOverReported = true;
    window.dispatchEvent(new CustomEvent('lastwall:gameover', { detail: { status: game.status } }));
  }
}

function checkWaveComplete() {
  if (game.status !== 'running') return;
  if (clock - waveStartedAt < 0.5) return;
  if (game.enemies.length !== 0) return;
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

function refreshHandNow() {
  if (game.status === 'won' || game.status === 'lost') return false;
  const ok = safe('refreshHand', refreshHand, cards, REFRESH_HAND_COST) === true;
  if (ok) emitHud();
  return ok;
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

dom.speedToggle.addEventListener('click', () => cycleSpeed());
dom.pause.addEventListener('click', togglePause);
dom.restart.addEventListener('click', reset);
dom.refreshHand.addEventListener('click', () => refreshHandNow());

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
  cycleSpeed
};

console.log('[最后一道墙] 集成层已就绪：波次自动开始，F/1/2/3 切换速度。');
