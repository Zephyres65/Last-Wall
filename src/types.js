// 共享数据结构与接口契约（A 维护，B/C/D 不要改这个文件）
// 纯 JSDoc 注释，不引入运行时依赖。所有模块按这里的签名实现。

/** @typedef {{x: number, y: number}} Vec2 */

/**
 * @typedef {Object} CardConfig
 * @property {string} id
 * @property {string} name
 * @property {number} cost
 * @property {'tower'|'effect'} type
 * @property {string} effect      placeTower / healWall / slowEnemies ...
 * @property {number} value      塔配置 id 或效果数值
 * @property {string} description
 */

/**
 * @typedef {Object} TowerConfig
 * @property {string} id
 * @property {string} name
 * @property {number} range      像素
 * @property {number} damage
 * @property {number} fireRate   每秒攻击次数
 * @property {string} color      十六进制颜色
 */

/**
 * @typedef {Object} EnemyConfig
 * @property {string} id
 * @property {string} name
 * @property {number} hp
 * @property {number} speed      像素/秒
 * @property {number} reward     击杀奖励金币
 * @property {string} color
 */

/**
 * @typedef {Object} WaveConfig
 * @property {number} wave
 * @property {Array<{id: string, count: number, interval: number}>} enemies
 */

/**
 * @typedef {Object} Tower
 * @property {string} id
 * @property {string} configId
 * @property {number} x
 * @property {number} y
 * @property {number} cooldown
 */

/**
 * @typedef {Object} Enemy
 * @property {string} id
 * @property {string} configId
 * @property {number} x
 * @property {number} y
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} speed
 * @property {number} pathIndex
 */

/**
 * @typedef {Object} Projectile
 * @property {number} x
 * @property {number} y
 * @property {number} targetX
 * @property {number} targetY
 * @property {number} damage
 * @property {number} speed
 */

/**
 * @typedef {Object} GameState
 * @property {number} wallHp
 * @property {number} maxWallHp
 * @property {number} wave
 * @property {number} maxWave
 * @property {number} gold
 * @property {Vec2[]} path
 * @property {Tower[]} towers
 * @property {Enemy[]} enemies
 * @property {Projectile[]} projectiles
 * @property {'ready'|'running'|'won'|'lost'} status
 * @property {number} elapsed
 */

/**
 * @typedef {Object} CardSystem
 * @property {CardConfig[]} hand
 * @property {CardConfig[]} drawPile
 * @property {CardConfig[]} discardPile
 * @property {number} energy
 * @property {number} maxEnergy
 */

/**
 * @typedef {Object} Renderer
 * @property {HTMLCanvasElement} canvas
 * @property {CanvasRenderingContext2D} ctx
 */

/* ---- B 必须导出的函数 ---- */

/** @callback CreateGameFn @returns {GameState} */
/** @callback UpdateGameFn @param {GameState} game @param {number} dt @returns {void} */
/** @callback PlaceTowerFn @param {GameState} game @param {string} configId @param {number} x @param {number} y @returns {boolean} */
/** @callback StartWaveFn @param {GameState} game @returns {void} */
/** @callback GetStateFn @param {GameState} game @returns {GameState} */

/* ---- C 必须导出的函数 ---- */

/** @callback InitCardSystemFn @param {GameState} game @returns {CardSystem} */
/** @callback DrawCardFn @param {CardSystem} cards @returns {CardConfig|null} */
/** @callback PlayCardFn @param {CardSystem} cards @param {number} handIndex @param {GameState} game @param {Vec2} target @returns {boolean} */
/** @callback DiscardCardFn @param {CardSystem} cards @param {number} handIndex @returns {void} */

/* ---- D 必须导出的函数 ---- */

/** @callback InitRendererFn @param {HTMLCanvasElement} canvas @returns {Renderer} */
/** @callback RenderFn @param {Renderer} renderer @param {GameState} game @param {CardSystem} cards @returns {void} */

/* ---- A 约定的自定义事件（main.js 派发，D 可监听） ---- */

// lastwall:hudchange   detail: { wallHp, wave, maxWave, energy, gold, status }
// lastwall:gameover    detail: { status: 'won'|'lost' }

export {};
