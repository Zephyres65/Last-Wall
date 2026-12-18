// C 负责：卡牌系统。数据从 data/cards.json 读取，逻辑写在这里。

// data/cards.json 的全部卡牌配置（9 张实卡）。
// drawCard 从这里取牌，保证 main.js 里 refillHand 能抽到真牌。
const CARD_DEFS = [
  { id: 'arrow-tower', name: '箭塔', cost: 2, type: 'tower', effect: 'placeTower', value: 1, description: '在空位建造一座箭塔，射速快。' },
  { id: 'cannon-tower', name: '炮塔', cost: 4, type: 'tower', effect: 'placeTower', value: 2, description: '范围伤害，对成群敌人有效。' },
  { id: 'machinegun', name: '机枪', cost: 2, type: 'tower', effect: 'placeTower', towerId: '4', value: 4, attackArcDeg: 120, sweepArcDeg: 240, rangeBand: 'medium', description: '120度射角，炮管旋转射击前方240度，射程中等。' },
  { id: 'artillery', name: '火炮', cost: 4, type: 'tower', effect: 'placeTower', towerId: '5', value: 5, rotation: 'full', rangeBand: 'far-inner-outer', description: '全角度射击，范围伤害，内外圈射程都远。' },
  { id: 'flamethrower', name: '喷火器', cost: 3, type: 'tower', effect: 'placeTower', towerId: '6', value: 6, attackArcDeg: 60, rotation: 'full', rangeBand: 'close', aoe: true, burn: true, description: '60度射角范围喷火，360度旋转，近距灼烧伤害。' },
  { id: 'ice-laser', name: '冰冻激光塔', cost: 5, type: 'tower', effect: 'placeTower', towerId: '7', value: 7, rotation: 'full', rangeBand: 'far', slow: true, description: '360度旋转射击，射程远，命中敌人冰冻减速。' },
  { id: 'energy-bean', name: '能量豆', cost: 3, type: 'effect', effect: 'dpsBuff', towerId: '8', value: 8, buffMultiplier: 2, duration: 8, description: '对一个塔使用，8秒内该塔火力翻倍。' },
  { id: 'volatile-bean', name: '不稳定能量豆', cost: 2, type: 'effect', effect: 'dpsBuff', towerId: '9', value: 9, buffMultiplier: 3, duration: 6, destroyAfter: true, description: '对一个塔使用，6秒内火力×3，效果结束后损毁该塔。' },
  { id: 'doom-laser', name: '毁灭激光', cost: 3, type: 'tower', effect: 'placeTower', towerId: '10', value: 10, costPerShot: 2, projectile: 'beam', pierce: -1, description: '每次攻击消耗2费用，超远射程高伤害，光束穿透直线上所有敌人。' },
  { id: 'heavy-machinegun', name: '重机枪', cost: 4, type: 'tower', effect: 'placeTower', towerId: '11', value: 11, costPerShot: 2, projectile: 'barrage', barrageCount: 8, spreadArcDeg: 60, pierce: 1, description: '每次攻击消耗2费用，向扇形区域倾泻一片弹幕，弹幕可穿透敌人。' }
];

// data/towers.json 的塔配置（含新增的 6 座塔）。placeTower 按 id 匹配，
// 建塔后把射角 / 旋转 / 灼烧 / 减速 / 群伤等战斗字段挂到塔实例上，供 B 的 updateGame 读取。
const TOWER_DEFS = {
  '1': { id: '1', name: '箭塔', range: 120, damage: 8, fireRate: 1.2, color: '#6ee7b7' },
  '2': { id: '2', name: '炮塔', range: 100, damage: 20, fireRate: 0.5, color: '#fca5a5' },
  '3': { id: '3', name: '冰塔', range: 110, damage: 4, fireRate: 1.0, color: '#93c5fd' },
  '4': { id: '4', name: '机枪', range: 130, damage: 5, fireRate: 3.0, attackArcDeg: 120, arcCenterIsFacing: true, rotationMode: 'sweep', sweepArcDeg: 240, sweepSpeedDeg: 90, projectile: 'hitscan', rangeBand: 'medium', color: '#e8d3a0' },
  '5': { id: '5', name: '火炮', range: 180, damage: 24, fireRate: 0.55, rotationMode: 'full', projectile: 'aoe', aoeRadius: 55, minRange: 0, maxRange: 180, rangeBand: 'far-inner-outer', color: '#c9a2a2' },
  '6': { id: '6', name: '喷火器', range: 88, damage: 4, fireRate: 6.0, attackArcDeg: 60, arcCenterIsFacing: true, rotationMode: 'full', projectile: 'cone', coneLength: 88, burnDamage: 3, burnDuration: 3, burnTickInterval: 1, rangeBand: 'close', color: '#f5b883' },
  '7': { id: '7', name: '冰冻激光塔', range: 185, damage: 7, fireRate: 1.1, rotationMode: 'full', projectile: 'beam', slowFactor: 0.5, slowDuration: 2, rangeBand: 'far', color: '#93c5fd' },
  '8': { id: '8', name: '能量豆', effect: 'dpsBuff', buffMultiplier: 2, buffDuration: 8, appliesTo: 'oneTower', color: '#f3e98a' },
  '9': { id: '9', name: '不稳定能量豆', effect: 'dpsBuff', buffMultiplier: 3, buffDuration: 6, destroyAfter: true, appliesTo: 'oneTower', color: '#d98fe0' },
  '10': { id: '10', name: '毁灭激光', range: 200, damage: 60, fireRate: 0.8, costPerShot: 2, rotationMode: 'full', projectile: 'beam', pierce: -1, aoe: false, rangeBand: 'far', color: '#f87171' },
  '11': { id: '11', name: '重机枪', range: 150, damage: 4, fireRate: 1.5, costPerShot: 2, rotationMode: 'full', projectile: 'barrage', barrageCount: 8, spreadArcDeg: 60, pierce: 1, rangeBand: 'medium', color: '#fbbf24' }
};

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
  return {
    hand: [],
    drawPile: shuffle(
      // 只保留实卡（排除 2 张留空占位牌），每张卡按配置出现一次。
      CARD_DEFS.filter((c) => c.type !== 'empty')
    ),
    discardPile: [],
    energy: 3,
    maxEnergy: 3
  };
}

/**
 * 从抽牌堆取一张牌；堆空时把弃牌堆洗回抽牌堆（洗回后仍为空才返回 null）。
 * @param {ReturnType<typeof initCardSystem>} state
 * @returns {Object|null} 抽到的卡牌配置
 */
export function drawCard(state) {
  if (state.drawPile.length === 0) {
    // 弃牌堆洗回抽牌堆
    state.drawPile = shuffle(state.discardPile);
    state.discardPile = [];
  }
  if (state.drawPile.length === 0) return null;
  return state.drawPile.pop();
}

/** 检查费用并扣除，成功返回 true。 */
function spendEnergy(state, cost) {
  if (state.energy < cost) return false;
  state.energy -= cost;
  return true;
}

/** @param {Object} game @param {string} configId @param {number} x @param {number} y */
function placeTowerOnGame(game, configId, x, y) {
  if (typeof game.placeTower === 'function') {
    // B 已实现时走 B 的建塔逻辑（含费用/位置校验、冷却计时）。
    return game.placeTower(configId, x, y);
  }
  // B 未实现时的兜底：直接构造塔对象，把 tower 配置挂成 config。
  const cfg = TOWER_DEFS[configId];
  if (!cfg) return false;
  const id = `t${Date.now()}${Math.floor(Math.random() * 1000)}`;
  game.towers.push({ id, configId, x, y, cooldown: 0, config: { ...cfg } });
  return true;
}

/** 对一个塔施加「双倍火力」buff；不稳定豆在效果结束后损毁该塔。 */
function applyDpsBuff(game, target, card) {
  if (!target) return false;
  // duration 留空（0/null）时按临时生效处理：写入 expiresAt=0 表示「无明确时长」，
  // 实际计时与「结束后损毁」的判定由 B 的 updateGame 依据 target.buff 完成。
  const duration = Number(card.duration) || Number(card.buffDuration) || 0;
  target.buff = {
    multiplier: Number(card.buffMultiplier) || 2,
    duration,
    expiresAt: duration > 0 ? (game.elapsed ?? 0) + duration : 0,
    destroyAfter: Boolean(card.destroyAfter)
  };
  return true;
}

/**
 * 打出一张卡牌。
 * @param {ReturnType<typeof initCardSystem>} state
 * @param {number} handIndex 手牌下标
 * @param {Object} game 游戏状态（B）
 * @param {{x:number,y:number}} target 目标位置
 * @returns {boolean} 是否成功打出
 */
export function playCard(state, handIndex, game, target) {
  const card = state.hand[handIndex];
  if (!card) return false;
  if (!spendEnergy(state, card.cost ?? 0)) return false;

  let ok = false;
  switch (card.effect) {
    case 'placeTower': {
      const towerId = card.towerId ?? card.value;
      ok = placeTowerOnGame(game, towerId, target.x, target.y);
      break;
    }
    case 'dpsBuff': {
      // 目标为指定塔：优先 towerId，否则取离落点最近的塔。
      const tower = game.towers?.find((t) => String(t.configId ?? t.id) === String(card.towerId))
        || game.towers?.sort((a, b) =>
          Math.hypot((a.x ?? 0) - target.x, (a.y ?? 0) - target.y)
          - Math.hypot((b.x ?? 0) - target.x, (b.y ?? 0) - target.y))[0];
      ok = applyDpsBuff(game, tower, card);
      break;
    }
    default:
      break;
  }

  if (ok) {
    // 手牌移入弃牌堆（不稳定豆/能量豆等一次性效果牌同样进入弃牌堆）。
    state.hand.splice(handIndex, 1);
    state.discardPile.push(card);
    // 打出后补抽一张，保持手牌饱满。
    const next = drawCard(state);
    if (next) state.hand.push(next);
  } else {
    // 打出失败，退还费用。
    state.energy += card.cost ?? 0;
  }
  return ok;
}

/** @param {ReturnType<typeof initCardSystem>} state */
export function discardCard(state, handIndex) {
  const card = state.hand.splice(handIndex, 1)[0];
  if (card) state.discardPile.push(card);
}
