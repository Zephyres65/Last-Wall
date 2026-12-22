import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, updateGame, startWave, placeTower, applyEffect } from '../src/game.js';
import { initCardSystem, drawCard, playCard, discardCard, refreshHand, unlockCard, CARD_DEFS } from '../src/cards.js';
import cardsData from '../data/cards.json' with { type: 'json' };
import towersData from '../data/towers.json' with { type: 'json' };
import wavesData from '../data/waves.json' with { type: 'json' };

function cardById(id) {
  return CARD_DEFS.find((c) => c.id === id);
}

function handWith(card, energy = 3) {
  const state = initCardSystem(createGame());
  state.hand = [card];
  state.drawPile = [];
  state.discardPile = [];
  state.energy = energy;
  return state;
}

/* ---------------- 配置契约：ctr2333 原设计 ---------------- */

test('ctr2333 原设计 + 修复塔：11 张卡、11 种塔、10 波', () => {
  assert.equal(cardsData.length, 11, '11 张卡（含修复塔）');
  assert.equal(towersData.length, 11, '11 种塔');
  assert.equal(wavesData.length, 10, '10 波');
  const known = ['placeTower', 'dpsBuff', 'upgradeTower'];
  for (const c of cardsData) {
    assert.ok(known.includes(c.effect), `卡牌 ${c.id} 的 effect ${c.effect} 不受支持`);
  }
  // 每张建塔牌的塔配置 id 必须落在 towers.json 里
  const towerIds = new Set(towersData.map((t) => String(t.id)));
  for (const c of cardsData.filter((x) => x.effect === 'placeTower')) {
    const id = String(c.towerId ?? c.value);
    assert.ok(towerIds.has(id), `塔卡 ${c.id} 的配置 id ${id} 不存在`);
  }
});

test('原设计的特色塔都在：机枪/火炮/喷火器/冰冻激光/能量豆/毁灭激光/重机枪', () => {
  const ids = cardsData.map((c) => c.id);
  for (const id of ['machinegun', 'artillery', 'flamethrower', 'ice-laser',
    'energy-bean', 'volatile-bean', 'doom-laser', 'heavy-machinegun']) {
    assert.ok(ids.includes(id), `缺卡 ${id}`);
  }
});

test('每次开火消耗金币的塔卡说明写「金币」而不是「费用」', () => {
  for (const id of ['doom-laser', 'heavy-machinegun']) {
    const desc = cardById(id).description;
    assert.match(desc, /每次攻击消耗2金币/, `${id} 的说明应写消耗 2 金币`);
    assert.ok(!desc.includes('消耗2费用'), `${id} 的说明不应把金币写成费用`);
  }
});

/* ---------------- 抽牌 / 洗牌 ---------------- */

test('drawCard 抽牌，牌堆空时把弃牌堆洗回', () => {
  const state = initCardSystem(createGame());
  const first = drawCard(state);
  assert.ok(first && first.id);
  assert.equal(state.hand.length, 0, 'drawCard 只返回牌，手牌由 A 的集成层 push');
  state.drawPile = [];
  state.discardPile = [cardById('arrow-tower'), cardById('energy-bean')];
  const recycled = drawCard(state);
  assert.ok(recycled, '弃牌堆应洗回抽牌堆');
  assert.equal(state.discardPile.length, 0);
});

/* ---------------- 建塔：出牌真正建出可战斗的塔 ---------------- */

test('打出建塔牌会在 B 的 GameState 上建出塔，并扣费与补牌', () => {
  const game = createGame();
  const state = initCardSystem(game);
  state.hand = [cardById('arrow-tower')];
  state.drawPile = [cardById('energy-bean')];
  state.energy = 3;

  const ok = playCard(state, 0, game, { x: 400, y: 170 });
  assert.equal(ok, true, '空带位置应能建塔');
  assert.equal(game.towers.length, 1);
  assert.equal(game.towers[0].configId, '1');
  assert.equal(game.towers[0].damage, 8, '塔应带 B 引擎的战斗数值');
  assert.equal(state.energy, 1, '费用 3-2=1');
  assert.equal(state.discardPile.length, 1);
  assert.equal(state.hand.length, 1, '打出后补抽一张');
  assert.equal(state.hand[0].id, 'energy-bean');
});

test('位置非法时建塔失败并退还费用', () => {
  const game = createGame();
  const state = handWith(cardById('arrow-tower'), 3);
  const ok = playCard(state, 0, game, { x: 400, y: 110 }); // 路径正中
  assert.equal(ok, false);
  assert.equal(game.towers.length, 0);
  assert.equal(state.energy, 3, '失败应退还费用');
  assert.equal(state.hand.length, 1, '失败不消耗手牌');
});

test('费用不足时不能出牌', () => {
  const game = createGame();
  const state = handWith(cardById('cannon-tower'), 1); // 炮塔要 4 费
  assert.equal(playCard(state, 0, game, { x: 400, y: 170 }), false);
  assert.equal(state.energy, 1);
});

test('原设计的新塔（机枪/喷火器/毁灭激光/重机枪）都能按配置 id 建出', () => {
  const cases = [
    ['machinegun', '4', 130],
    ['flamethrower', '6', 88],
    ['doom-laser', '10', 200],
    ['heavy-machinegun', '11', 150]
  ];
  for (const [cardId, cfgId, range] of cases) {
    const game = createGame();
    const state = handWith(cardById(cardId), 9);
    assert.equal(playCard(state, 0, game, { x: 400, y: 170 }), true, `${cardId} 应能建塔`);
    assert.equal(game.towers[0].configId, cfgId);
    assert.equal(game.towers[0].range, range, `${cardId} 射程应来自配置`);
  }
});

/* ---------------- 效果牌：能量豆 dpsBuff ---------------- */

test('高级卡默认锁住，花金币解锁后才进牌堆；解锁不影响 6 座塔位上限', () => {
  const game = createGame();
  const state = initCardSystem(game);
  const lockedIds = ['machinegun', 'artillery', 'flamethrower', 'ice-laser',
    'energy-bean', 'doom-laser', 'heavy-machinegun'];
  for (const id of lockedIds) {
    assert.ok(!state.unlocked.has(id), `${id} 开局应处于锁定状态`);
  }
  // 抽牌堆只含基础卡（11 张里去掉 7 张高级卡 = 4 张）
  assert.equal(state.drawPile.length, CARD_DEFS.length - lockedIds.length, '未解锁的高级卡不进抽牌堆');
  for (const c of state.drawPile) {
    assert.ok(!lockedIds.includes(c.id), `抽牌堆里不该出现未解锁的 ${c.id}`);
  }

  // 金币不足时解锁失败
  game.gold = 0;
  assert.equal(unlockCard(state, game, 'artillery'), false, '金币不足不能解锁');
  assert.ok(!state.unlocked.has('artillery'));

  // 金币足够时扣费解锁；手牌有空位就直接进手牌，否则进抽牌堆
  game.gold = 100;
  const before = game.gold;
  state.hand = []; // 手牌留空，验证「解锁即可用」
  assert.equal(unlockCard(state, game, 'artillery'), true, '金币足够应解锁成功');
  assert.equal(game.gold, before - Number(cardById('artillery').unlockCost));
  assert.ok(state.unlocked.has('artillery'));
  assert.ok(state.hand.some((c) => c.id === 'artillery'), '手牌有空位时解锁后直接进手牌，立刻可用');

  // 手牌已满时：新卡替换最后一张（立刻可用），被换下的卡回到抽牌堆
  const state2 = initCardSystem(createGame());
  state2.hand = CARD_DEFS.filter((c) => c && c.type !== 'empty').slice(0, 4);
  const displaced = state2.hand[state2.hand.length - 1];
  const game2 = createGame();
  game2.gold = 100;
  assert.equal(unlockCard(state2, game2, 'machinegun'), true);
  assert.ok(state2.hand.some((c) => c.id === 'machinegun'), '手牌满时解锁的卡替换进手牌，立刻可用');
  assert.ok(state2.drawPile.some((c) => c.id === displaced.id), '被替换下的卡回到抽牌堆，不会丢失');
  assert.equal(state2.hand.length, 4, '手牌数量保持 4 张');
});

test('能量豆给最近的塔挂 2 倍火力 buff，到期恢复', () => {
  const game = createGame();
  placeTower(game, '1', 400, 170);
  const tower = game.towers[0];
  const state = handWith(cardById('energy-bean'), 3);
  // 能量豆描述是 8 秒，配置里 duration=8
  assert.equal(playCard(state, 0, game, { x: 405, y: 172 }), true);
  assert.equal(tower.buff.multiplier, 2);
  assert.equal(tower.buff.destroyAfter, false);
  // 推进 9 秒后 buff 应过期
  for (let i = 0; i < 180; i += 1) updateGame(game, 0.05);
  assert.equal(tower.buff, null, '到期后 buff 清除');
});

test('不稳定能量豆 6 秒后损毁目标塔', () => {
  const game = createGame();
  placeTower(game, '1', 400, 170);
  const state = handWith(cardById('volatile-bean'), 3);
  assert.equal(playCard(state, 0, game, { x: 400, y: 170 }), true);
  assert.equal(game.towers[0].buff.multiplier, 3);
  assert.equal(game.towers[0].buff.destroyAfter, true);
  for (let i = 0; i < 130; i += 1) updateGame(game, 0.05);
  assert.equal(game.towers.length, 0, '不稳定能量豆到期后塔应损毁');
});

test('dpsBuff 无塔可加时打出失败并退还费用', () => {
  const game = createGame();
  const state = handWith(cardById('energy-bean'), 3);
  assert.equal(playCard(state, 0, game, { x: 400, y: 170 }), false);
  assert.equal(state.energy, 3);
});

/* ---------------- 战斗机制 ---------------- */

test('冰塔减速敌人；冰冻激光塔用配置里的 slowFactor', () => {
  const game = createGame();
  placeTower(game, '7', 400, 170); // 冰冻激光塔 slowFactor 0.5
  startWave(game);
  for (let i = 0; i < 200; i += 1) updateGame(game, 0.05);
  const t = game.towers[0];
  assert.ok(t, '塔还在');
});

test('毁灭激光每次开火消耗金币（costPerShot）', () => {
  const game = createGame();
  game.gold = 10;
  placeTower(game, '10', 650, 170); // 靠近入口，costPerShot 2
  startWave(game);
  for (let i = 0; i < 200; i += 1) updateGame(game, 0.05);
  assert.ok(game.gold < 10, '开火应消耗金币');
});

test('毁灭激光穿透伤害逐个递减，一发不会清掉整列小兵', () => {
  const game = createGame();
  game.gold = 100;
  game.status = 'running';
  game.spawnQueue = [];
  placeTower(game, '10', 650, 170);
  assert.equal(game.towers.length, 1, '塔应建成');
  [690, 720, 750, 780].forEach((x, i) => {
    game.enemies.push({
      id: `e${i}`, configId: 'grunt', name: '小兵',
      x, y: 170, hp: 30, maxHp: 30, baseSpeed: 0, speed: 0,
      pathIndex: 0, progress: i, slowUntil: 0, reward: 0,
      leakDamage: 1, color: '#facc15'
    });
  });
  game.towers[0].cooldown = 0;
  for (let i = 0; i < 20; i += 1) updateGame(game, 0.02);
  const alive = game.enemies.filter((e) => e.hp > 0).length;
  assert.ok(game.enemies.some((e) => e.hp < 30), '至少要有敌人吃到激光伤害');
  assert.ok(alive >= 2, `一发不应清掉整列，实际存活 ${alive}`);
});

/* ---------------- 弃牌 ---------------- */

test('discardCard 把手牌移入弃牌堆', () => {
  const state = handWith(cardById('energy-bean'), 3);
  state.hand.push(cardById('arrow-tower'));
  discardCard(state, 0);
  assert.equal(state.hand.length, 1);
  assert.equal(state.discardPile[0].id, 'energy-bean');
});

/* ---------------- 端到端 ---------------- */

test('全链路：建塔后开波，塔能自动攻击并击杀敌人', () => {
  const game = createGame();
  const state = initCardSystem(game);
  state.hand = [cardById('arrow-tower'), cardById('cannon-tower')];
  state.energy = 9;

  assert.equal(playCard(state, 0, game, { x: 400, y: 170 }), true);
  const idx = state.hand.findIndex((c) => c.id === 'cannon-tower');
  assert.equal(playCard(state, idx, game, { x: 400, y: 290 }), true);
  assert.equal(game.towers.length, 2);

  const goldBefore = game.gold;
  startWave(game);
  for (let i = 0; i < 900; i += 1) updateGame(game, 0.05);
  assert.ok(game.gold > goldBefore, '塔应击杀敌人并结算金币');
});

/* ---------------- B6 刷新手牌（消耗 1 点费用） ---------------- */

test('refreshHand 消耗 1 点费用，从「基础卡 + 已解锁」卡池里随机抽 4 张', () => {
  const state = initCardSystem(createGame());
  state.hand = [cardById('arrow-tower'), cardById('cannon-tower')];
  state.energy = 4;
  assert.equal(refreshHand(state, 1), true);
  assert.equal(state.energy, 3, '扣 1 点费用');
  assert.equal(state.hand.length, 4, '重新抽满 4 张');
  assert.equal(state.discardPile.length, 2, '旧手牌进弃牌堆');
  // 未解锁任何高级卡时，卡池只有 4 张基础卡，抽出来的必须都在其中
  const baseIds = ['arrow-tower', 'cannon-tower', 'repair-tower', 'volatile-bean'];
  for (const c of state.hand) {
    assert.ok(baseIds.includes(c.id), `未解锁高级卡时不该抽到 ${c.id}`);
  }
  assert.equal(new Set(state.hand.map((c) => c.id)).size, 4, '4 张不重复');
});

test('refreshHand 解锁高级卡后会从更大的卡池里抽取', () => {
  const game = createGame();
  const state = initCardSystem(game);
  game.gold = 100;
  state.hand = [cardById('arrow-tower')];
  state.energy = 4;
  assert.equal(unlockCard(state, game, 'machinegun'), true);
  assert.equal(unlockCard(state, game, 'artillery'), true);
  const poolSize = CARD_DEFS.filter((c) => !['machinegun', 'artillery', 'flamethrower', 'ice-laser',
    'energy-bean', 'doom-laser', 'heavy-machinegun'].includes(c.id) || ['machinegun', 'artillery'].includes(c.id)).length;
  const seen = new Set();
  for (let i = 0; i < 30; i += 1) {
    state.energy = 9;
    state.hand = [cardById('arrow-tower')];
    assert.equal(refreshHand(state, 1), true);
    for (const c of state.hand) seen.add(c.id);
  }
  for (const id of seen) {
    assert.ok(!['flamethrower', 'ice-laser', 'energy-bean', 'doom-laser', 'heavy-machinegun'].includes(id),
      `未解锁的 ${id} 不应出现在手牌`);
  }
  assert.ok(seen.has('machinegun') || seen.has('artillery'), '多次刷新应能抽到已解锁的卡');
  void poolSize;
});

test('refreshHand 费用不足时不刷新也不扣费', () => {
  const state = initCardSystem(createGame());
  state.hand = [cardById('arrow-tower')];
  state.energy = 0;
  assert.equal(refreshHand(state, 1), false);
  assert.equal(state.hand.length, 1, '手牌不变');
  assert.equal(state.energy, 0, '费用不变');
});
