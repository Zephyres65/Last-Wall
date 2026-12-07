// D 负责：渲染与界面。Canvas 画战场，DOM 画手牌和 HUD。

export function initRenderer(canvas) {
  return { canvas, ctx: canvas.getContext('2d') };
}

export function render(renderer, game, cards) {
  const { ctx, canvas } = renderer;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // TODO: 画路径、城墙、塔、敌人、子弹、血条、特效
  // TODO: 更新 #wall-hp / #wave-info / #energy-info
  // TODO: 根据 cards.hand 渲染手牌，绑定拖拽出牌事件
}
