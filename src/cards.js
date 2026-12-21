// C 负责：卡牌系统。数据从 data/cards.json 读取，逻辑写在这里。
//
// 设计来源：ctr2333 在 feature/cards 分支的原设计（10 张卡、11 种塔、dpsBuff）。
// 本文件保留该设计的全部卡牌与效果，只把底层调用对齐到 B 的契约函数，
// 使「出牌 → 建塔 / 加 buff → 战斗 → 胜负」全链路真正生效。
//
// 依赖契约（src/types.js / src/game.js）：
//   placeTower(game, configId, x, y) -> boolean
//   applyEffect(game, effect, value, target) -> number | boolean

import cardsData from '../data/cards.json' with { type: 'json' };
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

/* ------------------------------ 每关背景音乐 BGM（任务：README 待办） ------------------------------
 *
 * 目标：每一波（关）播放独立风格的背景音乐。用 Web Audio 就地合成旋律 + 贝斯 + 轻柔铺底，
 *       不依赖任何音频素材文件，与 render.js 里 D 组已有的音效合成方式保持一致。
 *
 * 为什么写在这里（cards.js / C 的文件）而不是 render.js：
 *   C 只被授权改 data/cards.json、data/towers.json、src/cards.js 三个文件，
 *   render.js 归 D 组，不能动。而「每关一首 BGM」本质是按关卡（wave）做数据驱动编排，
 *   所以把 5 首曲目当作一份「卡片外的配置数据」挂在 C 这里，运行时 DOM + Web Audio 全部
 *   就地实现，和上面「金币商店」的做法一致（都用 lw- 前缀，不碰 index.html / style.css）。
 *
 * 局限说明（留给 D 组正式接管时参考）：
 *   这里的 BGM 只能读到 main.js 每帧派发的 lastwall:hudchange（detail.wave / detail.status），
 *   因此按「wave 变化」来切歌；无法感知游戏是否暂停（main.js 暂停时不改 status），
 *   所以暂停时 BGM 仍会继续。若要让 BGM 跟随暂停/继续，需要 D 组在 render.js 或 A 组在
 *   main.js 里额外派发一个「暂停状态」事件，本模块监听后即可暂停/恢复音序器。
 */

/** 五波（五关）曲目定义。每首含：音阶、主旋律音序、贝斯根音、速度 BPM、音色与氛围描述。 */
const BGM_TRACKS = [
  // 第 1 关：平静序章 —— C 大调五声音阶，中速，明亮舒缓，迎接第一波小兵。
  {
    name: '平静序章',
    mood: '明亮、舒缓',
    bpm: 96,
    scale: [261.63, 293.66, 329.63, 392.00, 440.00],                 // C D E G A
    melody: [0, 1, 2, 1, 0, 4, 3, 2, 1, 0, 1, 2, 4, 3, 1, 2],       // 16 拍主旋律
    bass: [0, 0, 3, 3, 2, 2, 1, 1],                                  // 每 2 拍一个根音
    timbre: 'triangle',
    bpm2x: false
  },
  // 第 2 关：疾风追逐 —— 加入小调色彩（b3/A♭），更快，紧张感上浮，对应疾行者加入。
  {
    name: '疾风追逐',
    mood: '轻快、行进',
    bpm: 132,
    scale: [261.63, 277.18, 329.63, 392.00, 415.30],                 // C D♭ E G A♭
    melody: [0, 2, 3, 2, 1, 1, 4, 3, 0, 2, 3, 4, 2, 1, 0, 1],
    bass: [0, 2, 2, 0, 1, 1, 3, 3],
    timbre: 'square',
    bpm2x: false
  },
  // 第 3 关：钢铁逼近 —— 低音区重顿、更强的行进感，预示敌人成群压境。
  {
    name: '钢铁逼近',
    mood: '厚重、压迫',
    bpm: 112,
    scale: [196.00, 220.00, 261.63, 293.66, 311.13],                 // G A C D E♭
    melody: [0, 0, 2, 1, 0, 1, 2, 3, 2, 1, 4, 2, 0, 0, 1, 2],
    bass: [0, 0, 1, 1, 0, 0, 2, 2],
    timbre: 'sawtooth',
    bpm2x: false
  },
  // 第 4 关：风暴将至 —— 小调 + 更密集的旋律进行，速度更快，气氛拉满。
  {
    name: '风暴将至',
    mood: '激烈、紧迫',
    bpm: 150,
    scale: [220.00, 233.08, 261.63, 293.66, 349.23],                 // A B♭ C D F
    melody: [0, 3, 2, 1, 0, 1, 3, 4, 3, 2, 1, 4, 0, 1, 2, 3],
    bass: [0, 1, 0, 1, 2, 2, 3, 3],
    timbre: 'square',
    bpm2x: false
  },
  // 第 5 关：终焉之墙 —— 低沉坚定的主旋律 + 八度贝斯，高潮决战。
  {
    name: '终焉之墙',
    mood: '史诗、决战',
    bpm: 104,
    scale: [261.63, 293.66, 311.13, 392.00, 415.30],                 // C D E♭ G A♭
    melody: [0, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 0, 1, 2, 0],
    bass: [0, 4, 3, 4, 0, 4, 3, 4],
    timbre: 'triangle',
    bpm2x: false
  }
];

/** 曲目按 wave 取（1-based）；越界 / 未知就回落第 1 首。 */
function bgmTrackForWave(wave) {
  const idx = Math.max(0, Math.floor(Number(wave) || 1) - 1);
  return BGM_TRACKS[idx % BGM_TRACKS.length];
}

/* 模块级 BGM 运行状态（浏览器专用，Node 测试环境不创建）。 */
let bgmCtx = null;        // AudioContext
let bgmMaster = null;     // 总音量 GainNode（接 destination）
let bgmRunning = false;   // 音序器是否在循环
let bgmTimer = null;      // setInterval 句柄
let bgmStep = 0;          // 当前步进（一拍）
let bgmCuentWave = 0;     // 当前正在播放的 wave（-1 未启动）
let bgmUnlocked = false;  // 是否已获得用户手势授权
let bgmBtnEl = null;      // 「音乐」开关按钮
let bgmLabelEl = null;    // 当前曲目名标签

/** 读取 D 组 render.js 共用的静音开关（localStorage lastwall:muted），保持静音状态一致。 */
function bgmIsMuted() {
  try {
    return window.localStorage.getItem('lastwall:muted') === '1';
  } catch (err) {
    return false;
  }
}

/** 单独管理 BGM 自己的静音（独立于 D 组音效），存 lastwall:bgm-muted。 */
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

/** 创建一个轻量 AudioContext + master 增益（独立于 render.js 的 shared.audio，互不干扰）。 */
function bgmEnsureCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!bgmCtx) {
    try {
      let ctx;
      try {
        ctx = new Ctx({ latencyHint: 'interactive' });
      } catch (errOpt) {
        ctx = new Ctx();
      }
      const master = ctx.createGain();
      master.gain.value = bgmIsMuted() || bgmIsSelfMuted() ? 0 : 0.5;
      master.connect(ctx.destination);
      bgmCtx = ctx;
      bgmMaster = master;
    } catch (err) {
      return null;
    }
  }
  return bgmCtx;
}

/** 在用户手势里调用：创建 / 恢复 AudioContext（浏览器 autoplay 策略要求）。 */
function bgmUnlock() {
  if (typeof window === 'undefined') return;
  const ctx = bgmEnsureCtx();
  if (!ctx) return;
  if (ctx.state !== 'running') {
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (err) {
      /* ignore */
    }
  }
  bgmUnlocked = true;
  // 授权之后再按当前波次开播（见 bgmTick，它会统一判断）。
  bgmSync(Number(boundGame && boundGame.wave) || 0, 'ready');
}

/** 合成一个音符（音名频率 Hz），带淡入淡出，避免咔哒声。 */
function bgmNote(freq, when, dur, gain, type) {
  if (!bgmCtx || !bgmMaster || bgmCtx.state !== 'running') return;
  const t0 = when;
  const osc = bgmCtx.createOscillator();
  const g = bgmCtx.createGain();
  osc.type = type || 'triangle';
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(bgmMaster);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/**
 * 播放一拍。用 setInterval 步进驱动：主旋律 + 贝斯（低八度）+ 每 4 拍补一个轻柔长音铺底。
 * 全部相对 bgmCtx.currentTime 排期，保证节拍稳定、不受 setInterval 抖动影响。
 */
function bgmPlayStep(track, step) {
  if (!bgmCtx || !bgmMaster || bgmCtx.state !== 'running') return;
  const now = bgmCtx.currentTime + 0.04;
  const beat = 60 / track.bpm;         // 一拍时长（秒）
  const stepDur = beat * 0.9;          // 每个音符实际发声时长（留 10% 空隙，节奏分明）

  const midx = step % track.melody.length;
  const bdx = step % track.bass.length;
  const melodyFreq = track.scale[track.melody[midx] % track.scale.length];
  const bassFreq = track.scale[track.bass[bdx] % track.scale.length] / 2;   // 低八度贝斯

  // 主旋律（中等音量）
  bgmNote(melodyFreq, now, stepDur, 0.16, track.timbre);
  // 贝斯（低八度、更低的音量，用 sine 更沉稳）
  bgmNote(bassFreq, now, stepDur * 1.15, 0.10, 'sine');
  // 每 4 拍铺一个和弦长音（根音 + 三度），营造氛围
  if (step % 4 === 0) {
    const root = track.scale[track.bass[bdx] % track.scale.length];
    bgmNote(root, now, beat * 3.2, 0.05, 'triangle');
    bgmNote(root * 1.5, now, beat * 3.2, 0.04, 'sine');
  }
}

/** 启动音序器（停止旧的，从第 0 拍开始循环）。 */
function bgmStart(track) {
  bgmStop(true);
  bgmRunning = true;
  bgmStep = 0;
  bgmTimer = setInterval(() => {
    if (!bgmRunning) return;
    if (bgmCtx && bgmCtx.state === 'running') {
      bgmPlayStep(track, bgmStep);
      bgmStep += 1;
    }
  }, Math.max(40, (60 / track.bpm) * 1000));
}

/** 停止音序器；reset 内部调用时可避免重复清除计时器。 */
function bgmStop(keepTimerRef) {
  bgmRunning = false;
  if (bgmTimer) {
    clearInterval(bgmTimer);
    bgmTimer = null;
  }
}

/**
 * 根据当前 game 状态同步 BGM：wave 变化就切歌；胜负就停；静音就静音（不停表，回来继续）。
 * 由 lastwall:hudchange（每帧）调进来，但内部按 wave/status 去重，只在真正变化时动作。
 */
function bgmSync(wave, status) {
  if (typeof window === 'undefined') return;
  const muted = bgmIsMuted() || bgmIsSelfMuted();
  if (bgmMaster) bgmMaster.gain.value = muted ? 0 : 0.5;

  // 胜负 / 停止：不再出声（但也别在 user 没授权时乱起）
  if (status === 'won' || status === 'lost') {
    bgmStop();
    bgmCuentWave = -1;
    return;
  }
  if (!bgmUnlocked) return;             // 还没拿到用户手势，先不播
  const w = Math.max(0, Math.floor(Number(wave) || 0));
  if (!muted && w > 0 && w !== bgmCuentWave) {
    bgmCuentWave = w;
    bgmStart(bgmTrackForWave(w));
  } else if (muted && w === 0) {
    bgmStop();
  }
}

/** 当前曲目名标签刷新（进商店面板或 HUD 里显示）。 */
function bgmRefreshLabel() {
  const w = Math.max(1, Math.floor(Number(boundGame && boundGame.wave) || 0));
  const track = bgmTrackForWave(w);
  if (bgmLabelEl) bgmLabelEl.textContent = `♪ ${track.name}（第 ${w} 波 · ${track.mood}）`;
}

/* 浏览器里挂一个「音乐」开关按钮 + 当前曲目标签（lw- 前缀，不改 index.html / style.css）。 */
function ensureBgmUi() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return; // Node 测试环境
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
    // 立即应用静音/恢复
    bgmSync(Number(boundGame && boundGame.wave) || 0, boundGame ? boundGame.status : 'ready');
  });

  bgmBtnEl = btn;
  bgmLabelEl = label;

  // 每帧 hudchange 里刷新标签（在下方统一事件监听里做）
  bgmRefreshLabel();
}

/* 统一事件接线：懒加载、手势解锁、波次切歌、胜负停、静音跟随。 */
let bgmWired = false;
function ensureBgm() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (bgmWired) return;
  bgmWired = true;

  // 用户手势解锁（与 D 组 unlockAudio 策略一致，多种手势都尝试 resume）
  const unlock = () => bgmUnlock();
  document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  document.addEventListener('touchstart', unlock, { capture: true, passive: true });
  document.addEventListener('click', unlock, { capture: true, passive: true });
  document.addEventListener('keydown', unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && bgmCtx && bgmCtx.state !== 'running') {
      bgmCtx.resume().catch(() => {});
    }
  });

  // 主驱动：main.js 每帧派发 lastwall:hudchange（detail 含 wave/status/gold）。
  window.addEventListener('lastwall:hudchange', (event) => {
    const d = event && event.detail ? event.detail : {};
    bgmSync(Number(d.wave) || 0, typeof d.status === 'string' ? d.status : '');
    bgmRefreshLabel();
  });

  // 重置：停掉当前 BGM，等下一波再起（wave 从 0 重新涨）。
  window.addEventListener('lastwall:reset', () => {
    bgmStop();
    bgmCuentWave = 0;
    bgmRefreshLabel();
  });
}

export { CARD_DEFS, HAND_SIZE };
