import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startWave } from '../src/game.js';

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
