// B 负责：战斗核心。只处理逻辑，不碰 DOM 和 Canvas。

/** @returns {import('./types.js').GameState} */
export function createGame() {
  return {
    wallHp: 20,
    wave: 0,
    gold: 10,
    enemies: [],
    towers: [],
    projectiles: [],
    path: []
  };
}

/** @param {import('./types.js').GameState} game */
export function updateGame(game, dt) {
  // TODO: 敌人沿 path 移动、塔索敌、子弹飞行、伤害结算、胜负判定
}

/** @param {import('./types.js').GameState} game */
export function placeTower(game, towerId, x, y) {
  // TODO: 校验费用与位置，创建塔
  return false;
}

/** @param {import('./types.js').GameState} game */
export function startWave(game) {
  // TODO: 按 waves.json 生成敌人
  game.wave += 1;
}

/** @param {import('./types.js').GameState} game */
export function getState(game) {
  return game;
}
