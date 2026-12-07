// C 负责：卡牌系统。数据从 data/cards.json 读取，逻辑写在这里。

export function initCardSystem(game) {
  return {
    hand: [],
    drawPile: [],
    discardPile: [],
    energy: 3
  };
}

/** @param {ReturnType<typeof initCardSystem>} state */
export function drawCard(state) {
  // TODO: 从抽牌堆取牌到手牌，牌堆空时洗回弃牌堆
}

/**
 * @param {ReturnType<typeof initCardSystem>} state
 * @returns {boolean} 是否成功打出
 */
export function playCard(state, handIndex, target) {
  // TODO: 检查费用，调用 game.js 的 placeTower 或释放效果
  return false;
}

/** @param {ReturnType<typeof initCardSystem>} state */
export function discardCard(state, handIndex) {
  // TODO: 手牌移入弃牌堆
}
