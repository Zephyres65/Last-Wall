// C 负责：卡牌系统。数据从 data/cards.json 读取，逻辑写在这里。
//
// 本地对接口版本（A 集成，未上传）：
//   保留卡牌系统框架（抽牌 / 出牌 / 费用 / 洗牌 / 弃牌），把「卡牌效果」改为
//   调用 B 的契约函数，使 出牌 → 建塔 → 战斗 → 胜负 全链路真正生效。
//   卡面 id 与 effect 名对齐 D 的 render.js 资源表和图标表，卡牌才有图、有标签。
//
// 依赖契约（src/types.js / src/game.js）：
//   placeTower(game, configId, x, y) -> boolean
//   applyEffect(game, effect, value, target) -> number | boolean
//     effect ∈ { hasteTowers, nukeEnemies, upgradeTower }

import cardsData from '../data/cards.json' with { type: 'json' };
import { placeTower, applyEffect } from './game.js';

// data/cards.json 的全部卡牌配置（8 张），由 C 维护在配置里，代码不再硬编码。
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

/** 卡牌效果名 → B 引擎 applyEffect 的效果名。D 的图标/标签沿用左侧名字。 */
const EFFECT_TO_ENGINE = {
  haste: 'hasteTowers',     // 全体加速：全体塔攻速 ×1.5
  barrage: 'nukeEnemies',   // 火力覆盖：全场敌人扣血
  upgrade: 'upgradeTower'   // 修复工事：升级落点附近的塔
};

/** 卡牌 effect 名 → 塔配置 id。建塔牌用 value/towerId 指定塔，缺省按 effect 名推断。 */
function towerConfigId(card) {
  const explicit = card.towerId ?? card.value;
  if (explicit !== undefined && explicit !== null && explicit !== '') return String(explicit);
  const id = String(card.id ?? '');
  if (id.includes('cannon') || id.includes('炮')) return '2';
  if (id.includes('ice') || id.includes('冰')) return '3';
  if (id.includes('arrow') || id.includes('箭')) return '1';
  return '1';
}

/** 数值缺省时的安全默认值。 */
function cardValue(card, fallback) {
  const v = Number(card.value);
  return Number.isFinite(v) ? v : fallback;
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

/**
 * 打出一张卡牌。
 * @param state 卡牌系统状态
 * @param {number} handIndex 手牌下标
 * @param game B 的 GameState
 * @param {{x:number,y:number}} target 落点（建塔/升级用，效果牌忽略）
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
  } else if (EFFECT_TO_ENGINE[effect]) {
    // 战斗类效果：统一走 B 的 applyEffect。
    const engineEffect = EFFECT_TO_ENGINE[effect];
    const value = engineEffect === 'hasteTowers' ? cardValue(card, 5)
      : engineEffect === 'nukeEnemies' ? cardValue(card, 15)
        : 0;
    ok = applyEffect(game, engineEffect, value, point) !== false;
  } else if (effect === 'healWall') {
    // 修补城墙：B 的 applyEffect 没有该分支，直接改 GameState（城墙血量属于战斗状态）。
    const before = Number(game?.wallHp) || 0;
    const max = Number(game?.maxWallHp) || 20;
    game.wallHp = Math.min(max, before + cardValue(card, 3));
    ok = game.wallHp > before || before >= max;
  } else if (effect === 'gainEnergy') {
    // 紧急征召：直接给卡牌系统加费用，可临时超过 maxEnergy。
    state.energy += cardValue(card, 2);
    ok = true;
  }

  if (ok) {
    state.hand.splice(handIndex, 1);
    state.discardPile.push(card);
    // 打出后补抽一张，保持手牌饱满（与 main.js 的 refillHand 目标一致）。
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

export { CARD_DEFS, HAND_SIZE };
