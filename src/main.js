import { createGame, updateGame, startWave, setLevel, LEVELS } from './game.js?v=20261222zd';
import { initCardSystem, drawCard, playCard, refreshHand } from './cards.js?v=20261222zd';
import { initRenderer, render } from './render.js?v=20261222zd';
import {
  loadCleared, saveCleared, addCleared, firstUncleared, loadIntroSeen, saveIntroSeen
} from './progress.js?v=20261222zd';
import cardsData from '../data/cards.json?v=20261222zd' with { type: 'json' };
import enemiesData from '../data/enemies.json?v=20261222zd' with { type: 'json' };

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
  homeButton: $('#home-button'),
  restart: $('#restart'),
  hand: $('#hand'),
  startScreen: $('#start-screen'),
  startPlay: $('#lw-start-play'),
  startHelp: $('#lw-start-help'),
  startHint: $('#lw-start-hint'),
  startProgress: $('#lw-start-progress'),
  levelGrid: $('#lw-level-grid'),
  help: $('#lw-help'),
  helpIntro: $('#lw-help-intro'),
  helpCards: $('#lw-help-cards'),
  helpCount: $('#lw-help-card-count'),
  helpAction: $('#lw-help-action')
};

let game = createGame();
let cards = initCardSystem(game);
let renderer = initRenderer(dom.canvas);

// 页面/流程状态：home 为开始界面，game 为战斗界面。
let screen = 'home';
let activeRun = false; // 是否有正在进行（可继续）的战斗；通关/失败后置 false，返回主页时保留当前战局
let clearedLevels = loadCleared(LEVELS.length);
let introSeen = loadIntroSeen();
let pendingStartLevel = null; // 首次说明弹层确认后要进入的关卡
let helpOpen = false;
let helpReturnFocus = null;
let helpBuilt = false;

let paused = false;
let clock = 0;
let lastTime = 0;
let frameId = 0;
let waveStartedAt = 0;
let gameOverReported = false;
const loggedErrors = new Set();

// 自动下一波：波次清空后进入 intermission 倒计时（游戏内秒），到点自动开下一波。
// 注意：关卡之间不再自动跳转；通关后停在结算面板，由玩家点「下一关」或「返回开始界面」。
const INTERMISSION_SECONDS = 6;
let intermission = INTERMISSION_SECONDS;
// B6：刷新手牌消耗 1 点费用（快捷键 E）。
const REFRESH_HAND_COST = 1;
// 游戏速度：1x / 2x / 3x，只放大游戏时间流速，不改真实帧率。
const SPEED_STEPS = [1, 2, 3];
let speedIndex = 0;

const BOSS_ART_FILES = {
  'boss-ironhorn': 'boss-1-ironhorn.png',
  'boss-magma': 'boss-2-magma.png',
  'boss-frost': 'boss-3-frost.png',
  'boss-thornroot': 'boss-4-thornroot.png',
  'boss-void': 'boss-5-void.png'
};
const CARD_ART_FILES = {
  'arrow-tower': 'card-arrow-tower.png',
  'cannon-tower': 'card-cannon-tower.png',
  'repair-tower': 'card-repair-wall.png',
  machinegun: 'card-machinegun.png',
  artillery: 'card-artillery.png',
  flamethrower: 'card-flamethrower.png',
  'ice-laser': 'card-ice-laser.png',
  'energy-bean': 'card-energy-bean.png',
  'volatile-bean': 'card-volatile-bean.png',
  'doom-laser': 'card-doom-laser.png',
  'heavy-machinegun': 'card-heavy-machinegun.png'
};
const bossById = new Map((Array.isArray(enemiesData) ? enemiesData : [])
  .filter((e) => e && e.boss)
  .map((e) => [e.id, e]));

/* ------------------------------------------------------------------ 小工具 */

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
const ICON_LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>';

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

/* ------------------------------------------------------------------ 开始界面 / 关卡选择 */

function currentLevelIndex() {
  const idx = Number(game && game.levelIndex);
  return Number.isInteger(idx) && idx >= 0 && idx < LEVELS.length ? idx : 0;
}

function refreshHome() {
  if (!dom.startPlay) return;
  const clearedCount = clearedLevels.length;
  const next = firstUncleared(clearedLevels, LEVELS.length);
  const current = currentLevelIndex();

  if (activeRun) {
    dom.startPlay.textContent = `继续游戏 · 第 ${current + 1} 关`;
    dom.startPlay.title = '回到当前战斗';
  } else if (next >= 0) {
    dom.startPlay.textContent = clearedCount === 0 ? '开始游戏 · 第 1 关' : `继续冒险 · 第 ${next + 1} 关`;
    dom.startPlay.title = `从第 ${next + 1} 关开始`;
  } else {
    dom.startPlay.textContent = '再次启程 · 第 1 关';
    dom.startPlay.title = '从第 1 关重新开始';
  }

  let hint;
  if (activeRun) {
    hint = `当前战斗已暂停；点「继续游戏」回到第 ${current + 1} 关，或点选已通关关卡重新开始。`;
  } else if (next < 0) {
    hint = '五关已全部通关，可任选已通关关卡重玩，或从第 1 关重新启程。';
  } else if (!introSeen) {
    hint = '首次出战会先打开作战手册，了解出牌与升级后再开始。';
  } else {
    hint = `下一关：第 ${next + 1} 关 ${LEVELS[next].name}；通关进度会自动保存在本机。`;
  }
  if (FREE_MODE && screen === 'home') hint = `本地测试版：无限费用 + 充足金币。${hint}`;
  dom.startHint.textContent = hint;
  dom.startProgress.textContent = `已通关 ${clearedCount} / ${LEVELS.length} · 仅可选择已通关的关卡重玩`;

  if (dom.levelGrid) {
    const clearedSet = new Set(clearedLevels);
    dom.levelGrid.innerHTML = LEVELS.map((level, i) => {
      const cleared = clearedSet.has(i);
      const isNext = !cleared && i === next;
      const cls = ['lw-level-card', cleared ? 'is-cleared' : '', isNext ? 'is-next' : '', !cleared && !isNext ? 'is-locked' : '']
        .filter(Boolean).join(' ');
      const boss = bossById.get(level.boss);
      const bossName = boss ? boss.name : '关底首领';
      const art = BOSS_ART_FILES[level.boss] || 'cover.png';
      let stateIcon = ICON_LOCK;
      let badge = '未解锁';
      let aria = `第 ${i + 1} 关 ${level.name}，未解锁，先通关上一关`;
      if (cleared) {
        stateIcon = ICON_CHECK;
        badge = '已通关 · 可重玩';
        aria = `第 ${i + 1} 关 ${level.name}，已通关，点击重玩`;
      } else if (isNext) {
        stateIcon = ICON_PLAY;
        badge = '当前进度';
        aria = `第 ${i + 1} 关 ${level.name}，当前进度，请点击上方开始按钮出战`;
      }
      const accent = level.theme && level.theme.accent ? level.theme.accent : '#d6b26a';
      const disabled = cleared ? '' : ' disabled';
      return `<button type="button" class="${cls}" data-level="${i}"${disabled} style="--accent:${esc(accent)}" aria-label="${esc(aria)}">
        <span class="lw-level-card__num">${String(i + 1).padStart(2, '0')}</span>
        <img class="lw-level-card__art" src="./assets/${esc(art)}" alt="" draggable="false" loading="lazy" />
        <span class="lw-level-card__name">${esc(level.name || '')}</span>
        <span class="lw-level-card__sub">${esc(level.subtitle || '')}</span>
        <span class="lw-level-card__boss">首领 · ${esc(bossName)}</span>
        <span class="lw-level-card__state">${stateIcon}<span>${esc(badge)}</span></span>
      </button>`;
    }).join('');
  }
}

function buildHelpContent() {
  if (helpBuilt || !dom.helpCards) return;
  const list = Array.isArray(cardsData) ? cardsData : [];
  helpBuilt = true;
  if (dom.helpCount) dom.helpCount.textContent = String(list.length);
  dom.helpCards.innerHTML = list.map((card) => {
    const id = String(card.id ?? '');
    const art = CARD_ART_FILES[id] || 'cover.png';
    const isTower = card.type === 'tower' || card.effect === 'placeTower';
    const typeLabel = isTower ? '建塔牌' : (card.type === 'effect' ? '效果牌' : '卡牌');
    const tags = [];
    if (isTower) tags.push('<span class="lw-tag lw-tag--gold">可升级</span>');
    if (card.effect === 'upgradeTower') tags.push('<span class="lw-tag lw-tag--gold">升级塔</span>');
    if (card.effect === 'dpsBuff') tags.push('<span class="lw-tag">需选一座塔</span>');
    if (card.costPerShot) tags.push(`<span class="lw-tag">开火消耗 ${esc(card.costPerShot)} 金币</span>`);
    if (card.unlockCost) tags.push(`<span class="lw-tag lw-tag--lock">金币商店解锁 · ${esc(card.unlockCost)} 金币</span>`);
    return `<article class="lw-help-card" data-card-id="${esc(id)}">
      <img class="lw-help-card__art" src="./assets/${esc(art)}" alt="" loading="lazy" draggable="false" />
      <div class="lw-help-card__body">
        <div class="lw-help-card__head">
          <span class="lw-help-card__name">${esc(card.name || id)}</span>
          <span class="lw-help-card__cost">费用 ${esc(card.cost ?? 0)}</span>
        </div>
        <p class="lw-help-card__meta">${esc(typeLabel)}</p>
        <p class="lw-help-card__desc">${esc(card.description || '')}</p>
        <div class="lw-help-card__tags">${tags.join('')}</div>
      </div>
    </article>`;
  }).join('');
}

function openHelp(firstTime) {
  if (!dom.help) return;
  helpReturnFocus = document.activeElement;
  helpOpen = true;
  if (dom.helpIntro) dom.helpIntro.hidden = !firstTime;
  if (dom.helpAction) dom.helpAction.textContent = firstTime ? '明白了，开始战斗' : '关闭';
  dom.help.classList.add('is-open');
  dom.help.setAttribute('aria-hidden', 'false');
  document.body.classList.add('lw-help-open');
  try { dom.helpAction.focus(); } catch (err) { /* ignore */ }
}

function closeHelp(restoreFocus = true) {
  if (!dom.help) return;
  dom.help.classList.remove('is-open');
  dom.help.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('lw-help-open');
  if (helpOpen && restoreFocus && helpReturnFocus && typeof helpReturnFocus.focus === 'function') {
    try { helpReturnFocus.focus(); } catch (err) { /* ignore */ }
  }
  helpOpen = false;
  helpReturnFocus = null;
}

/** 关闭说明弹层，同时取消首次出战的待进入目标。 */
function dismissHelp() {
  pendingStartLevel = null;
  closeHelp(true);
}

function startNewLevel(levelIndex) {
  const idx = Number(levelIndex);
  const target = Number.isInteger(idx) && idx >= 0 && idx < LEVELS.length ? idx : 0;
  pendingStartLevel = null;
  closeHelp(false);
  reset(target);
}

/** 「开始游戏 / 继续游戏 / 继续冒险」主按钮。 */
function onStartPlay() {
  if (screen !== 'home') return;
  if (activeRun) {
    resumeRun();
    return;
  }
  const next = firstUncleared(clearedLevels, LEVELS.length);
  const target = next >= 0 ? next : 0;
  requestStart(target);
}

/** 开始某一关；首次进入时先展示作战手册，确认后再真正进入。 */
function requestStart(levelIndex) {
  if (!introSeen) {
    pendingStartLevel = levelIndex;
    openHelp(true);
    return;
  }
  startNewLevel(levelIndex);
}

function confirmHelpAction() {
  if (pendingStartLevel !== null) {
    const target = pendingStartLevel;
    pendingStartLevel = null;
    saveIntroSeen(true);
    introSeen = true;
    closeHelp(false);
    startNewLevel(target);
    return;
  }
  closeHelp(true);
}

/** 回到开始界面。战斗中途返回时保留战局，可点「继续游戏」；通关/失败后返回则重新开始。 */
function goHome() {
  if (screen === 'home') return;
  closeHelp(false);
  pendingStartLevel = null;
  screen = 'home';
  paused = false;
  dom.pause.textContent = '暂停';
  activeRun = Boolean(game && (game.status === 'ready' || game.status === 'running'));
  document.body.classList.add('lw-home');
  if (dom.startScreen) dom.startScreen.hidden = false;
  // 清理手牌选中、拖拽、结算遮罩等界面状态，但不改游戏数据（中途可继续）。
  window.dispatchEvent(new CustomEvent('lastwall:reset'));
  refreshHome();
  try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
}

/** 从开始界面回到已暂停的战斗（保留当前战局）。 */
function resumeRun() {
  if (!activeRun) return false;
  screen = 'game';
  paused = false;
  dom.pause.textContent = '暂停';
  document.body.classList.remove('lw-home');
  if (dom.startScreen) dom.startScreen.hidden = true;
  refreshHome();
  return true;
}

/* ------------------------------------------------------------------ 进程 / HUD */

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

function markLevelCleared(levelIndex) {
  const next = addCleared(clearedLevels, levelIndex, LEVELS.length);
  if (next.length === clearedLevels.length) return;
  clearedLevels = saveCleared(next, LEVELS.length);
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
    activeRun = false;
    if (game.status === 'won') markLevelCleared(currentLevelIndex());
    window.dispatchEvent(new CustomEvent('lastwall:gameover', {
      detail: {
        status: game.status,
        levelIndex: currentLevelIndex(),
        totalLevels: LEVELS.length
      }
    }));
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
  if (screen === 'game') {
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
      // 关卡之间不再自动跳转：通关后停在结算面板，由玩家选择「下一关」或「返回开始界面」。
    }

    safe('render', render, renderer, game, cards);
    emitHud();
  }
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
  if (screen !== 'game') return false;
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

// 通关后由玩家手动点击「下一关」：保留卡牌/费用状态，重置战场与波次，回到未开始状态。
function advanceLevel() {
  if (screen !== 'game' || game.status !== 'won') return false;
  const next = (game.levelIndex ?? 0) + 1;
  if (next >= LEVELS.length) return false;
  const ok = safe('setLevel', setLevel, game, next) === true;
  if (!ok) return false;
  gameOverReported = false;
  activeRun = true;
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
  if (screen !== 'game' || game.status === 'won' || game.status === 'lost') return;
  paused = !paused;
  dom.pause.textContent = paused ? '继续' : '暂停';
}

/** 重开当前关卡（HUD 按钮 / R 键 / 失败结算 / 开始界面选关）。 */
function reset(levelIndex = null) {
  let target = currentLevelIndex();
  if (levelIndex !== null && levelIndex !== undefined && Number.isInteger(Number(levelIndex))) {
    target = Number(levelIndex);
  }
  if (target < 0 || target >= LEVELS.length) target = 0;
  cancelAnimationFrame(frameId);
  closeHelp(false);
  pendingStartLevel = null;
  game = createGame(target);
  cards = initCardSystem(game);
  renderer = initRenderer(dom.canvas);
  paused = false;
  gameOverReported = false;
  clock = 0;
  waveStartedAt = 0;
  intermission = INTERMISSION_SECONDS;
  speedIndex = 0;
  activeRun = true;
  screen = 'game';
  dom.pause.textContent = '暂停';
  document.body.classList.remove('lw-home');
  if (dom.startScreen) dom.startScreen.hidden = true;
  normalize();
  refillHand();
  window.dispatchEvent(new CustomEvent('lastwall:reset'));
  lastTime = performance.now();
  frameId = requestAnimationFrame(loop);
  refreshHome();
  return true;
}

/* ------------------------------------------------------------------ 事件绑定 */

dom.refreshHand.addEventListener('click', () => refreshHandNow());
dom.speedToggle.addEventListener('click', () => cycleSpeed());
dom.pause.addEventListener('click', togglePause);
dom.restart.addEventListener('click', () => reset());
if (dom.homeButton) dom.homeButton.addEventListener('click', goHome);

if (dom.startPlay) dom.startPlay.addEventListener('click', onStartPlay);
if (dom.startHelp) {
  dom.startHelp.addEventListener('click', () => {
    pendingStartLevel = null;
    openHelp(false);
  });
}
if (dom.levelGrid) {
  dom.levelGrid.addEventListener('click', (event) => {
    const btn = event.target.closest ? event.target.closest('[data-level]') : null;
    if (!btn || btn.disabled) return;
    const idx = Number(btn.dataset.level);
    if (!Number.isInteger(idx) || !clearedLevels.includes(idx)) return;
    requestStart(idx);
  });
}
if (dom.help) {
  dom.help.addEventListener('click', (event) => {
    if (event.target.closest && event.target.closest('[data-help-close]')) dismissHelp();
  });
}
if (dom.helpAction) dom.helpAction.addEventListener('click', confirmHelpAction);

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
  if (screen !== 'game') return;
  const raw = event.dataTransfer.getData('text/plain');
  if (raw === '') return;
  const index = Number(raw);
  if (!Number.isInteger(index)) return;

  const rect = dom.canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (dom.canvas.width / rect.width);
  const y = (event.clientY - rect.top) * (dom.canvas.height / rect.height);
  safe('playCard', playCard, cards, index, game, { x, y });
});

window.addEventListener('lastwall:restart-request', () => reset());
window.addEventListener('lastwall:next-level-request', () => advanceLevel());
window.addEventListener('lastwall:home-request', goHome);

// 手机端触屏出牌：render.js 把触摸拖拽 / 点选卡牌后的落点换算成画布坐标，
// 通过 lastwall:cardplay 抛过来，这里统一走 C 的 playCard（和桌面端 drop 同一入口）。
window.addEventListener('lastwall:cardplay', (event) => {
  if (screen !== 'game') return;
  const detail = event && event.detail ? event.detail : {};
  const index = Number(detail.index);
  const x = Number(detail.x);
  const y = Number(detail.y);
  if (!Number.isInteger(index) || !Number.isFinite(x) || !Number.isFinite(y)) return;
  safe('playCard', playCard, cards, index, game, { x, y });
});

window.addEventListener('keydown', (event) => {
  if (helpOpen) {
    if (event.key === 'Escape') {
      event.preventDefault();
      dismissHelp();
    }
    return;
  }
  if (screen !== 'game') return;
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

/* ------------------------------------------------------------------ 启动 */

normalize();
refillHand();
buildHelpContent();
refreshHome();
lastTime = performance.now();
frameId = requestAnimationFrame(loop);

// 方便浏览器控制台调试
window.lastWall = {
  get game() { return game; },
  get cards() { return cards; },
  get speed() { return SPEED_STEPS[speedIndex]; },
  get intermission() { return intermission; },
  get screen() { return screen; },
  get activeRun() { return activeRun; },
  get clearedLevels() { return clearedLevels.slice(); },
  get introSeen() { return introSeen; },
  reset,
  beginWave,
  advanceLevel,
  cycleSpeed,
  goHome,
  startLevel: startNewLevel,
  openHelp,
  get levelIndex() { return game.levelIndex ?? 0; }
};

console.log('[最后一道墙] 集成层已就绪：开始界面选关 / 手动下一关 / E 刷新手牌，F/1/2/3 切换速度。');
