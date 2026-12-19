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

// 10 张卡牌配置，由 C 维护在 data/cards.json，代码不硬编码。
const CARD_DEFS = Array.isArray(cardsData)
  ? cardsData
  : Array.isArray(cardsData?.items) ? cardsData.items : Object.values(cardsData || {});

// 每回合固定手牌数（与 main.js 的 refillHand 目标一致）。
const HAND_SIZE = 4;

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
  void game; // 契约保留 game 参数；费用与牌堆状态放在 cards 上
  return {
    hand: [],
    drawPile: shuffle(CARD_DEFS.filter((c) => c && c.type !== 'empty')),
    discardPile: [],
    energy: 3,
    maxEnergy: 3
  };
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

/**
 * 刷新全部手牌：消耗 cost 点费用（默认 1），弃掉当前手牌并重新抽满 HAND_SIZE 张。
 * 先抽新牌、再把旧手牌放进弃牌堆——避免牌堆较浅时刚刷掉的牌立刻又被抽回手里。
 * @param {object} state 卡牌系统状态
 * @param {number} [cost=1] 刷新消耗的费用
 * @returns {boolean} 是否刷新成功（费用不足 / 没有手牌 / 牌堆异常时返回 false 且不扣费）
 */
export function refreshHand(state, cost = 1) {
  if (!state) return false;
  const price = Math.max(0, Number(cost) || 0);
  if ((Number(state.energy) || 0) < price) return false;
  if (!Array.isArray(state.hand) || state.hand.length === 0) return false;
  state.drawPile ??= [];
  state.discardPile ??= [];

  const oldHand = state.hand.splice(0);
  const fresh = [];
  for (let i = 0; i < HAND_SIZE; i += 1) {
    const card = drawCard(state);
    if (!card) break;
    fresh.push(card);
  }
  if (fresh.length === 0) {
    // 牌堆彻底空了：原样放回手牌，不扣费
    state.hand = oldHand;
    return false;
  }
  state.hand = fresh;
  state.discardPile.push(...oldHand);
  state.energy -= price;
  return true;
}

export { CARD_DEFS, HAND_SIZE };
