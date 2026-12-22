// 通关进度 / 首次说明标记的本地存档。
// 只负责读写和整理数据，不碰 DOM 与游戏状态；localStorage 不可用时静默降级。

export const CLEARED_KEY = 'lastwall:cleared';
export const INTRO_KEY = 'lastwall:seen-intro';

function defaultStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch (err) {
    /* 隐私模式 / 受限环境 */
  }
  return null;
}

/** 去掉重复、越界和非法值，返回升序的已通关关卡下标数组。 */
export function normalizeCleared(raw, total = 5) {
  const list = Array.isArray(raw) ? raw : [];
  const limit = Number.isFinite(Number(total)) && Number(total) > 0 ? Math.floor(Number(total)) : 5;
  const set = new Set();
  for (const item of list) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 0 && n < limit) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

export function loadCleared(total = 5, storage = defaultStorage()) {
  if (!storage) return [];
  try {
    return normalizeCleared(JSON.parse(storage.getItem(CLEARED_KEY) || '[]'), total);
  } catch (err) {
    return [];
  }
}

export function saveCleared(cleared, total = 5, storage = defaultStorage()) {
  const clean = normalizeCleared(cleared, total);
  if (storage) {
    try {
      storage.setItem(CLEARED_KEY, JSON.stringify(clean));
    } catch (err) {
      /* 存不了就只保留内存里的进度 */
    }
  }
  return clean;
}

/** 记录一关通关；返回新的升序数组（不修改传入数组）。 */
export function addCleared(cleared, levelIndex, total = 5) {
  const n = Number(levelIndex);
  if (!Number.isInteger(n) || n < 0 || n >= total) return normalizeCleared(cleared, total);
  return normalizeCleared([...normalizeCleared(cleared, total), n], total);
}

/** 下一关（第一个尚未通关的关卡）；全部通关返回 -1。 */
export function firstUncleared(cleared, total = 5) {
  const set = new Set(normalizeCleared(cleared, total));
  for (let i = 0; i < total; i += 1) {
    if (!set.has(i)) return i;
  }
  return -1;
}

export function loadIntroSeen(storage = defaultStorage()) {
  if (!storage) return false;
  try {
    return storage.getItem(INTRO_KEY) === '1';
  } catch (err) {
    return false;
  }
}

export function saveIntroSeen(seen = true, storage = defaultStorage()) {
  if (!storage) return Boolean(seen);
  try {
    storage.setItem(INTRO_KEY, seen ? '1' : '0');
  } catch (err) {
    /* ignore */
  }
  return Boolean(seen);
}
