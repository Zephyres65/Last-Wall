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
  distanceToPath,
  setLevel,
  LEVELS,
  waveHpMultiplier
} from '../src/game.js';
import wavesData from '../data/waves.json' with { type: 'json' };
import enemiesData from '../data/enemies.json' with { type: 'json' };
import towersData from '../data/towers.json' with { type: 'json' };
import levelsData from '../data/levels.json' with { type: 'json' };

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
  // 第 1 波按新规则没有精英，只有 5 只小兵，每只漏怪扣 1 点城防。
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

test('applyEffect upgradeTower boosts nearest tower: damage×1.5, range+20, and restores tower HP to full', () => {
  const game = createGame();
  placeTower(game, '1', 400, 170);
  const before = { ...game.towers[0] };
  assert.equal(applyEffect(game, 'upgradeTower', 0, { x: 10, y: 400 }), false, '附近没有塔应失败');
  // 先把塔打残，升级后血量应回满
  game.towers[0].hp = 2;
  assert.equal(applyEffect(game, 'upgradeTower', 0, { x: 405, y: 172 }), true);
  const t = game.towers[0];
  assert.ok(Math.abs(t.damage - before.damage * 1.5) < 1e-9);
  assert.equal(t.range, before.range + 20);
  assert.equal(t.level, 1);
  assert.equal(t.maxHp, 7, '升级后血量上限 +2（5 → 7）');
  assert.equal(t.hp, 7, '升级后血量回满到新上限');
});

test('each tower heals 2 HP at wave end without exceeding its max HP', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true);
  const tower = game.towers[0];
  tower.hp = 1; // 残血
  startWave(game);
  let guard = 0;
  while ((game.enemies.length > 0 || game.spawnQueue.length > 0) && guard < 6000) {
    updateGame(game, 0.05);
    guard += 1;
  }
  assert.ok(guard < 6000, '第 1 波应能清空');
  assert.equal(tower.hp, 3, '波末回复 2 点：1 → 3');
  assert.equal(tower.maxHp, 5, '回血不改变上限');

  // 满血塔在波末不会被治到超过上限
  const g2 = createGame();
  placeTower(g2, '1', 400, 170);
  const t2 = g2.towers[0];
  t2.hp = 4;
  startWave(g2);
  guard = 0;
  while ((g2.enemies.length > 0 || g2.spawnQueue.length > 0) && guard < 6000) {
    updateGame(g2, 0.05);
    guard += 1;
  }
  assert.equal(t2.hp, 5, '4 + 2 但封顶到上限 5');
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

/* ---------------- 2.1：精英怪远程攻击 + 塔血量 5 ---------------- */

const eliteTemplate = {
  configId: 'grunt', name: '小兵', hp: 99999, maxHp: 99999, speed: 45, baseSpeed: 45,
  progress: 1000, slowUntil: 0, reward: 1, leakDamage: 1, color: '#facc15',
  elite: true, attackDamage: 1, attackCooldown: 0
};

test('each level uses its own 5-wave spawn plan from levels.json', () => {
  // 每关的波次编成互相独立，不再叠加全局精英追加规则
  for (let level = 0; level < 5; level += 1) {
    const ownWaves = levelsData[level].waves;
    assert.equal(ownWaves.length, 5, `第 ${level + 1} 关应有 5 波`);
    for (let w = 1; w <= 5; w += 1) {
      const game = createGame(level);
      game.wave = w - 1;
      startWave(game);
      const all = [...game.enemies, ...game.spawnQueue];
      const expected = ownWaves[w - 1].enemies.reduce((sum, g) => sum + g.count, 0);
      assert.equal(all.length, expected, `第 ${level + 1} 关第 ${w} 波数量应等于本关配置`);
      const elites = all.filter((e) => String(e.configId || '').startsWith('elite-'));
      const expectElites = ownWaves[w - 1].enemies
        .filter((g) => String(g.id).startsWith('elite-'))
        .reduce((sum, g) => sum + g.count, 0);
      assert.equal(elites.length, expectElites, `第 ${level + 1} 关第 ${w} 波精英数应等于本关配置`);
      assert.ok(all.every((e) => !e.elite || String(e.configId).startsWith('elite-')),
        '只有精英配置才会带上 elite 标记');
      for (const e of game.enemies.filter((x) => x.elite)) {
        assert.ok(e.attackRange > 0);
        assert.ok(e.attackShotKind === 'enemy-arrow' || e.attackShotKind === 'fireball');
      }
    }
  }
});

test('difficulty rises gently across levels and elite stats come from their own config', () => {
  const totals = [];
  for (let level = 0; level < 5; level += 1) {
    let total = 0;
    let brute = 0;
    let elite = 0;
    for (let w = 1; w <= 5; w += 1) {
      const game = createGame(level);
      game.wave = w - 1;
      startWave(game);
      const all = [...game.enemies, ...game.spawnQueue];
      total += all.length;
      brute += all.filter((e) => e.configId === 'brute').length;
      elite += all.filter((e) => String(e.configId).startsWith('elite-')).length;
    }
    totals.push({ total, brute, elite });
  }
  assert.deepEqual(totals.map((t) => t.total), [40, 45, 49, 57, 65], '每关总怪数逐关温和递增');
  assert.deepEqual(totals.map((t) => t.elite), [0, 3, 4, 5, 7], '精英数逐关递增');
  assert.deepEqual(totals.map((t) => t.brute), [0, 0, 2, 4, 6], '重甲兵从第 3 关登场并逐关增加');
  for (let i = 1; i < totals.length; i += 1) {
    assert.ok(totals[i].total > totals[i - 1].total, '后一关总怪数必须高于前一关');
  }

  // 精英用自己配置的血量/速度/赏金生成，并支持 delay 延后出生
  const g = createGame(1);
  g.wave = 1;
  startWave(g);
  simulate(g, 0.7);
  const spawned = g.enemies.find((e) => e.configId === 'elite-archer');
  assert.ok(spawned, '精英弓手应在 delay 0.6s 后出生');
  assert.equal(spawned.hp, enemyConfig('elite-archer').hp);
  assert.equal(spawned.speed, enemyConfig('elite-archer').speed);
  assert.equal(spawned.reward, enemyConfig('elite-archer').reward);
  assert.equal(spawned.eliteKind, 'archer');
  assert.equal(spawned.elite, true);
});

test('placed towers start with 5 HP and display fields', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true);
  const tower = game.towers[0];
  assert.equal(tower.hp, 5);
  assert.equal(tower.maxHp, 5);
});

test('elite archer only shoots a tower inside attack range and its arrow removes 1 tower HP', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true);
  const tower = game.towers[0];
  game.status = 'running';
  game.wave = 2;
  game.elapsed = 100;
  game.spawnQueue = [];
  game.enemies = [{
    ...eliteTemplate, id: 'elite-test', x: 400, y: 230, pathIndex: 2,
    eliteKind: 'archer', attackRange: 110, attackInterval: 1.9, eliteColor: '#fde68a'
  }];
  updateGame(game, 0.05);
  assert.equal(game.enemyProjectiles.length, 1, '射程内应射出一箭');
  const shot = game.enemyProjectiles[0];
  assert.equal(shot.kind, 'enemy-arrow');
  assert.equal(shot.targetType, 'tower');
  assert.equal(shot.targetId, tower.id);
  simulate(game, 0.5);
  assert.equal(tower.hp, 4, '命中后塔掉 1 点血（5→4）');
});

test('elite firebomber throws a small fireball; outside attack range it holds fire', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true);
  game.status = 'running';
  game.wave = 3;
  game.elapsed = 100;
  game.spawnQueue = [];
  game.enemies = [{
    ...eliteTemplate, id: 'fire-test', x: 430, y: 230, pathIndex: 2,
    eliteKind: 'firebomber', attackRange: 92, attackInterval: 2.3, eliteColor: '#fb923c'
  }];
  updateGame(game, 0.05);
  assert.equal(game.enemyProjectiles.length, 1);
  assert.equal(game.enemyProjectiles[0].kind, 'fireball');
  assert.equal(game.enemyProjectiles[0].targetType, 'tower');

  const far = createGame();
  assert.equal(placeTower(far, '1', 400, 170), true);
  far.status = 'running';
  far.wave = 3;
  far.elapsed = 100;
  far.spawnQueue = [];
  far.enemies = [{
    ...eliteTemplate, id: 'far-test', x: 700, y: 110, pathIndex: 0,
    eliteKind: 'archer', attackRange: 110, attackInterval: 1.9, eliteColor: '#fde68a'
  }];
  updateGame(far, 0.05);
  assert.equal(far.enemyProjectiles.length, 0, '离塔超过程序设定范围时不能开火');
});

test('an elite archer in range of the wall shoots it even when no tower is nearby', () => {
  const game = createGame();
  game.status = 'running';
  game.wave = 2;
  game.elapsed = 100;
  game.spawnQueue = [];
  game.enemies = [{
    ...eliteTemplate, id: 'wall-test', x: 200, y: 350, pathIndex: 4,
    eliteKind: 'archer', attackRange: 110, attackInterval: 1.9, eliteColor: '#fde68a'
  }];
  updateGame(game, 0.05);
  assert.equal(game.enemyProjectiles.length, 1);
  assert.equal(game.enemyProjectiles[0].targetType, 'wall');
  const before = game.wallHp;
  simulate(game, 0.5);
  assert.ok(game.wallHp < before, '箭飞到城墙后应扣城防');
});

test('a tower loses 5 HP to elite arrows and is removed once destroyed', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true);
  game.status = 'running';
  game.wave = 5;
  game.elapsed = 100;
  game.spawnQueue = [];
  game.enemies = [{
    ...eliteTemplate, id: 'destroy-test', x: 400, y: 230, pathIndex: 2,
    speed: 0, baseSpeed: 0, hp: 999999, maxHp: 999999, reward: 50,
    eliteKind: 'archer', attackRange: 110, attackInterval: 1.9, eliteColor: '#fde68a'
  }];
  simulate(game, 10);
  assert.equal(game.towers.length, 0, '5 点血被打完后塔应被移除');
});

test('at most 6 towers can stand at once; a freed slot can be reused and the 34px gap still applies', () => {
  const game = createGame();
  game.maxTowers = 6; // 单独验证上限逻辑时用固定 6，避免受关卡配置影响
  const slots = [[196, 170], [267, 170], [338, 170], [409, 170], [480, 170], [551, 170], [622, 170]];
  for (let i = 0; i < 6; i += 1) {
    assert.equal(placeTower(game, '1', slots[i][0], slots[i][1]), true, `第 ${i + 1} 座应建造成功`);
  }
  assert.equal(game.towers.length, 6);
  assert.equal(placeTower(game, '1', slots[6][0], slots[6][1]), false, '第 7 座应被 6 座上限拒绝');
  assert.equal(game.towers.length, 6);

  // 距离约束不变：即使有空位，离已有塔 <34px 依然不能建
  game.towers.splice(0, 1);
  assert.equal(game.towers.length, 5);
  assert.equal(placeTower(game, '1', 277, 170), false, '离已有塔 10px 仍不能建');
  assert.equal(placeTower(game, '1', 196, 170), true, '腾出位置后可以补建');
  assert.equal(game.towers.length, 6);
});

/* ---------------- 2.2：扇形射界（机枪、喷火器）与单体目标约束 ---------------- */

test('machinegun only fires inside its 120-degree arc, and its aim sweeps in a 240-degree sector', () => {
  const game = createGame();
  assert.equal(placeTower(game, '4', 400, 170), true);
  const tower = game.towers[0];
  assert.equal(tower.rotationMode, 'sweep');
  assert.equal(tower.attackArcDeg, 120);
  assert.equal(tower.sweepArcDeg, 240);
  const base = {
    configId: 'grunt', name: '小兵', hp: 99999, maxHp: 99999,
    speed: 0, baseSpeed: 0, pathIndex: 2, progress: 10, slowUntil: 0,
    reward: 1, leakDamage: 1, color: '#facc15'
  };
  game.status = 'running';
  game.wave = 2;
  game.elapsed = 100;
  game.spawnQueue = [];
  // 塔在 400,170；敌人在正下方 90° 方向（距 60，射程 130 内），但当前 aim=0°，在 ±60° 外。
  game.enemies = [{ ...base, id: 'arc-test', x: 400, y: 230 }];
  updateGame(game, 0.05);
  assert.equal(game.projectiles.length, 0, '当前朝向扇形之外不应开火');

  // 手动把炮管扫到 90° 后，正下方的敌人进入 120° 扇面 → 立刻开火。
  tower.aimAngleDeg = 90;
  updateGame(game, 0.01); // hitscan 速度 1200 很快，用短 dt 才能看到飞行中的弹
  assert.equal(game.projectiles.length, 1, '90° 方向应在扇面内');
  assert.equal(game.projectiles[0].targetId, 'arc-test');

  // 扫射推进与掉头：90°/s，240° 区间（−120°..120°）。
  const sweepGame = createGame();
  assert.equal(placeTower(sweepGame, '4', 400, 170), true);
  const s = sweepGame.towers[0];
  const startAim = s.aimAngleDeg;
  updateGame(sweepGame, 0.05);
  assert.ok(Math.abs(s.aimAngleDeg - (startAim + 4.5)) < 1e-6, '每帧按 90°/s 扫');
  s.aimAngleDeg = 118;
  s.aimDir = 1;
  updateGame(sweepGame, 0.05);
  assert.equal(s.aimAngleDeg, 120, '到上界应停在 120°');
  assert.equal(s.aimDir, -1, '到上界后反向');
});

test('flamethrower hits enemies inside its 60-degree cone only, not a full circle around impact', () => {
  const game = createGame();
  assert.equal(placeTower(game, '6', 400, 170), true);
  const tower = game.towers[0];
  assert.equal(tower.kind, 'cone');
  assert.equal(tower.attackArcDeg, 60);
  tower.fireRate = 0.01; // 只打一发，便于检查扇形一次命中的范围

  const base = {
    configId: 'grunt', name: '小兵', hp: 99999, maxHp: 99999,
    speed: 0, baseSpeed: 0, pathIndex: 2, slowUntil: 0,
    reward: 1, leakDamage: 1, color: '#facc15'
  };
  game.status = 'running';
  game.wave = 2;
  game.elapsed = 100;
  game.spawnQueue = [];
  game.enemies = [
    { ...base, id: 'cone-primary', x: 400, y: 230, progress: 900 }, // 正下方，塔的主目标
    { ...base, id: 'cone-inside', x: 420, y: 230, progress: 100 }, // 距主目标方向 ~18°，扇内
    { ...base, id: 'cone-outside', x: 460, y: 190, progress: 50 } // 距主目标方向 ~72°，扇外（仍在射程内）
  ];
  updateGame(game, 0.05);
  assert.equal(game.projectiles.length, 1);
  assert.equal(game.projectiles[0].kind, 'cone');
  simulate(game, 0.5);
  const hp = (id) => game.enemies.find((e) => e.id === id).hp;
  assert.equal(hp('cone-primary'), 99995, '主目标（扇面中轴）受伤');
  assert.equal(hp('cone-inside'), 99995, '60° 扇面内的敌人受伤');
  assert.equal(hp('cone-outside'), 99999, '扇面外、但在圆形射程内的敌人不能受伤');
});

test('an elite attack targets only one tower per shot, even when several towers are in range', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true);
  assert.equal(placeTower(game, '1', 480, 170), true);
  const [nearTower, farTower] = game.towers;
  game.status = 'running';
  game.wave = 2;
  game.elapsed = 100;
  game.spawnQueue = [];
  game.enemies = [{
    ...eliteTemplate, id: 'one-target-test', x: 430, y: 230, pathIndex: 2,
    speed: 0, baseSpeed: 0, eliteKind: 'archer', attackRange: 110, attackInterval: 2,
    attackDamage: 1, eliteColor: '#fde68a'
  }];
  updateGame(game, 0.05);
  assert.equal(game.enemyProjectiles.length, 1);
  assert.equal(game.enemyProjectiles[0].targetId, nearTower.id, '只锁定最近的一只塔');
  simulate(game, 0.5);
  assert.equal(nearTower.hp, 4, '被瞄准的塔掉 1 血');
  assert.equal(farTower.hp, 5, '射程内另一只塔不受伤（攻击不溅射塔）');
});

test('UI helpers stay consistent: distanceToPath', () => {
  const game = createGame();
  assert.ok(distanceToPath(game.path, 400, 110) < 1e-6, '路径上的点距离应为 0');
  assert.ok(Math.abs(distanceToPath(game.path, 400, 170) - 60) < 1e-6, '两通道中间的点距离 60');
});

/* ---------------- C7 五关 + A1 逐波加血 + B5 临近道路索敌 ---------------- */

test('C7: 五关配置齐全，每关有独立路线与环境主题', () => {
  assert.equal(LEVELS.length, 5, '共 5 关');
  for (const lv of LEVELS) {
    assert.ok(lv.name && typeof lv.name === 'string', '每关有名字');
    assert.ok(Array.isArray(lv.path) && lv.path.length >= 4, `${lv.name} 路线至少 4 个点`);
    assert.ok(lv.theme && lv.theme.skyTop && lv.theme.ground, `${lv.name} 有环境主题配色`);
    for (const p of lv.path) {
      assert.ok(p.x >= 0 && p.x <= 800 && p.y >= 0 && p.y <= 480, `${lv.name} 路径点越界`);
    }
  }
  const routes = new Set(LEVELS.map((lv) => JSON.stringify(lv.path)));
  assert.equal(routes.size, 5, '五关路线互不相同');
});

test('每关按可用塔位数配置塔位上限，切关后同步到 GameState', () => {
  const caps = [12, 12, 10, 9, 9];
  LEVELS.forEach((lv, i) => assert.equal(lv.maxTowers, caps[i], `${lv.name} 塔位上限应为 ${caps[i]}`));
  const g = createGame();
  assert.equal(g.maxTowers, caps[0], '创建游戏时带上第 1 关上限');
  assert.equal(setLevel(g, 2), true);
  assert.equal(g.maxTowers, caps[2], '切到第 3 关后上限随关卡更新');
  g.towers = Array.from({ length: caps[2] }, (_, i) => ({ x: 400 + i * 8, y: 20 }));
  assert.equal(placeTower(g, '1', 400, 120), false, '达到本关上限后不能再建塔');
  assert.equal(setLevel(g, 4), true);
  assert.equal(g.maxTowers, caps[4], '切到第 5 关后上限为 9');
});

test('第 3 关使用重新设计的 10 个塔位（4+3+3 三段空带），均可建造且切关同步', () => {
  const level = LEVELS[2];
  assert.equal(level.maxTowers, 10);
  assert.equal(level.buildSlots.length, 10);
  assert.equal(new Set(level.buildSlots.map((p) => `${p.x},${p.y}`)).size, 10, '塔位不重复');

  const game = createGame(2);
  assert.equal(game.buildSlots.length, 10, 'GameState 应带上第 3 关自定义塔位');
  level.buildSlots.forEach((slot, i) => {
    assert.ok(slot.x >= 18 && slot.x <= 782 && slot.y >= 18 && slot.y <= 462, `塔位 ${i + 1} 应在画布内`);
    const clearance = distanceToPath(level.path, slot.x, slot.y);
    assert.ok(clearance >= 40, `塔位 ${i + 1} 离路径至少 40px`);
    assert.ok(clearance <= 120, `塔位 ${i + 1} 应能覆盖道路`);
    assert.equal(placeTower(game, '1', slot.x, slot.y), true, `第 ${i + 1} 个自定义塔位应能建塔`);
  });
  assert.equal(game.towers.length, 10, '10 个塔位可以全部建满');

  const g = createGame();
  assert.equal(g.buildSlots, null, '第 1 关继续使用默认网格');
  assert.equal(setLevel(g, 2), true);
  assert.deepEqual(g.buildSlots, level.buildSlots, '切到第 3 关后同步自定义塔位');
  assert.equal(setLevel(g, 0), true);
  assert.equal(g.buildSlots, null, '切回第 1 关恢复默认网格');
});

test('第 4、5 关使用重新设计的 12 个候选塔位（三段空带），塔上限仍为 9', () => {
  for (const levelIndex of [3, 4]) {
    const level = LEVELS[levelIndex];
    assert.equal(level.maxTowers, 9, `第 ${levelIndex + 1} 关塔上限仍为 9`);
    assert.equal(level.buildSlots.length, 12, `第 ${levelIndex + 1} 关应有 12 个候选塔位`);
    assert.equal(new Set(level.buildSlots.map((p) => `${p.x},${p.y}`)).size, 12, '塔位不重复');
    const game = createGame(levelIndex);
    assert.deepEqual(game.buildSlots, level.buildSlots);
    level.buildSlots.forEach((slot, i) => {
      assert.ok(slot.x >= 18 && slot.x <= 782 && slot.y >= 18 && slot.y <= 462, `塔位 ${i + 1} 应在画布内`);
      const clearance = distanceToPath(level.path, slot.x, slot.y);
      assert.ok(clearance >= 40, `第 ${levelIndex + 1} 关塔位 ${i + 1} 离路径至少 40px`);
      assert.ok(clearance <= 120, `第 ${levelIndex + 1} 关塔位 ${i + 1} 应能覆盖道路`);
      for (let j = 0; j < i; j += 1) {
        const other = level.buildSlots[j];
        assert.ok(Math.hypot(slot.x - other.x, slot.y - other.y) >= 34, '塔位间距至少 34px');
      }
    });
    // 第 4/5 关：12 个候选位里放前 9 个应全部成功；第 10 个受塔上限 9 被拒。
    for (let i = 0; i < 9; i += 1) {
      const slot = level.buildSlots[i];
      assert.equal(placeTower(game, '1', slot.x, slot.y), true, `第 ${levelIndex + 1} 关塔位 ${i + 1} 应能建造`);
    }
    assert.equal(game.towers.length, 9);
    const extra = level.buildSlots[9];
    assert.equal(placeTower(game, '1', extra.x, extra.y), false, '达到塔上限 9 后第 10 座应被拒绝');
  }
});

test('C7: createGame 支持指定关卡，setLevel 切换路线并重置战场', () => {
  const g3 = createGame(2); // 第 3 关
  assert.equal(g3.levelIndex, 2);
  assert.equal(g3.levelName, LEVELS[2].name);
  assert.deepEqual(g3.path.map((p) => p.x), LEVELS[2].path.map((p) => p.x));
  assert.equal(createGame().levelIndex, 0, '默认第 1 关');

  const g = createGame();
  placeTower(g, '1', 400, 170);
  assert.equal(g.towers.length, 1);
  assert.equal(setLevel(g, 1), true);
  assert.equal(g.levelIndex, 1);
  assert.equal(g.wave, 0);
  assert.equal(g.towers.length, 0, '切关后战场重置');
  assert.equal(setLevel(g, 99), false, '越界关卡切换失败');
});

test('A1: 敌人血量逐波递增（第1波为配置值，第3波起增强）', () => {
  assert.equal(waveHpMultiplier(1), 1);
  assert.equal(waveHpMultiplier(2), 1);
  assert.ok(waveHpMultiplier(3) > waveHpMultiplier(2), '第3波起血量增强');
  assert.ok(waveHpMultiplier(5) > waveHpMultiplier(3), '越往后越血厚');
  const base = enemyConfig('grunt').hp;
  const g1 = createGame(); g1.wave = 1; startWave(g1);
  assert.equal(g1.enemies[0].hp, base, '第1波血量等于配置值');
  const g5 = createGame(); g5.wave = 4; startWave(g5); // 进入第5波
  assert.ok(g5.enemies[0].hp > base, '第5波小兵血量高于第1波');
});

test('B5: 塔只攻击临近道路上的小怪，隔着远路的敌人不被索敌', () => {
  const game = createGame();
  assert.equal(placeTower(game, '1', 400, 170), true); // 塔在第1、2通道之间的空带
  game.status = 'running';
  game.wave = 2;
  game.elapsed = 100;
  game.spawnQueue = [];
  const base = {
    configId: 'grunt', name: '小兵', hp: 99999, maxHp: 99999,
    speed: 0, baseSpeed: 0, progress: 500, slowUntil: 0,
    reward: 1, leakDamage: 1, color: '#facc15'
  };
  // 近路敌人（y=230 段，塔下方 60px）与远路敌人（y=350 段，塔下方 180px）都在射程附近但分属不同路段
  game.enemies = [
    { ...base, id: 'near-road', x: 400, y: 230, pathIndex: 2 },
    { ...base, id: 'far-road', x: 400, y: 350, pathIndex: 4, range: 999 }
  ];
  game.towers[0].range = 250; // 射程足够覆盖两条路，排除射程因素
  updateGame(game, 0.05);
  assert.ok(game.projectiles.length >= 1, '至少应向近路敌人开火');
  const targets = game.projectiles.map((p) => p.targetId);
  assert.ok(targets.includes('near-road'), '近路敌人应被索敌');
  assert.ok(!targets.includes('far-road'), '远路敌人不应被索敌');
});

test('C7: 五关依次推进——每关通关后 setLevel 进入下一关，最后一关停在 won', () => {
  let level = 0;
  const visited = [];
  while (level < LEVELS.length) {
    const g = createGame(level);
    visited.push(g.levelName);
    // 直接把波次推到最后一波并清空敌人，模拟通关
    g.wave = g.maxWave;
    g.spawnQueue = [];
    g.enemies = [];
    g.status = 'running';
    updateGame(g, 0.05);
    assert.equal(g.status, 'won', `${g.levelName} 通关应为 won`);
    if (level < LEVELS.length - 1) {
      assert.equal(setLevel(g, level + 1), true);
      assert.equal(g.status, 'ready');
      level += 1;
    } else {
      break;
    }
  }
  assert.equal(visited.length, 5, '依次经过 5 关');
  assert.equal(new Set(visited).size, 5, '五关名字各不相同');
});

test('喷火器高频命中时灼烧仍能结算：重复命中只续时长，不重置下一跳时间', () => {
  const game = createGame();
  assert.equal(placeTower(game, '6', 400, 170), true);
  const base = {
    configId: 'grunt', name: '小兵', hp: 99999, maxHp: 99999,
    speed: 0, baseSpeed: 0, pathIndex: 2, progress: 900, slowUntil: 0,
    reward: 1, leakDamage: 1, color: '#facc15'
  };
  game.status = 'running';
  game.wave = 2;
  game.elapsed = 100;
  game.spawnQueue = [];
  game.projectiles = [];
  game.enemies = [{ ...base, id: 'burn-target', x: 400, y: 230 }];

  // 真实攻速（每秒 6 发）持续命中 3 秒
  simulate(game, 3);
  const target = game.enemies.find((e) => e.id === 'burn-target');
  assert.ok(target.burnUntil > game.elapsed, '灼烧应仍在进行');

  // 撤掉塔并等在途投射物结算完，此后掉血只能来自灼烧
  game.towers = [];
  simulate(game, 0.5);
  const hpAfterDirectDamage = target.hp;
  simulate(game, 1.5);
  assert.ok(hpAfterDirectDamage - target.hp >= 3,
    '撤塔后灼烧应继续跳伤害，说明高频命中没有把 tick 无限推后');
});
