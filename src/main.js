import { createGame, updateGame, startWave } from './game.js';
import { initCardSystem } from './cards.js';
import { initRenderer, render } from './render.js';

// A 负责：在这里把战斗、卡牌、渲染三个模块接起来。
const game = createGame();
const cards = initCardSystem(game);
const renderer = initRenderer(document.querySelector('#battlefield'));

document.querySelector('#next-wave').addEventListener('click', () => {
  startWave(game);
});

let lastTime = 0;
function loop(timestamp) {
  const dt = (timestamp - lastTime) / 1000;
  lastTime = timestamp;
  updateGame(game, dt);
  render(renderer, game, cards);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

console.log('[最后一道墙] 项目骨架已就绪，等待各模块实现。');
