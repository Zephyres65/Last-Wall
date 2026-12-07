// 共享数据结构与接口契约（A 维护，其他成员不要改这个文件）
// 用 JSDoc 描述，运行时不需要额外依赖。

/**
 * @typedef {Object} Card
 * @property {string} id
 * @property {string} name
 * @property {number} cost
 * @property {'tower'|'effect'} type
 * @property {string} effect
 * @property {number} value
 * @property {string} description
 */

/**
 * @typedef {Object} Tower
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} range
 * @property {number} damage
 * @property {number} cooldown
 */

/**
 * @typedef {Object} Enemy
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {number} hp
 * @property {number} speed
 */

/**
 * @typedef {Object} GameState
 * @property {number} wallHp
 * @property {number} wave
 * @property {number} gold
 * @property {Enemy[]} enemies
 * @property {Tower[]} towers
 * @property {number[]} path
 */

export {};
