import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, updateGame, startWave, placeTower } from '../src/game.js';
import { initCardSystem, drawCard, playCard, discardCard, CARD_DEFS } from '../src/cards.js';
import cardsData from '../data/cards.json' with { type: 'json' };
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

/* ---------------- 配置契约 ---------------- */

test('补齐 8 张卡、10 波，且卡牌 effect 名对齐 D 的图标表', () => {
  assert.equal(cardsData.length, 8);
  assert.equal(wavesData.length, 10);
  const known = ['placeTower', 'healWall', 'gainEnergy', 'haste', 'barrage', 'upgrade'];
  for (const c of cardsData) {
    assert.ok(known.includes(c.effect), `卡牌 ${c.id} 的 effect ${c.effect} D 渲染不认识`);
  }
  // 每张建塔牌的 value 必须落在 towers.json 的 1/2/3
  for (const c of cardsData.filter((x) => x.effect === 'placeTower')) {
    assert.ok(['1', '2', '3'].includes(String(c.value)), `塔卡 ${c.id} 的 value 非法`);
  }
});

/* ---------------- 抽牌 / 洗牌 ---------------- */

test('drawCard 抽牌，牌堆空时把弃牌堆洗回', () => {
  const state = initCardSystem(createGame());
  const first = drawCard(state);
  assert.ok(first && first.id);
  assert.equal(state.hand.length, 0, 'drawCard 只返回牌，手牌由 A 的集成层 push');
  state.drawPile = [];
  state.discardPile = [cardById('arrow-tower'), cardById('haste')];
  const recycled = drawCard(state);
  assert.ok(recycled, '弃牌堆应洗回抽牌堆');
  assert.equal(state.discardPile.length, 0);
});

/* ---------------- 建塔：出牌真正建出可战斗的塔 ---------------- */

test('打出建塔牌会在 B 的 GameState 上建出塔，并扣费与补牌', () => {
  const game = createGame();
  const state = initCardSystem(game);
  state.hand = [cardById('arrow-tower')];
  state.drawPile = [cardById('haste')];
  state.energy = 3;

  const ok = playCard(state, 0, game, { x: 400, y: 170 });
  assert.equal(ok, true, '空带位置应能建塔');
  assert.equal(game.towers.length, 1);
  assert.equal(game.towers[0].configId, '1');
  assert.equal(game.towers[0].damage, 8, '塔应带 B 引擎的战斗数值');
  assert.equal(state.energy, 1, '费用 3-2=1');
  assert.equal(state.discardPile.length, 1);
  assert.equal(state.hand.length, 1, '打出后补抽一张');
  assert.equal(state.hand[0].id, 'haste');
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

/* ---------------- 效果牌：走 B 的 applyEffect 或直接改状态 ---------------- */

test('火力覆盖走 B 的 nukeEnemies，全场敌人扣血', () => {
  const game = createGame();
  startWave(game);
  const before = game.enemies.map((e) => e.hp);
  const state = handWith(cardById('barrage'), 3);
  assert.equal(playCard(state, 0, game, { x: 0, y: 0 }), true);
  game.enemies.forEach((e, i) => assert.equal(e.hp, before[i] - 15));
  assert.equal(state.energy, 0);
});

test('全体加速走 B 的 hasteTowers', () => {
  const game = createGame();
  const state = handWith(cardById('haste'), 3);
  assert.equal(playCard(state, 0, game, { x: 0, y: 0 }), true);
  assert.ok(game.buffs.hasteUntil > 0);
});

test('修补城墙回血且不超过上限；满血时仍打出成功', () => {
  const game = createGame();
  game.wallHp = 15;
  const state = handWith(cardById('repair-wall'), 3);
  assert.equal(playCard(state, 0, game, { x: 0, y: 0 }), true);
  assert.equal(game.wallHp, 18);
  game.wallHp = 20;
  const state2 = handWith(cardById('repair-wall'), 3);
  assert.equal(playCard(state2, 0, game, { x: 0, y: 0 }), true);
  assert.equal(game.wallHp, 20, '不超过上限');
});

test('紧急征召加费用；修复工事升级落点附近的塔', () => {
  const game = createGame();
  const state1 = handWith(cardById('rally'), 1);
  assert.equal(playCard(state1, 0, game, { x: 0, y: 0 }), true);
  assert.equal(state1.energy, 2, '1 - 1(费用) + 2(征召) = 2');

  // 修复工事
  placeTower(game, '1', 400, 170);
  const before = { ...game.towers[0] };
  const state2 = handWith(cardById('upgrade'), 3);
  assert.equal(playCard(state2, 0, game, { x: 405, y: 172 }), true);
  assert.equal(game.towers[0].damage, before.damage * 1.5);
  assert.equal(game.towers[0].level, 1);
});

/* ---------------- 弃牌 ---------------- */

test('discardCard 把手牌移入弃牌堆', () => {
  const state = handWith(cardById('haste'), 3);
  state.hand.push(cardById('arrow-tower'));
  discardCard(state, 0);
  assert.equal(state.hand.length, 1);
  assert.equal(state.discardPile[0].id, 'haste');
});

/* ---------------- 端到端：出牌建塔 → 开波 → 塔自动击杀 ---------------- */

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
