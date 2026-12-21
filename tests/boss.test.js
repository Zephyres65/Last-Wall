import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, updateGame, startWave, placeTower, applyEffect
} from '../src/game.js';
import enemiesData from '../data/enemies.json' with { type: 'json' };
import levelsData from '../data/levels.json' with { type: 'json' };

const enemyConfig = (id) => enemiesData.find((e) => e.id === id);

const EXPECTED = [
  { id: 'boss-ironhorn', hp: 750, speed: 26, reward: 25, leak: 10 },
  { id: 'boss-magma', hp: 900, speed: 21, reward: 30, leak: 12 },
  { id: 'boss-frost', hp: 1050, speed: 24, reward: 35, leak: 15 },
  { id: 'boss-thornroot', hp: 1250, speed: 18, reward: 40, leak: 15 },
  { id: 'boss-void', hp: 1550, speed: 21, reward: 60, leak: 20 }
];

function simulate(game, seconds, dt = 0.05) {
  let left = seconds;
  while (left > 1e-9) {
    const step = Math.min(dt, left);
    updateGame(game, step);
    left -= step;
  }
}

/** 实际对局里 initCardSystem 会把 maxWave 校正成 5；这里手动设定同样条件。 */
function spawnBossFixture(level) {
  const game = createGame(level);
  game.maxWave = 5;
  game.wave = 4;
  startWave(game);
  // Boss 在开波后 1.5 秒入场；模拟到 1.7 秒，然后只留下 Boss 方便单独验证技能。
  simulate(game, 1.7);
  game.spawnQueue = [];
  const boss = game.enemies.find((e) => e.boss);
  assert.ok(boss, `第 ${level + 1} 关第 5 波应已生成 Boss`);
  game.enemies = [boss];
  boss.baseSpeed = 0;
  boss.speed = 0;
  return { game, boss };
}

function place(game, id, x, y) {
  assert.equal(placeTower(game, id, x, y), true, `塔 ${id} 应能建在 (${x},${y})`);
  return game.towers[game.towers.length - 1];
}

test('Boss 数据 / 关卡绑定：五关各有独立 Boss，血量、速度、赏金、漏怪与立绘对应', () => {
  assert.deepEqual(levelsData.map((l) => l.boss), EXPECTED.map((e) => e.id));
  for (const exp of EXPECTED) {
    const cfg = enemyConfig(exp.id);
    assert.ok(cfg, `${exp.id} 配置存在`);
    assert.equal(cfg.boss, true);
    assert.equal(cfg.hp, exp.hp);
    assert.equal(cfg.speed, exp.speed);
    assert.equal(cfg.reward, exp.reward);
    assert.equal(cfg.leakDamage, exp.leak);
    assert.ok(cfg.bossKind);
  }
});

test('每关最后一波压轴追加 Boss：数量 = 本关配置 + 1，Boss 血量不吃逐波 +25% 倍率', () => {
  for (let level = 0; level < 5; level += 1) {
    const game = createGame(level);
    game.maxWave = 5;
    game.wave = 4;
    startWave(game);
    const all = [...game.enemies, ...game.spawnQueue];
    const exp = EXPECTED[level];
    const baseCount = levelsData[level].waves[4].enemies.reduce((sum, g) => sum + g.count, 0);
    assert.equal(all.length, baseCount + 1, `第 ${level + 1} 关第 5 波应追加 1 只 Boss`);
    const entry = game.spawnQueue.find((e) => e.configId === exp.id);
    assert.ok(entry, `第 ${level + 1} 关应排队 ${exp.id}`);
    assert.equal(entry.at, 1.5, 'Boss 在开波后 1.5 秒入场');

    simulate(game, 1.6);
    const boss = game.enemies.find((e) => e.boss);
    assert.ok(boss, 'Boss 应已入场');
    assert.equal(boss.configId, exp.id);
    assert.equal(boss.hp, exp.hp, 'Boss 实际血量取配置值，不乘逐波倍率');
    assert.equal(boss.maxHp, exp.hp);
    assert.equal(boss.speed, exp.speed);
    assert.equal(boss.reward, exp.reward);
    assert.equal(boss.leakDamage, exp.leak);
    assert.equal(boss.elite, false, 'Boss 不是精英怪，不吃精英远程攻击逻辑');
  }
});

test('Boss 特殊抗性：法师 50% 减速抗性、女王免疫减速、巨像免疫灼烧、树王 15% 减伤', () => {
  // 普通 Boss 的减速抗性：冰塔 0.6 的慢速在 50% 抗性下变成 0.8
  const { game, boss } = spawnBossFixture(0);
  game.towers = [];
  game.projectiles = [{
    x: boss.x, y: boss.y, targetX: boss.x, targetY: boss.y,
    damage: 0, speed: 500, kind: 'ice', targetId: boss.id
  }];
  updateGame(game, 0.05);
  assert.ok(Math.abs(boss.slowFactor - 0.8) < 1e-9, 'Boss 的减速幅度应减半（0.6 → 0.8）');

  // 女王免疫减速
  const frostGame = spawnBossFixture(2);
  const frost = frostGame.boss;
  assert.equal(frost.slowImmune, true);
  frostGame.game.towers = [];
  frostGame.game.projectiles = [{
    x: frost.x, y: frost.y, targetX: frost.x, targetY: frost.y,
    damage: 0, speed: 500, kind: 'ice', targetId: frost.id
  }];
  updateGame(frostGame.game, 0.05);
  assert.equal(frost.slowUntil, 0, '霜冠女王应免疫冰冻减速');

  // 巨像免疫灼烧 DoT
  const magmaGame = spawnBossFixture(1);
  const magma = magmaGame.boss;
  assert.equal(magma.burnImmune, true);
  const hpBefore = magma.hp;
  magma.burnUntil = magmaGame.game.elapsed + 10;
  magma.burnDamage = 5;
  magma.burnNextTick = magmaGame.game.elapsed;
  updateGame(magmaGame.game, 0.05);
  assert.equal(magma.hp, hpBefore, '熔核巨像不应受到灼烧伤害');
});

test('铁角督军：破阵重击 1 塔伤、半血激怒 +20% 移速、军团号令令其余敌人 +15% 移速', () => {
  const { game, boss } = spawnBossFixture(0);
  const tower = place(game, '1', 409, 170);
  boss.x = 409;
  boss.y = 230; // 第 2 段路中心
  boss.pathIndex = 2;
  boss.bossCooldowns.hammer = 0;
  updateGame(game, 0.05);
  assert.equal(tower.hp, 4, '破阵重击应造成 1 点塔伤');
  assert.ok(game.bossEffects.some((e) => e.type === 'slam'));

  boss.baseSpeed = 26;
  boss.speed = 26;
  boss.hp = boss.maxHp * 0.5;
  updateGame(game, 0.05);
  assert.equal(boss.bossEnraged, true);
  assert.ok(Math.abs(boss.baseSpeed - 26 * 1.2) < 1e-9, '半血激怒后自身移速 +20%');

  const grunt = {
    id: 'aura-grunt', configId: 'grunt', name: '小兵', x: 200, y: 230,
    hp: 999, maxHp: 999, speed: 45, baseSpeed: 45, pathIndex: 2, progress: 0,
    slowUntil: 0, reward: 0, leakDamage: 1, color: '#facc15'
  };
  game.enemies.push(grunt);
  updateGame(game, 0.05);
  assert.ok(Math.abs(grunt.speed - 45 * 1.15) < 1e-9, '军团号令下其余敌人移速 +15%');
});

test('熔核巨像：熔岩炮击 2 塔伤、半血熔核过载（间隔 3s / 移速 +20%）', () => {
  const { game, boss } = spawnBossFixture(1);
  const tower = place(game, '1', 409, 170);
  boss.x = 409;
  boss.y = 85; // 第一段路
  boss.pathIndex = 0;
  boss.bossCooldowns.shot = 0;
  updateGame(game, 0.05);
  assert.equal(game.enemyProjectiles.length, 1);
  const shot = game.enemyProjectiles[0];
  assert.equal(shot.kind, 'fireball');
  assert.equal(shot.damage, 2);
  assert.equal(shot.speed, 180);
  assert.equal(shot.bossShot, true);
  simulate(game, 1.0);
  assert.equal(tower.hp, 3, '熔岩炮击命中后塔 -2 血');

  game.towers = [];
  boss.baseSpeed = 21;
  boss.hp = boss.maxHp * 0.49;
  updateGame(game, 0.05);
  assert.equal(boss.bossOverdrive, true);
  assert.ok(Math.abs(boss.baseSpeed - 21 * 1.2) < 1e-9, '过载后移速 +20%');
  assert.ok(boss.bossCooldowns.shot <= 3.01, '过载后攻击间隔压到 3 秒');
});

test('霜冠女王：冰封最近 2 塔 2.5 秒（不能攻击，解冻后恢复）+ 霜环 1 塔伤', () => {
  const { game, boss } = spawnBossFixture(2);
  const t1 = place(game, '1', 409, 410);
  const t2 = place(game, '2', 480, 410);
  const t3 = place(game, '1', 551, 410);
  boss.x = 430;
  boss.y = 400;
  boss.pathIndex = 6;
  // 先只测冰封
  boss.bossCooldowns.nova = 0;
  boss.bossCooldowns.ring = 999;
  updateGame(game, 0.05);
  assert.ok(t1.frozenUntil > game.elapsed + 2.4, '最近的塔 1 应被冰封');
  assert.ok(t2.frozenUntil > game.elapsed + 2.4, '最近的塔 2 应被冰封');
  assert.equal(t3.frozenUntil || 0, 0, '第 3 座塔不应被冰封');

  // 冰封中的塔不能攻击
  game.towers = [t1];
  game.projectiles = [];
  t1.cooldown = 0;
  updateGame(game, 0.05);
  assert.equal(game.projectiles.length, 0, '冰封中的塔不能开火');

  // 解冻后恢复攻击（t1 在射程内且与 Boss 处于同一路段）
  t1.frozenUntil = game.elapsed - 0.1;
  t1.cooldown = 0;
  game.projectiles = [];
  const hpBeforeThaw = boss.hp;
  updateGame(game, 0.05);
  assert.ok(boss.hp < hpBeforeThaw, '解冻后塔应恢复攻击并命中 Boss');

  // 霜环：对最近塔造成 1 点塔伤
  game.towers = [t1, t2, t3];
  t1.hp = 5; t2.hp = 5; t3.hp = 5;
  boss.bossCooldowns.nova = 999;
  boss.bossCooldowns.ring = 0;
  updateGame(game, 0.05);
  assert.equal(t1.hp, 4, '霜环应击中最近的塔并造成 1 点伤害');
  assert.ok(game.bossEffects.some((e) => e.type === 'frost-ring'));
});

test('腐沼树王：根须缠绕最近 2 塔 2 秒、每秒回复 8 血、受到伤害 -15%', () => {
  const { game, boss } = spawnBossFixture(3);
  const t1 = place(game, '1', 409, 290);
  const t2 = place(game, '2', 551, 290);
  boss.x = 475;
  boss.y = 400;
  boss.pathIndex = 2;
  boss.bossCooldowns.root = 0;
  updateGame(game, 0.05);
  assert.ok(t1.rootedUntil > game.elapsed + 1.9, '最近的塔 1 应被根须定身');
  assert.ok(t2.rootedUntil > game.elapsed + 1.9, '最近的塔 2 应被定身');

  game.towers = [];
  boss.x = 4000;
  boss.baseSpeed = 0;
  boss.hp = 500;
  boss.maxHp = 1250;
  simulate(game, 1.0);
  assert.ok(Math.abs(boss.hp - 508) < 0.01, '1 秒应回复 8 点生命');
  applyEffect(game, 'nukeEnemies', 100);
  assert.ok(Math.abs(boss.hp - 423) < 0.01, '100 点原始伤害经 -15% 护甲后应只掉 85 血');
});

test('虚空君王：虚空弹 2 塔伤；66% 召 1 弓卫 + 1 火卫并提速；33% 进入终相并清空减速', () => {
  const { game, boss } = spawnBossFixture(4);
  const tower = place(game, '1', 409, 290);
  boss.x = 500;
  boss.y = 410;
  boss.pathIndex = 2;
  boss.bossCooldowns.shot = 0;
  updateGame(game, 0.05);
  assert.equal(game.enemyProjectiles.length, 1);
  const shot = game.enemyProjectiles[0];
  assert.equal(shot.damage, 2);
  assert.equal(shot.speed, 220);
  assert.equal(shot.bossShot, true);
  simulate(game, 0.9);
  assert.equal(tower.hp, 3, '虚空弹命中后塔 -2 血');

  // 66%：第二相
  const phaseFixture = spawnBossFixture(4);
  const pg = phaseFixture.game;
  const pb = phaseFixture.boss;
  pg.towers = [];
  pg.projectiles = [];
  pg.enemyProjectiles = [];
  pb.x = 500;
  pb.y = 410;
  pb.pathIndex = 2;
  pb.baseSpeed = 21;
  pb.speed = 21;
  pb.hp = pb.maxHp * 0.66;
  pb.slowUntil = pg.elapsed + 10;
  pb.slowFactor = 0.8;
  updateGame(pg, 0.05);
  assert.equal(pb.bossPhase, 2);
  assert.equal(pb.slowUntil, 0, '阶段转换应清空减速');
  assert.ok(Math.abs(pb.baseSpeed - 21 * 1.15) < 1e-9, '第二相移速 +15%');
  const queuedIds = pg.spawnQueue.map((e) => e.configId).sort();
  assert.deepEqual(queuedIds, ['elite-archer', 'elite-firebomber']);
  simulate(pg, 1.8);
  const guards = pg.enemies.filter((e) => !e.boss).map((e) => e.configId).sort();
  assert.deepEqual(guards, ['elite-archer', 'elite-firebomber'], '第二相应召唤 1 弓卫 + 1 火卫');

  // 33%：第三相
  pb.hp = pb.maxHp * 0.33;
  pb.slowUntil = pg.elapsed + 10;
  pb.slowFactor = 0.8;
  pb.bossCooldowns.shot = 6;
  updateGame(pg, 0.05);
  assert.equal(pb.bossPhase, 3);
  assert.equal(pb.slowUntil, 0, '第三相也应清空减速');
  assert.ok(Math.abs(pb.baseSpeed - 21 * 1.15 * 1.15) < 1e-9, '第三相移速再 +15%');
  assert.ok(pb.bossCooldowns.shot <= 4, '终焉后虚空弹间隔应压到 4 秒');
});
