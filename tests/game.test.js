import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createGame,
  updateGame,
  placeTower,
  startWave,
  getState,
  applyEffect,
  distanceToPath
} from '../src/game.js';
import wavesData from '../data/waves.json' with { type: 'json' };
import enemiesData from '../data/enemies.json' with { type: 'json' };
import towersData from '../data/towers.json' with { type: 'json' };

const waveConfig = (n) => (Array.isArray(wavesData) ? wavesData : wavesData.waves).find((w) => w.wave === n);
const enemyConfig = (id) => enemiesData.find((e) => e.id === id);
const towerConfig = (id) => towersData.find((t) => t.id === id);

/** 以固定步长推进 seconds 秒（模拟 main.js 每帧传 ≤0.05 的 dt）。 */
function simulate(game, seconds, dt = 0.05) {
  let left = seconds;
  while (left > 1e-9) {
    const step = Math.min(dt, left);
    updateGame(game, step);
    left -= step;
  }
}

/* ---------------- 原有 2 个基础测试（保留） ---------------- */

test('createGame returns the initial state', () => {
  const game = createGame();
  assert.equal(game.wallHp, 20);
  assert.equal(game.wave, 0);
  assert.deepEqual(game.enemies, []);
});

test('startWave advances the wave counter', () => {
  const game = createGame();
  startWave(game);
  assert.equal(game.wave, 1);
});

/* ---------------- 契约完整性 ---------------- */

test('createGame returns the complete GameState shape', () => {
  const game = createGame();
  assert.equal(game.maxWallHp, 20);
  assert.equal(game.maxWave, 10);
  assert.equal(game.gold, 10);
  assert.equal(game.status, 'ready');
  assert.equal(game.elapsed, 0);
  assert.ok(Array.isArray(game.towers));
  assert.ok(Array.isArray(game.enemies));
  assert.ok(Array.isArray(game.projectiles));
  assert.ok(Array.isArray(game.path) && game.path.length >= 4);
  for (const p of game.path) {
    assert.ok(p.x >= 0 && p.x <= 800 && p.y >= 0 && p.y <= 480, `路径点越界: ${p.x},${p.y}`);
  }
  assert.equal(getState(game), game);
});

test('game.js contains no DOM / canvas code', () => {
  const src = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(!/\b(document|window|getContext|HTMLCanvasElement)\b/.test(src));
});

/* ---------------- 阶段一：移动、漏怪、扣城防 ---------------- */

test('startWave spawns the first enemy immediately (keeps wave from ending early)', () => {
  const game = createGame();
  startWave(game);
  assert.equal(game.status, 'running');
  assert.ok(game.enemies.length >= 1, '开波瞬间场上必须已经有敌人');
  assert.equal(game.enemies[0].x, game.path[0].x);
  assert.equal(game.enemies[0].hp, enemyConfig(game.enemies[0].configId).hp);
});

test('enemies move along the path at their configured speed', () => {
  const game = createGame();
  startWave(game);
  const first = game.enemies[0];
  const speed = enemyConfig(first.configId).speed;
  const x0 = first.x;
  simulate(game, 1.0); // 正好走 1 秒
  // 第一条通道是水平向左，1 秒后 x 应减少 speed 像素
  assert.ok(Math.abs((x0 - first.x) - speed) < 1e-6, `1 秒位移应为 ${speed}，实际 ${x0 - first.x}`);
});

test('enemies that reach the wall reduce wallHp and are removed', () => {
  const game = createGame();
  const count = waveConfig(1).enemies[0].count;
  startWave(game);
  // 不放塔，模拟到本波所有敌人走完（路径约 1890px，小兵 45px/s 约 42 秒走完）
  let guard = 0;
  while ((game.enemies.length > 0 || game.spawnQueue.length > 0) && guard < 4000) {
    updateGame(game, 0.05);
    guard += 1;
  }
  assert.ok(guard < 4000, '本波敌人应该能在限定时间内走完');
  assert.equal(game.enemies.length, 0);
  // 第 1 波按规则只有小兵，每只漏怪扣 1 点城防
  assert.equal(game.wallHp, Math.max(0, 20 - count));
});

test('wallHp never drops below 0 and status becomes lost', () => {
  const game = createGame();
  game.wallHp = 2; // 两只小兵就能打破
  startWave(game);
  simulate(game, 120);
  assert.equal(game.wallHp, 0);
  assert.equal(game.status, 'lost');
  // 判负后逻辑冻结
  const snapshot = JSON.stringify(game);
  updateGame(game, 0.05);
  assert.equal(JSON.stringify(game), snapshot);
});

/* ---------------- 阶段二：建塔、索敌、伤害、金币 ---------------- */

test('placeTower validates position and creates tower without touching gold', () => {
  const game = createGame();
  const goldBefore = game.gold;

  assert.equal(placeTower(game, '1', 400, 110), false, '路径正中不能建塔');
  assert.equal(placeTower(game, '1', 400, 140), false, '离路径 30px（<40）不能建塔');
  assert.equal(placeTower(game, '1', 4, 4), false, '贴边/越界不能建塔');
  assert.equal(placeTower(game, '1', -50, 200), false, '画布外不能建塔');
  assert.equal(placeTower(game, '999', 400, 170), false, '不存在的塔配置');
  assert.equal(placeTower(game, '1', 400, 170), true, '两条通道之间的空带可以建塔');

  const cfg = towerConfig('1');
  const t = game.towers[0];
  assert.equal(t.configId, '1');
  assert.equal(t.damage, cfg.damage);
  assert.equal(t.range, cfg.range);
  assert.equal(t.fireRate, cfg.fireRate);
  assert.equal(t.cooldown, 0);
  assert.equal(t.level, 0);
  assert.equal(game.gold, goldBefore, '塔的费用走卡牌 energy，placeTower 不扣金币');

  assert.equal(placeTower(game, '1', 410, 175), false, '离已有塔太近不能建');
  assert.equal(placeTower(game, '2', 400, 290), true, '另一条空带可以继续建塔');
  assert.equal(game.towers.length, 2);
  assert.notEqual(game.towers[0].id, game.towers[1].id);
});

test('arrow tower shoots, damages enemies, kills them and grants gold', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true);
  const goldBefore = game.gold;
  startWave(game);

  let sawProjectile = false;
  let sawDamaged = false;
  for (let i = 0; i < 600; i += 1) {
    updateGame(game, 0.05);
    if (game.projectiles.length > 0) sawProjectile = true;
    if (game.enemies.some((e) => e.hp < e.maxHp)) sawDamaged = true;
  }
  assert.equal(sawProjectile, true, '塔应该开火产出子弹');
  assert.equal(sawDamaged, true, '敌人应该被打掉血');
  assert.ok(game.gold > goldBefore, '击杀敌人后金币应该增加');
  assert.ok(game.towers[0].cooldown >= 0);
});

test('tower prefers the enemy closest to the wall (largest progress)', () => {
  const game = createGame();
  placeTower(game, '1', 400, 170);
  startWave(game);
  // 手动摆两个都在射程内的敌人：A 走得更远（更靠近城墙），B 落后
  const base = enemyConfig('grunt');
  game.enemies.length = 0;
  game.spawnQueue.length = 0;
  game.enemies.push(
    { id: 'far', configId: 'grunt', name: '小兵', x: 430, y: 110, hp: 30, maxHp: 30, speed: 45, baseSpeed: 45, pathIndex: 0, progress: 370, slowUntil: 0, reward: 1, leakDamage: 1 },
    { id: 'near', configId: 'grunt', name: '小兵', x: 470, y: 110, hp: 30, maxHp: 30, speed: 45, baseSpeed: 45, pathIndex: 0, progress: 330, slowUntil: 0, reward: 1, leakDamage: 1 }
  );
  updateGame(game, 0.05);
  assert.equal(game.projectiles.length, 1);
  assert.equal(game.projectiles[0].targetId, 'far');
  void base;
});

test('塔只攻击临近道路上的小怪：射程够远也打不到远处道路的敌人', () => {
  const game = createGame();
  // 冰冻激光塔 range=185，放在 y=170 空带：到上面 y=110 / 中间 y=230 道路 60px，到下面 y=350 道路 180px
  assert.equal(placeTower(game, '7', 400, 170), true);
  startWave(game);
  game.enemies.length = 0;
  game.spawnQueue.length = 0;
  const baseEnemy = {
    configId: 'grunt', name: '小兵', hp: 30, maxHp: 30,
    baseSpeed: 0, speed: 0, slowUntil: 0, reward: 0, leakDamage: 1
  };
  // 远处道路（y=350，第 5 段 pathIndex=4）的敌人虽然在 185 射程内（180px），但不在临近道路上
  game.enemies.push({
    ...baseEnemy, id: 'far-road', x: 400, y: 350, pathIndex: 4, progress: 999
  });
  updateGame(game, 0.05);
  assert.equal(game.projectiles.length, 0, '不应攻击远处道路上的小怪');

  // 临近道路（y=230，第 3 段 pathIndex=2）的敌人即使 progress 更小，也应成为目标
  game.enemies.push({
    ...baseEnemy, id: 'near-road', x: 400, y: 230, pathIndex: 2, progress: 100
  });
  updateGame(game, 0.05);
  assert.equal(game.projectiles.length, 1);
  assert.equal(game.projectiles[0].targetId, 'near-road', '应优先攻击临近道路上的小怪');
});

test('cannon tower deals splash damage to all enemies within 40px of impact', () => {
  const game = createGame();
  assert.equal(placeTower(game, '2', 400, 170), true);
  startWave(game);
  // 复制一只贴在一起的敌人，保证两颗都在爆炸半径 40 内
  const twin = { ...game.enemies[0], id: 'twin' };
  game.enemies.push(twin);

  let hit = false;
  for (let i = 0; i < 400 && !hit; i += 1) {
    updateGame(game, 0.05);
    hit = game.enemies.some((e) => e.hp < e.maxHp);
  }
  assert.equal(hit, true, '炮塔应该命中');
  const original = game.enemies.find((e) => e.id !== 'twin');
  const twinEnemy = game.enemies.find((e) => e.id === 'twin');
  assert.ok(original && twinEnemy);
  assert.equal(original.hp, 10, '小兵 30 血吃 20 伤害应剩 10');
  assert.equal(twinEnemy.hp, 10, '溅射范围内的第二只也应受到相同的 20 伤害');
});

test('ice tower slows enemies to 60% speed for 2 seconds and then restores it', () => {
  const game = createGame();
  assert.equal(placeTower(game, '3', 400, 170), true);
  startWave(game);
  const enemyCfg = enemyConfig('grunt');

  let slowed = null;
  for (let i = 0; i < 600 && !slowed; i += 1) {
    updateGame(game, 0.05);
    slowed = game.enemies.find((e) => e.slowUntil > game.elapsed) || null;
  }
  assert.ok(slowed, '冰塔命中后应给敌人挂上减速');
  assert.ok(Math.abs(slowed.speed - enemyCfg.speed * 0.6) < 1e-6, '减速时速度应为 60%');
  assert.ok(slowed.hp > 0);

  // 把它挪出射程、让减速马上到期，0.2 秒后应恢复原速
  slowed.x = 780;
  slowed.y = 110;
  slowed.pathIndex = 0;
  slowed.progress = 20;
  slowed.slowUntil = game.elapsed + 0.05;
  simulate(game, 0.2);
  const after = game.enemies.find((e) => e.id === slowed.id);
  assert.ok(after, '敌人应该还活着');
  assert.equal(after.slowUntil, 0);
  assert.equal(after.speed, enemyCfg.speed, '减速到期后应恢复原速');
});

/* ---------------- 阶段三：卡牌效果、波次结束与胜负 ---------------- */

test('applyEffect upgradeTower boosts nearest tower: damage×1.5, range+20', () => {
  const game = createGame();
  placeTower(game, '1', 400, 170);
  const before = { ...game.towers[0] };
  assert.equal(applyEffect(game, 'upgradeTower', 0, { x: 10, y: 400 }), false, '附近没有塔应失败');
  assert.equal(applyEffect(game, 'upgradeTower', 0, { x: 405, y: 172 }), true);
  const t = game.towers[0];
  assert.ok(Math.abs(t.damage - before.damage * 1.5) < 1e-9);
  assert.equal(t.range, before.range + 20);
  assert.equal(t.level, 1);
});

test('applyEffect hasteTowers sets a 5s window and expires', () => {
  const game = createGame();
  assert.equal(applyEffect(game, 'hasteTowers'), true);
  assert.equal(game.buffs.hasteUntil, 5);
  simulate(game, 5.1);
  assert.ok(game.elapsed > game.buffs.hasteUntil, '5 秒后加速应到期');
  assert.equal(applyEffect(game, 'hasteTowers', 3), true);
  assert.ok(Math.abs(game.buffs.hasteUntil - (game.elapsed + 3)) < 1e-9);
});

test('applyEffect nukeEnemies damages every enemy and pays kill rewards', () => {
  const game = createGame();
  startWave(game);
  simulate(game, 4.05); // 等第 1 波全部出生（间隔 1 秒）
  const total = game.enemies.length;
  assert.ok(total >= 2);
  const goldBefore = game.gold;

  const killed1 = applyEffect(game, 'nukeEnemies', 15);
  assert.equal(killed1, 0);
  assert.ok(game.enemies.every((e) => e.hp === enemyConfig(e.configId).hp - 15));

  const killed2 = applyEffect(game, 'nukeEnemies', 15);
  assert.equal(killed2, total);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.gold, goldBefore + total * enemyConfig('grunt').reward);
});

test('completing the last wave with wallHp remaining sets status to won', () => {
  const game = createGame();
  game.wave = game.maxWave;
  game.status = 'running';
  game.spawnQueue = [];
  game.enemies = [];
  updateGame(game, 0.05);
  assert.equal(game.status, 'won');
  assert.ok(game.wallHp > 0);
});

test('UI helpers stay consistent: distanceToPath', () => {
  const game = createGame();
  assert.ok(distanceToPath(game.path, 400, 110) < 1e-6, '路径上的点距离应为 0');
  assert.ok(Math.abs(distanceToPath(game.path, 400, 170) - 60) < 1e-6, '两通道中间的点距离 60');
});