import { createGame, updateGame, startWave } from './game.js?v=20261219';
import { initCardSystem, drawCard, playCard } from './cards.js?v=20261219';
import { initRenderer, render } from './render.js?v=20261219';

// A 负责：总集成层。这里只调用 B/C/D 导出的接口，不修改他们文件里的实现。

const $ = (selector) => document.querySelector(selector);
const dom = {
  canvas: $('#battlefield'),
  wallHp: $('#wall-hp'),
  waveInfo: $('#wave-info'),
  energyInfo: $('#energy-info'),
  nextWave: $('#next-wave'),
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
  dom.waveInfo.textContent = `第 ${game.wave} / ${game.maxWave} 波`;
  dom.energyInfo.textContent = `费用 ${cards.energy}`;
  dom.nextWave.disabled = game.status === 'running' || game.status === 'won' || game.status === 'lost';
  dom.pause.disabled = game.status === 'won' || game.status === 'lost';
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
}

function loop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.05);
  lastTime = timestamp;
  clock += dt;

  if (!paused && game.status !== 'won' && game.status !== 'lost') {
    safe('updateGame', updateGame, game, dt);
    checkWaveComplete();
    reportGameOver();
  }

  safe('render', render, renderer, game, cards);
  emitHud();
  frameId = requestAnimationFrame(loop);
}

function beginWave() {
  if (game.status !== 'ready') return;
  safe('startWave', startWave, game);
  game.status = 'running';
  waveStartedAt = clock;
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
  dom.pause.textContent = '暂停';
  normalize();
  refillHand();
  window.dispatchEvent(new CustomEvent('lastwall:reset'));
  lastTime = performance.now();
  frameId = requestAnimationFrame(loop);
}

dom.nextWave.addEventListener('click', beginWave);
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

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space') {
    event.preventDefault();
    togglePause();
  } else if (event.key.toLowerCase() === 'r') {
    reset();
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
  reset,
  beginWave
};

console.log('[最后一道墙] 集成层已就绪，等待 B/C/D 模块实现。');
