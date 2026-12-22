import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLEARED_KEY, INTRO_KEY, normalizeCleared, loadCleared, saveCleared,
  addCleared, firstUncleared, loadIntroSeen, saveIntroSeen
} from '../src/progress.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    dump() { return Object.fromEntries(data); }
  };
}

test('通关进度整理：去重、排序、过滤越界/非法值', () => {
  assert.deepEqual(normalizeCleared([4, 0, 0, 2, 9, -1, 'x', null, '3'], 5), [0, 2, 3, 4]);
  assert.deepEqual(normalizeCleared(null, 5), []);
  assert.deepEqual(normalizeCleared('[1,2]', 5), []);
  assert.deepEqual(normalizeCleared([0, 1], 5), [0, 1]);
});

test('通关进度读写：localStorage 坏数据/缺失时回退为空数组', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadCleared(5, storage), []);
  assert.deepEqual(saveCleared([3, 1, 1, 9], 5, storage), [1, 3]);
  assert.deepEqual(loadCleared(5, storage), [1, 3]);
  storage.setItem(CLEARED_KEY, '{bad json');
  assert.deepEqual(loadCleared(5, storage), []);
  assert.deepEqual(loadCleared(5, null), []);
});

test('addCleared 记录通关不重复；firstUncleared 找到当前进度', () => {
  let cleared = [];
  cleared = addCleared(cleared, 0, 5);
  assert.deepEqual(cleared, [0]);
  assert.equal(firstUncleared(cleared, 5), 1);
  cleared = addCleared(cleared, 0, 5);
  assert.deepEqual(cleared, [0], '同一关重复通关不重复记录');
  cleared = addCleared(cleared, 2, 5);
  assert.deepEqual(cleared, [0, 2], '允许非连续进度也按升序保存');
  assert.equal(firstUncleared(cleared, 5), 1);
  assert.equal(firstUncleared([0, 1, 2, 3, 4], 5), -1, '全部通关返回 -1');
  assert.deepEqual(addCleared([], 99, 5), []);
});

test('首次说明标记：默认未看，写入后可跨次读取', () => {
  const storage = memoryStorage();
  assert.equal(loadIntroSeen(storage), false);
  assert.equal(saveIntroSeen(true, storage), true);
  assert.equal(loadIntroSeen(storage), true);
  assert.equal(storage.getItem(INTRO_KEY), '1');
});

test('localStorage 抛异常时读写不崩溃（隐私模式/配额满）', () => {
  const broken = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); }
  };
  assert.deepEqual(loadCleared(5, broken), []);
  assert.deepEqual(saveCleared([1], 5, broken), [1]);
  assert.equal(loadIntroSeen(broken), false);
  assert.equal(saveIntroSeen(true, broken), true);
  assert.deepEqual(loadCleared(5, null), []);
  assert.equal(loadIntroSeen(null), false);
});
