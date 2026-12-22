// C 负责：卡牌系统。数据从 data/cards.json 读取，逻辑写在这里。
//
// 设计来源：ctr2333 在 feature/cards 分支的原设计（10 张卡、11 种塔、dpsBuff）。
// 本文件保留该设计的全部卡牌与效果，只把底层调用对齐到 B 的契约函数，
// 使「出牌 → 建塔 / 加 buff → 战斗 → 胜负」全链路真正生效。
//
// 依赖契约（src/types.js / src/game.js）：
//   placeTower(game, configId, x, y) -> boolean
//   applyEffect(game, effect, value, target) -> number | boolean

import cardsData from '../data/cards.json?v=20261222zc' with { type: 'json' };
import { placeTower, applyEffect } from './game.js';

// 11 张卡牌配置（原 10 张 + 新增「修复塔」），由 C 维护在 data/cards.json，代码不硬编码。
const CARD_DEFS = Array.isArray(cardsData)
  ? cardsData
  : Array.isArray(cardsData?.items) ? cardsData.items : Object.values(cardsData || {});

// 每回合固定手牌数（与 main.js 的 refillHand 目标一致）。
const HAND_SIZE = 4;

// 测试版开关（2.9）：test.html 会设置 window.__LASTWALL_FREE_MODE__ = true，
// 也可以用 ?free=1 打开。开启时所有卡牌直接解锁（不需要金币），供测试全部塔使用；
// 正式入口 index.html 不设置，保持「高级卡需金币解锁」。
const ALL_CARDS_FREE = (() => {
  try {
    if (typeof window === 'undefined') return false;
    if (window.__LASTWALL_FREE_MODE__ === true) return true;
    if (window.location && typeof window.location.search === 'string') {
      return new URLSearchParams(window.location.search).get('free') === '1';
    }
  } catch (err) {
    /* 非浏览器环境按正式版处理 */
  }
  return false;
})();

/** 当前毫秒时间（浏览器与 Node 都可用），用于点击去重。 */
function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

// 任务 4：波数改为 5 波。
// 目前 maxWave 由 B 的 game.js 硬编码为 10（MAX_WAVE），data/waves.json 也写满 10 波。
// C 不越权改 B/A 的文件，所以在 initCardSystem 里做运行时校正（见下方）。
// —— 需要 B/A 正式修改的部分（写在这里便于交接）：——
//   * A / game.js：把 MAX_WAVE = 10 改成 5。
//   * B / data/waves.json：删掉第 6～10 波，只保留前 5 波并重排难度。
const TARGET_MAX_WAVE = 5;

// 高级卡牌需要用金币解锁（ctr2333 设计）。开局直接可用的是基础卡：
// 箭塔(arrow-tower)、炮塔(cannon-tower)、不稳定能量豆(volatile-bean)、修复塔(repair-tower)。
// 下面 7 张默认锁住，在「金币商店」里花 data/cards.json 的 unlockCost 解锁后才进入牌堆。
// 注意：这里只控制「卡牌能不能抽到」，塔的建造位置/数量上限另由 game.js 的每关 maxTowers 控制，
// 解锁卡牌不会放宽塔位上限。
const LOCKED_CARD_IDS = new Set([
  'machinegun',      // 机枪
  'artillery',       // 火炮
  'flamethrower',    // 喷火器
  'ice-laser',       // 冰冻激光塔
  'energy-bean',     // 能量豆
  'doom-laser',      // 毁灭激光
  'heavy-machinegun' // 重机枪
]);

/** 卡牌是否可进入牌堆（基础卡永远可用，高级卡需已解锁）。 */
function isAvailable(card, unlocked) {
  if (!card) return false;
  if (!LOCKED_CARD_IDS.has(card.id)) return true;
  return !!(unlocked && unlocked.has(card.id));
}

/** 「提高费用等级」所需金币：首次 4 金，之后每次 +2（4 / 6 / 8 / …）。 */
function energyUpgradeCost(state) {
  const lv = Number(state && state.energyLevel) || 0;
  return 4 + lv * 2;
}

/** Fisher-Yates 洗牌，返回新数组（不修改原数组）。 */
function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function initCardSystem(game) {
  // 任务 4：波数改为 5 波（运行时校正）。正式做法见文件顶部注释（A/B 改 game.js / waves.json）。
  if (game && typeof game.maxWave === 'number') game.maxWave = TARGET_MAX_WAVE;

  const state = {
    hand: [],
    // 手牌上限：正式版 4 张；测试版直接摊开全部卡牌，方便逐张测试。
    handLimit: ALL_CARDS_FREE ? CARD_DEFS.length : HAND_SIZE,
    // 抽牌堆只放「已解锁」的卡：高级卡未解锁前不会进手牌。
    // 测试版（test.html / ?free=1）例外：全部卡牌直接解锁，方便测试所有塔。
    drawPile: ALL_CARDS_FREE
      ? shuffle(CARD_DEFS.filter((c) => c && c.type !== 'empty'))
      : shuffle(CARD_DEFS.filter((c) => c && c.type !== 'empty' && isAvailable(c, null))),
    discardPile: [],
    // A1：固定费用上限从 3 提到 4。
    energy: 4,
    maxEnergy: 4,
    // 已解锁高级卡的 id 集合（正式版开局为空，需在金币商店解锁；测试版全解锁）。
    unlocked: ALL_CARDS_FREE
      ? new Set(CARD_DEFS.filter((c) => c && c.id).map((c) => c.id))
      : new Set(),
    // 任务 5：「提高等级」＝提高费用上限（maxEnergy），每级消耗递增金币。
    energyLevel: 0
  };
  bindShopState(state, game);
  ensureShop();
  // 背景音乐：浏览器环境里挂载 BGM（五关各一首），Node 测试环境自动跳过。
  ensureBgmUi();
  ensureBgm();
  return state;
}

/**
 * 从抽牌堆取一张牌；堆空时把弃牌堆洗回抽牌堆（洗回后仍为空才返回 null）。
 * @returns {Object|null} 抽到的卡牌配置
 */
export function drawCard(state) {
  if (state.drawPile.length === 0) {
    if (state.discardPile.length === 0) return null;
    state.drawPile = shuffle(state.discardPile);
    state.discardPile = [];
  }
  return state.drawPile.pop() || null;
}

/** 检查费用并扣除，成功返回 true。 */
function spendEnergy(state, cost) {
  const c = Number(cost) || 0;
  if (state.energy < c) return false;
  state.energy -= c;
  return true;
}

/** 建塔牌的塔配置 id：优先 towerId，其次 value，最后按卡牌 id 推断。 */
function towerConfigId(card) {
  const explicit = card.towerId ?? card.value;
  if (explicit !== undefined && explicit !== null && explicit !== '') return String(explicit);
  const id = String(card.id ?? '');
  if (id.includes('cannon') || id.includes('炮')) return '2';
  if (id.includes('ice') || id.includes('冰')) return '3';
  if (id.includes('arrow') || id.includes('箭')) return '1';
  return '1';
}

/**
 * 对一个塔施加火力增益（能量豆 / 不稳定能量豆）。
 * 目标塔优先按 towerId 匹配，否则取落点最近的塔；把 buff 写到塔实例上，
 * 由 B 的 updateGame 负责倍率结算、到期恢复与 destroyAfter 损毁。
 */
function applyDpsBuff(game, card, point) {
  if (!Array.isArray(game?.towers) || game.towers.length === 0) return false;
  const towerId = card.towerId !== undefined ? String(card.towerId) : null;
  let target = towerId ? game.towers.find((t) => String(t.configId ?? t.id) === towerId) : null;
  if (!target && point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
    let best = Infinity;
    for (const t of game.towers) {
      const d = Math.hypot((t.x ?? 0) - point.x, (t.y ?? 0) - point.y);
      if (d < best) { best = d; target = t; }
    }
  }
  if (!target) target = game.towers[0];
  return applyEffect(game, 'dpsBuff', {
    multiplier: Number(card.buffMultiplier) || 2,
    duration: Number(card.duration) || Number(card.buffDuration) || 0,
    destroyAfter: Boolean(card.destroyAfter)
  }, target) === true;
}

/**
 * 打出一张卡牌。
 * @param state 卡牌系统状态
 * @param {number} handIndex 手牌下标
 * @param game B 的 GameState
 * @param {{x:number,y:number}} target 落点（建塔 / buff 用）
 * @returns {boolean} 是否成功打出
 */
export function playCard(state, handIndex, game, target) {
  const card = state.hand[handIndex];
  if (!card) return false;
  const cost = Number(card.cost) || 0;
  if (!spendEnergy(state, cost)) return false;

  const effect = String(card.effect ?? '');
  const point = target && Number.isFinite(target.x) && Number.isFinite(target.y)
    ? target
    : { x: -1, y: -1 };
  let ok = false;

  if (effect === 'placeTower' || card.type === 'tower') {
    // 建塔：调 B 的独立函数 placeTower(game, configId, x, y)。
    // 费用已由卡牌系统扣除，placeTower 本身不扣金币。
    ok = placeTower(game, towerConfigId(card), point.x, point.y) === true;
  } else if (effect === 'dpsBuff') {
    // 能量豆 / 不稳定能量豆：给一座塔加火力增益。
    ok = applyDpsBuff(game, card, point);
  } else if (effect === 'hasteTowers' || effect === 'nukeEnemies' || effect === 'upgradeTower') {
    // 预留：B 引擎已实现的三种战斗效果。
    ok = applyEffect(game, effect, Number(card.value) || 0, point) !== false;
  }

  if (ok) {
    state.hand.splice(handIndex, 1);
    state.discardPile.push(card);
    // 打出后补抽一张，保持手牌饱满。
    const next = drawCard(state);
    if (next) state.hand.push(next);
  } else {
    // 打出失败，退还费用。
    state.energy += cost;
  }
  return ok;
}

/** @param state 卡牌系统状态 */
export function discardCard(state, handIndex) {
  const card = state.hand.splice(handIndex, 1)[0];
  if (card) state.discardPile.push(card);
}

/* ------------------------------ 解锁 / 提高等级（任务 5 + C） ------------------------------ */

/**
 * 花金币解锁一张高级卡。
 * 注意：这只影响「能否抽到这张卡」，不会放宽当前关卡的塔位上限。
 * @param state 卡牌系统状态（含 unlocked 集合）
 * @param game  B 的 GameState（gold 从这里扣）
 * @param {string} cardId 卡牌 id
 * @returns {boolean} 是否解锁成功
 */
export function unlockCard(state, game, cardId) {
  if (!state || !state.unlocked) return false;
  const card = CARD_DEFS.find((c) => c && c.id === cardId);
  if (!card) return false;
  if (!LOCKED_CARD_IDS.has(cardId)) return false; // 只有高级卡需要解锁
  if (state.unlocked.has(cardId)) return false;   // 已解锁
  const cost = Number(card.unlockCost) || 0;
  if ((Number(game && game.gold) || 0) < cost) return false;
  game.gold -= cost;
  state.unlocked.add(cardId);
  // 解锁后要能马上用：手牌有空位就直接进手牌；手牌已满则替换掉最后一张，
  // 被替换的卡放回抽牌堆（不丢失），这样玩家解锁后立刻能看到并打出新卡。
  state.hand = Array.isArray(state.hand) ? state.hand : [];
  state.drawPile = Array.isArray(state.drawPile) ? state.drawPile : [];
  const limit = Number(state.handLimit) > 0 ? Number(state.handLimit) : HAND_SIZE;
  if (state.hand.length < limit) {
    state.hand.push(card);
  } else {
    // 手牌已满：用新卡替换最后一张，被换下的卡放回抽牌堆，不丢失。
    const displaced = state.hand.pop();
    state.hand.push(card);
    if (displaced) state.drawPile.push(displaced);
    state.drawPile = shuffle(state.drawPile);
  }
  return true;
}

/**
 * 花金币「提高等级」：把费用上限 maxEnergy +1，并立即补满费用（任务 5）。
 * 价格随 energyLevel 递增（见 energyUpgradeCost）。
 * @returns {boolean} 是否升级成功
 */
export function upgradeEnergy(state, game) {
  if (!state) return false;
  const cost = energyUpgradeCost(state);
  if ((Number(game && game.gold) || 0) < cost) return false;
  game.gold -= cost;
  state.energyLevel = (Number(state.energyLevel) || 0) + 1;
  state.maxEnergy = (Number(state.maxEnergy) || 3) + 1;
  state.energy = state.maxEnergy; // 立即补满到新上限，让玩家马上受益
  return true;
}

/* ------------------------------ 金币商店（运行时 DOM，浏览器专用） ------------------------------ */

// 说明：任务 5 里「左上角分数＝金币」画在 Canvas 上（render.js 画的），无法直接绑定点击。
// C 不改 render.js / index.html / style.css，故这里用运行时 DOM（lw- 前缀）在 HUD 里
// 动态挂一个「金币商店」按钮 + 面板；金币数字通过 main.js 每帧派发的
// lastwall:hudchange 事件（detail.gold）实时同步，不碰其它文件。
let boundCards = null; // 当前这局的 cards 状态（reset 时由 initCardSystem 重绑）
let boundGame = null;  // 当前这局的 game 状态
let shop = null;       // { btn, panel }
let shopOpen = false;
let shopToastTimer = 0;

function flashShopToast(message) {
  if (shop && shop.panel) shop.panel.dataset.toast = message;
  clearTimeout(shopToastTimer);
  shopToastTimer = setTimeout(() => {
    if (shop && shop.panel && shop.panel.dataset.toast === message) {
      shop.panel.dataset.toast = '';
      refreshShop();
    }
  }, 2200);
}

function bindShopState(cards, game) {
  boundCards = cards;
  boundGame = game;
}

function ensureShop() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null; // Node 测试环境
  if (shop && shop.panel && shop.panel.isConnected) return shop;
  const app = document.querySelector('#app');
  if (!app) return null;

  // 一次性注入样式（不改 style.css）
  if (!document.querySelector('style[data-lw-shop]')) {
    const style = document.createElement('style');
    style.setAttribute('data-lw-shop', '1');
    style.textContent = [
      '.lw-shop-toggle{margin-left:4px;padding:4px 10px;border:1px solid rgba(214,178,106,.5);',
      'border-radius:6px;background:rgba(214,178,106,.12);color:#eed294;font:600 13px "Microsoft YaHei",system-ui,sans-serif;cursor:pointer;}',
      '.lw-shop-toggle:hover{background:rgba(214,178,106,.24);}',
      '.lw-shop-toggle.is-afford{border-color:rgba(238,210,148,.95);',
      'box-shadow:0 0 10px rgba(214,178,106,.45);}',
      // 电脑端：面板放在 #app（max-width:940px）右侧的留白里，不再盖住战场和手牌。
      // 宽屏时 right 会自动把面板推到主内容区之外；窄屏时贴右边缘；手机端见下方媒体查询，仍居中。
      '.lw-shop-panel{position:fixed;top:76px;left:auto;right:max(16px,calc((100vw - 1572px)/2));',
      'transform:none;width:min(300px,calc(100vw - 32px));max-height:calc(100vh - 96px);overflow:auto;',
      'background:rgba(15,13,24,.98);border:1px solid rgba(214,178,106,.4);border-radius:10px;',
      'padding:12px;display:none;z-index:120;color:#e8e6f0;font:13px "Microsoft YaHei",system-ui,sans-serif;',
      'box-shadow:0 10px 34px rgba(0,0,0,.65);}',
      '.lw-shop-panel.is-open{display:block;}',
      '.lw-shop-close{position:absolute;top:8px;right:8px;width:26px;height:26px;border:1px solid rgba(214,178,106,.4);',
      'border-radius:6px;background:rgba(214,178,106,.12);color:#eed294;font-size:16px;line-height:1;cursor:pointer;}',
      '.lw-shop-toast{margin-top:8px;min-height:16px;color:#8ee6a0;font-size:12px;text-align:center;}',
      '.lw-shop-tip{margin:2px 0 6px;color:#8f8aa8;font-size:11px;line-height:1.5;}',
      '.lw-shop-buy:not(:disabled):hover{background:rgba(214,178,106,.35);}',
      '.lw-shop-head{font-weight:700;color:#eed294;margin-bottom:8px;}',
      '.lw-shop-section{margin:8px 0 4px;color:#9a97ad;font-size:12px;}',
      '.lw-shop-item{display:flex;align-items:center;justify-content:space-between;width:100%;',
      'text-align:left;background:rgba(214,178,106,.08);border:1px solid rgba(214,178,106,.25);',
      'color:#e8e6f0;border-radius:6px;padding:6px 8px;margin:4px 0;cursor:pointer;font:inherit;}',
      '.lw-shop-item.is-locked{opacity:.5;cursor:not-allowed;}',
      '.lw-shop-item.is-unlocked{opacity:.4;cursor:default;pointer-events:none;}',
      '.lw-shop-item .lw-shop-buy{flex:0 0 auto;margin-left:8px;padding:2px 8px;border-radius:5px;',
      'background:rgba(214,178,106,.2);color:#eed294;border:1px solid rgba(214,178,106,.5);cursor:pointer;}',
      '.lw-shop-item .lw-shop-buy:disabled{opacity:.5;cursor:not-allowed;}',
      // 手机 / 窄屏没有右侧留白，恢复居中浮层（保留原来的 76vh 限制）。
      '@media(max-width:880px){.lw-shop-panel{top:50%;left:50%;right:auto;',
      'transform:translate(-50%,-50%);max-height:76vh;}}'
    ].join('');
    document.head.appendChild(style);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'lw-shop-toggle';
  btn.textContent = '金币商店';
  btn.title = '花费金币解锁高阶卡牌 / 提高费用等级';

  const panel = document.createElement('div');
  panel.className = 'lw-shop-panel';
  panel.setAttribute('aria-hidden', 'true');

  const hud = document.querySelector('#hud');
  const pauseBtn = document.querySelector('#toggle-pause');
  if (hud && pauseBtn) pauseBtn.insertAdjacentElement('afterend', btn);
  else if (hud) hud.appendChild(btn);
  else app.appendChild(btn);
  app.appendChild(panel);

  btn.addEventListener('click', () => {
    shopOpen = !shopOpen;
    refreshShop();
  });

  // 执行一次购买动作；返回是否命中按钮。
  const runShopAction = (targetEl) => {
    if (!targetEl || !targetEl.closest) return false;
    // 关闭按钮：点了就收起面板，不触发购买。
    if (targetEl.closest('[data-shop-close]')) {
      shopOpen = false;
      refreshShop();
      return true;
    }
    const unlock = targetEl.closest('[data-unlock]');
    const energy = targetEl.closest('[data-energy]');
    if (unlock) {
      const id = unlock.getAttribute('data-unlock');
      const card = CARD_DEFS.find((c) => c && c.id === id);
      const ok = unlockCard(boundCards, boundGame, id);
      flashShopToast(ok ? `已解锁「${card ? card.name : id}」` : '金币不足');
      refreshShop();
      return true;
    }
    if (energy) {
      const ok = upgradeEnergy(boundCards, boundGame);
      flashShopToast(ok ? '费用上限 +1' : '金币不足');
      refreshShop();
      return true;
    }
    return false;
  };

  // 关键修复：真实浏览器里 click 是在 pointerup 之后派发的。
  // 如果 pointerup 时就重建了 innerHTML，被按下的按钮已被移除，click 的 target
  // 会变成面板本身，导致「点了没反应」。所以购买动作在 pointerdown 里就直接执行。
  let lastPointerActionAt = 0;
  panel.addEventListener(
    'pointerdown',
    (event) => {
      if (runShopAction(event.target)) {
        lastPointerActionAt = nowMs();
        event.preventDefault();
      }
    },
    { passive: false }
  );

  // 键盘 / 旧浏览器（没有 pointerdown）走 click 兜底；刚由 pointerdown 处理过就跳过。
  panel.addEventListener('click', (event) => {
    if (nowMs() - lastPointerActionAt < 600) return;
    runShopAction(event.target);
  });

  window.addEventListener('lastwall:hudchange', refreshShop);
  window.addEventListener('lastwall:reset', () => {
    shopOpen = false;
    refreshShop();
  });

  shop = { btn, panel };
  return shop;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function refreshShop() {
  const s = ensureShop();
  if (!s) return;
  const cards = boundCards;
  const gold = Number(boundGame && boundGame.gold) || 0;
  s.btn.classList.toggle('is-afford', gold > 0);
  s.panel.classList.toggle('is-open', shopOpen);
  s.panel.setAttribute('aria-hidden', shopOpen ? 'false' : 'true');
  if (!shopOpen) return;

  let html = '<button type="button" class="lw-shop-close" data-shop-close="1" aria-label="关闭">×</button>';
  html += `<div class="lw-shop-head">金币 ${gold}</div>`;
  html += '<div class="lw-shop-tip">解锁后卡牌会直接进入手牌（手牌满时进入抽牌堆）。金币靠击杀敌人获得。</div>';

  // 高级卡牌仍需要用金币解锁；塔位上限（按关卡配置）与解锁无关，这里只做提示。
  html += '<div class="lw-shop-section">解锁高级卡牌</div>';
  for (const c of CARD_DEFS) {
    if (!c || !LOCKED_CARD_IDS.has(c.id)) continue;
    const unlocked = cards && cards.unlocked && cards.unlocked.has(c.id);
    const unlockCost = Number(c.unlockCost) || 0;
    if (unlocked) {
      html += `<div class="lw-shop-item is-unlocked"><span>${esc(c.name)}</span><span>已解锁</span></div>`;
    } else {
      const canBuy = gold >= unlockCost;
      html += `<div class="lw-shop-item${canBuy ? '' : ' is-locked'}"><span>${esc(c.name)}</span>` +
        `<button type="button" class="lw-shop-buy" data-unlock="${esc(c.id)}"${canBuy ? '' : ' disabled'}>` +
        `${canBuy ? `${unlockCost} 金` : `需 ${unlockCost} 金`}</button></div>`;
    }
  }

  const towerCount = Array.isArray(boundGame?.towers) ? boundGame.towers.length : 0;
  html += `<div class="lw-shop-item is-unlocked"><span>场上塔数量</span><span>${towerCount} / 6</span></div>`;

  html += '<div class="lw-shop-section">提高费用等级</div>';
  const lv = Number(cards && cards.energyLevel) || 0;
  const cost = energyUpgradeCost(cards);
  const afford = gold >= cost;
  html += `<div class="lw-shop-item"><span>费用上限 Lv.${lv} → ${lv + 1}</span>` +
    `<button type="button" class="lw-shop-buy" data-energy="1"${afford ? '' : ' disabled'}>${cost} 金</button></div>`;

  const toast = s.panel.dataset.toast || '';
  html += `<div class="lw-shop-toast">${esc(toast)}</div>`;

  // 关键修复：main.js 每帧都会派发 lastwall:hudchange（≈60 次/秒）。
  // 以前这里无条件重建 innerHTML，导致真实鼠标点击在 mousedown 与 click 之间
  // 元素被替换，点击被吞掉——表现就是「商店点了没反应」。
  // 现在只在内容真的变化时才重建，并且在面板上按住鼠标期间完全不重建。
  const sig = html;
  if (s.panel.dataset.busy === '1') return;
  if (s.panel.dataset.sig === sig && s.panel.childElementCount > 0) return;
  s.panel.innerHTML = html;
  s.panel.dataset.sig = sig;
}

/**
 * 刷新手牌：消耗 1 点费用（默认），从「当前拥有的卡池」里随机抽 4 张作为新手牌。
 *
 * 卡池 = 开局就有的基础卡（箭塔/炮塔/修复塔/不稳定能量豆）
 *      + 已经用金币解锁的高级卡；
 * 不会抽到还没解锁的卡。测试版里全部卡都已解锁，所以卡池就是全部 11 张。
 *
 * @param {object} state 卡牌系统状态
 * @param {number} [cost=1] 刷新消耗的费用
 * @returns {boolean} 是否刷新成功（费用不足 / 没有手牌 / 卡池为空时返回 false 且不扣费）
 */
export function refreshHand(state, cost = 1) {
  if (!state) return false;
  const price = Math.max(0, Number(cost) || 0);
  if ((Number(state.energy) || 0) < price) return false;
  if (!Array.isArray(state.hand) || state.hand.length === 0) return false;

  // 当前拥有的卡池：基础卡 + 已解锁高级卡。
  const pool = CARD_DEFS.filter((c) => c && c.type !== 'empty' && isAvailable(c, state.unlocked));
  if (pool.length === 0) return false;

  // 正式版一次抽 4 张（HAND_SIZE）；测试版卡池就是全部卡，直接全摊开。
  const limit = Number(state.handLimit) > 0 ? Number(state.handLimit) : HAND_SIZE;
  const take = Math.min(limit, pool.length);
  const fresh = shuffle(pool).slice(0, take);

  const oldHand = state.hand.splice(0);
  state.hand = fresh;
  state.discardPile = Array.isArray(state.discardPile) ? state.discardPile : [];
  state.discardPile.push(...oldHand);
  state.energy -= price;
  return true;
}

/* ------------------------------ 每关背景音乐 BGM（五首现成 MP3 + 交叉淡入淡出） ------------------------------
 *
 * 每关一首现成的电影级管弦乐（assets/bgm-1.mp3 ... bgm-5.mp3），整关 5 波内循环播放，
 * 通关后与下一关曲目做交叉淡入淡出（crossfade），避免硬切的突兀感。
 *
 * 曲目来源（免费授权；作业视频若使用请署名）：
 *   第1关 Born Of The Sky / 第2关 Starfire / 第3关 Stratosphere / 第4关 Song Of The Forge / 第5关 Crusade
 *   - Kevin MacLeod (incompetech.com)：Stratosphere、Crusade，CC BY 3.0
 *   - Scott Buckley (scottbuckley.com.au)：Born Of The Sky、Starfire、Song Of The Forge，CC BY 4.0
 *
 * 为什么写在这里（cards.js / C 的文件）：与金币商店一样，音乐模块挂在 C 的文件里（lw- 前缀），
 * 不碰 index.html / style.css；关卡号由 main.js 通过 lastwall:hudchange 的 levelIndex 传入。
 */

/** 曲目元数据，按关卡索引（0-based）取。 */
const BGM_TRACKS = [
  { name: '平静序章', mood: '空灵舒缓', file: 'bgm-1.mp3' },
  { name: '疾风追逐', mood: '炽热行进', file: 'bgm-2.mp3' },
  { name: '钢铁逼近', mood: '冷冽压迫', file: 'bgm-3.mp3' },
  { name: '风暴将至', mood: '幽暗潜行', file: 'bgm-4.mp3' },
  { name: '终焉之墙', mood: '史诗决战', file: 'bgm-5.mp3' }
];

const BGM_URL_VERSION = '?v=20261221zg'; // 破缓存；改曲目或逻辑时递增
const BGM_VOLUME = 0.5;                  // 目标音量
const BGM_FADE_MS = 1500;                // 交叉淡入淡出时长（毫秒）

/** 曲目 URL：相对路径解析，兼容 Vite 本地开发与 GitHub Pages 源码托管。 */
function bgmTrackUrl(levelIndex) {
  const idx = Math.max(0, Math.min(BGM_TRACKS.length - 1, Math.floor(Number(levelIndex) || 0)));
  const name = BGM_TRACKS[idx].file;
  try {
    return new URL(`../assets/${name}`, import.meta.url).href + BGM_URL_VERSION;
  } catch (err) {
    return `./assets/${name}${BGM_URL_VERSION}`;
  }
}

/* 模块级状态（浏览器专用，Node 测试环境不创建） */
let bgmAudioA = null;       // 两个 audio 交替使用，实现交叉淡入淡出
let bgmAudioB = null;
let bgmActive = null;       // 当前正在播放的 audio
let bgmCurrentLevel = -1;   // 当前正在播放的关卡（-1 未启动）
let bgmUnlocked = false;    // 是否已获得用户手势授权
let bgmFadeTimer = null;    // 渐变计时器
let bgmBtnEl = null;
let bgmLabelEl = null;

/** 读取 D 组 render.js 共用的静音开关（localStorage lastwall:muted）。 */
function bgmIsMuted() {
  try {
    return window.localStorage.getItem('lastwall:muted') === '1';
  } catch (err) {
    return false;
  }
}

/** 单独管理 BGM 自己的静音，存 lastwall:bgm-muted。 */
function bgmIsSelfMuted() {
  try {
    return window.localStorage.getItem('lastwall:bgm-muted') === '1';
  } catch (err) {
    return false;
  }
}

function bgmSetSelfMuted(muted) {
  try {
    window.localStorage.setItem('lastwall:bgm-muted', muted ? '1' : '0');
  } catch (err) {
    /* 隐私模式忽略 */
  }
}

function bgmTargetVolume() {
  return (bgmIsMuted() || bgmIsSelfMuted()) ? 0 : BGM_VOLUME;
}

/** 懒创建两个 audio 元素，交替用于交叉淡入淡出。 */
function bgmEnsureAudios() {
  if (typeof window === 'undefined') return null;
  if (bgmAudioA) return bgmAudioA;
  const A = new Audio();
  const B = new Audio();
  A.loop = true;
  B.loop = true;
  A.preload = 'auto';
  B.preload = 'auto';
  A.volume = 0;
  B.volume = 0;
  bgmAudioA = A;
  bgmAudioB = B;
  return A;
}

/** 停止渐变计时器。 */
function bgmStopFade() {
  if (bgmFadeTimer) {
    clearInterval(bgmFadeTimer);
    bgmFadeTimer = null;
  }
}

/**
 * 切到新曲目：新 audio 从 0 淡入、旧 audio 淡出到 0 后暂停。
 * 两次音量在 BGM_FADE_MS 内同步反向变化，实现平滑交叉过渡。
 */
function bgmCrossfade(url, level) {
  if (!bgmAudioA) return;
  bgmStopFade();
  const incoming = bgmActive === bgmAudioA ? bgmAudioB : bgmAudioA;
  const outgoing = bgmActive;

  // 快速连续切关时，incoming 可能还在淡出中——先彻底停掉它。
  incoming.pause();
  incoming.volume = 0;
  incoming.src = url;
  incoming.currentTime = 0;
  incoming.volume = 0;
  const played = incoming.play();
  if (played && typeof played.catch === 'function') played.catch(() => {});
  bgmActive = incoming;
  bgmCurrentLevel = level;

  const target = bgmTargetVolume();
  const steps = Math.max(1, Math.round(BGM_FADE_MS / 50));
  let i = 0;
  bgmFadeTimer = setInterval(() => {
    i += 1;
    const p = Math.min(1, i / steps);
    if (outgoing) outgoing.volume = BGM_VOLUME * (1 - p);
    incoming.volume = target * p;
    if (p >= 1) {
      clearInterval(bgmFadeTimer);
      bgmFadeTimer = null;
      if (outgoing) {
        outgoing.pause();
        outgoing.volume = 0;
      }
    }
  }, 50);
}

/** 停止播放（胜负 / 重置）：淡出计时器清掉，两个 audio 都静默。 */
function bgmStop() {
  bgmStopFade();
  for (const a of [bgmAudioA, bgmAudioB]) {
    if (a) {
      a.pause();
      a.volume = 0;
    }
  }
  bgmActive = null;
  bgmCurrentLevel = -1;
}

/** 在用户手势里调用：创建 audio 并按当前关卡起播（浏览器 autoplay 策略要求）。 */
function bgmUnlock() {
  if (typeof window === 'undefined') return;
  bgmEnsureAudios();
  bgmUnlocked = true;
  bgmSync(Number(boundGame && boundGame.levelIndex) || 0, boundGame ? boundGame.status : 'ready');
}

/**
 * 根据当前 game 状态同步 BGM：关卡变化就交叉淡入淡出切歌；胜负就停；静音就静音。
 * 由 lastwall:hudchange（每帧）调进来，但内部按 level/status 去重，只在真正变化时动作。
 */
function bgmSync(levelIndex, status) {
  if (typeof window === 'undefined') return;
  if (status === 'won' || status === 'lost') {
    bgmStop();
    return;
  }
  if (!bgmUnlocked) return;
  const level = Math.max(0, Math.floor(Number(levelIndex) || 0));
  if (!bgmActive) {
    bgmCrossfade(bgmTrackUrl(level), level);
  } else if (level !== bgmCurrentLevel) {
    bgmCrossfade(bgmTrackUrl(level), level);
  } else if (bgmActive) {
    // 同一关内只同步音量（静音开关变化时立即生效）。
    bgmActive.volume = bgmTargetVolume();
  }
}

/** 当前曲目名标签刷新。 */
function bgmRefreshLabel() {
  const level = Math.max(0, Math.min(BGM_TRACKS.length - 1,
    Math.floor(Number(boundGame && boundGame.levelIndex) || 0)));
  const track = BGM_TRACKS[level];
  if (bgmLabelEl) bgmLabelEl.textContent = `♪ ${track.name}（第 ${level + 1} 关 · ${track.mood}）`;
}

/* 浏览器里挂一个「音乐」开关按钮 + 当前曲目标签（lw- 前缀，不改 index.html / style.css）。 */
function ensureBgmUi() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (bgmBtnEl && bgmBtnEl.isConnected) return;

  if (!document.querySelector('style[data-lw-bgm]')) {
    const style = document.createElement('style');
    style.setAttribute('data-lw-bgm', '1');
    style.textContent = [
      '.lw-bgm{position:fixed;left:20px;bottom:16px;display:flex;flex-direction:column;gap:4px;z-index:110;}',
      '.lw-bgm-btn{padding:5px 12px;border:1px solid rgba(147,197,253,.5);border-radius:6px;',
      'background:rgba(147,197,253,.12);color:#bfdbfe;font:600 13px "Microsoft YaHei",system-ui,sans-serif;cursor:pointer;}',
      '.lw-bgm-btn:hover{background:rgba(147,197,253,.24);}',
      '.lw-bgm-btn.is-off{opacity:.55;border-color:rgba(160,156,180,.4);color:#9a97ad;}',
      '.lw-bgm-label{font:600 11px "Microsoft YaHei",system-ui,sans-serif;color:#9a97ad;',
      'text-shadow:0 1px 2px rgba(0,0,0,.6);}'
    ].join('');
    document.head.appendChild(style);
  }

  const wrap = document.createElement('div');
  wrap.className = 'lw-bgm';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'lw-bgm-btn';
  btn.textContent = bgmIsSelfMuted() ? '音乐：关' : '音乐：开';
  btn.classList.toggle('is-off', bgmIsSelfMuted());
  btn.title = '开关背景音乐（与 D 组音效静音独立）';
  const label = document.createElement('span');
  label.className = 'lw-bgm-label';
  wrap.append(btn, label);

  const app = document.querySelector('#app');
  if (app) app.appendChild(wrap);

  btn.addEventListener('click', () => {
    bgmUnlock();
    const next = !bgmIsSelfMuted();
    bgmSetSelfMuted(next);
    btn.textContent = next ? '音乐：关' : '音乐：开';
    btn.classList.toggle('is-off', next);
    bgmSync(Number(boundGame && boundGame.levelIndex) || 0, boundGame ? boundGame.status : 'ready');
  });

  bgmBtnEl = btn;
  bgmLabelEl = label;
  bgmRefreshLabel();
}

/* 统一事件接线：懒加载、手势解锁、关卡切歌、胜负停、静音跟随。 */
let bgmWired = false;
function ensureBgm() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (bgmWired) return;
  bgmWired = true;

  const unlock = () => bgmUnlock();
  document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  document.addEventListener('touchstart', unlock, { capture: true, passive: true });
  document.addEventListener('click', unlock, { capture: true, passive: true });
  document.addEventListener('keydown', unlock, { capture: true, passive: true });

  // 主驱动：main.js 每帧派发 lastwall:hudchange（detail 含 levelIndex/status）。
  window.addEventListener('lastwall:hudchange', (event) => {
    const d = event && event.detail ? event.detail : {};
    bgmSync(Number(d.levelIndex) || 0, typeof d.status === 'string' ? d.status : '');
    bgmRefreshLabel();
  });

  // 重置：停掉当前 BGM，等下一关再起。
  window.addEventListener('lastwall:reset', () => {
    bgmStop();
    bgmRefreshLabel();
  });
}

export { CARD_DEFS, HAND_SIZE };
