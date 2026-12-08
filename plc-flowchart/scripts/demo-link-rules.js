/* ============================================================
 * demo-link-rules.js —— 连线四规则「错法 vs 改法」对照图
 *
 * 对应客户在流程图上标红的三处问题：
 *   ① 箭头流转处没有执行条件          → 规则⑥ 箭头必带条件
 *   ② 回流箭头指到菱形（条件判断窗口）  → 规则⑧ 回流必须汇入上游流转线
 *   ③ 底部“存在断线”                  → 规则⑨ 线头必须搭上，总线必须贯通
 * 另附：④ 条件框上入下出、左右判断、出线 ≤3 → 规则⑦
 *
 * 运行：node demo-link-rules.js [--png]
 * ============================================================ */
'use strict';
const path = require('path');
const F = require('./flowchart-kit.js');
const { C } = F;

const W = 1900, H = 1180, PY = 120;
const d = F.page({
  w: W, h: H,
  title: '连线四规则　错法 vs 改法',
  subtitle: '左：原图三处被标红的问题　·　右：按《流程图制作方式》⑥⑦⑧⑨ 改写后的画法',
});

/* ---------------- 小工具：叉 / 勾 ---------------- */
const cross = (x, y, r = 8) => {
  d.line(x - r, y - r, x + r, y + r, { sw: 2, stroke: C.red, record: false });
  d.line(x + r, y - r, x - r, y + r, { sw: 2, stroke: C.red, record: false });
};
const tick = (x, y, r = 8) => {
  d.line(x - r, y, x - r * 0.3, y + r * 0.75, { sw: 2.2, stroke: C.green, record: false });
  d.line(x - r * 0.3, y + r * 0.75, x + r, y - r * 0.7, { sw: 2.2, stroke: C.green, record: false });
};

/* ============================================================
 * 一列骨架（两个面板共用），ok=false 时故意画错
 * 版面：px 为面板左缘；回流通道 xL = px+60；动作框 px+185 起
 * ============================================================ */
function panel(px, py, ok) {
  const xL = px + 60;                 // 回流通道（必须在动作框左侧之外）
  const BX = px + 185, BW = 230, BH = 50;
  const cx = BX + BW / 2;             // px+300
  const yFork = py + 60, yBus = py + 560;
  const rec = ok ? false : true;      // 只对“错法”登记，便于用 validate 现场演示

  /* 分叉横线（局部片段：两端接上游主脊 / 右侧另一列，登记为“故意断开点”）
     左端比回流通道再伸出 30px，让回流箭头落在“线段中间”形成 T 接点，而不是落在线的端点 */
  d.line(xL - 30, yFork, px + 760, yFork, { sw: 1.4, kind: 'bus', record: rec });
  d.cut(xL - 30, yFork); d.cut(px + 760, yFork);
  d.label(xL, yFork - 16, 'M20 = 2（按 2 次）→ 本列', { size: 10, anchor: 'start', fill: C.blue, weight: 700 });

  /* 分叉 → S30 */
  d.link(cx, yFork, cx, py + 90, { cond: ok ? 'M20=2 且 X5=1' : null, side: 'right', off: 10, record: rec });

  const s30 = d.step({ x: BX, y: py + 90, w: BW, h: BH, no: 'S30', act: ['c 送料出：拖板由原点 → D200'], exp: ['Y0 发脉冲，Y1=0'] });
  const s31 = d.step({ x: BX, y: py + 175, w: BW, h: BH, no: 'S31', act: ['d 送料位停留 T2，等双手按键'], exp: ['T2 = D206'] });
  d.line(cx, s30.bottom, cx, s31.y, { record: rec });

  /* S31 → 菱形①（上入） */
  d.line(cx, s31.bottom, cx, py + 253, { record: rec });
  const d1 = d.diamond(cx, py + 285, 105, 32, ['X5=1 且 X6=1 ？', '（双手双键）']);

  /* 菱形① YES → S32（下出） */
  d.link(cx, d1.bottom, cx, py + 360, { cond: 'YES', side: 'left', off: 10, record: rec });
  const s32 = d.step({ x: BX, y: py + 360, w: BW, h: BH, no: 'S32', act: ['e 拖板回原点，X4 原点信号 → 停'], exp: ['X4=1 → 停'] });

  /* 菱形② */
  d.line(cx, s32.bottom, cx, py + 430, { record: rec });
  const d2 = d.diamond(cx, py + 460, 105, 30, ['D208 ≥ D210 ？', '（产量到设定值）']);

  /* 菱形② YES → 总线：改法正好落线上，错法停在 8px 外 */
  d.link(cx, d2.bottom, cx, ok ? yBus : yBus - 8, { cond: 'YES', side: 'left', off: 10, record: rec });
  if (!ok) {
    d.raw(`<circle cx="${cx}" cy="${yBus - 4}" r="13" fill="none" stroke="${C.red}" stroke-width="1.8" stroke-dasharray="4 3"/>`);
    cross(cx + 28, yBus - 4, 6);
    d.cond(cx + 42, yBus - 26, '断线：箭头停在总线上方 8px，没搭上', { size: 10, anchor: 'start', fill: C.red });
  }

  /* 总线 + 结束 */
  d.line(cx, yBus, px + 760, yBus, { sw: 1.5, kind: 'bus', record: rec });
  d.line(cx, yBus, cx, py + 605, { arrow: true, record: rec });
  d.term(cx, py + 625, '结　束', { w: 110, h: 40 });

  /* 菱形① NO → 右 → 跨列（错法不写条件） */
  d.link(d1.right, d1.cy, px + 760, d1.cy, { cond: ok ? 'NO：未同时按下 → 走自动列' : null, record: rec });
  d.noMark(d1.right + 8, d1.cy - 14);
  d.line(px + 760, d1.cy, px + 760, yBus, { arrow: true, kind: 'busdrop', record: rec });

  /* 菱形② NO → 回流 */
  d.noMark(d2.left - 26, d2.cy - 13, 'end');
  if (ok) {
    /* ⑧ 正确：沿左侧通道上行，汇入“分叉横线”这条上游流转线（T 接点），不碰菱形 */
    d.loopBack({
      x0: d2.left, y0: d2.cy, via: xL, y1: yFork, dir: 'v',
      cond: 'NO → 回 d 步', condAt: [xL + 10, (d2.cy + yFork) / 2, 'start'],
    });
    tick(xL + 10, yFork + 22, 6);
    d.label(xL + 22, yFork + 22, '汇入上游流转线', { size: 9.4, anchor: 'start', fill: C.green, weight: 700 });
  } else {
    /* ⑧ 错误：上行到菱形①的高度就横插进菱形左顶点 —— 等于把回流当成“判断输入” */
    d.path(`M${d2.left} ${d2.cy} L${xL} ${d2.cy} L${xL} ${d1.cy} L${d1.left} ${d1.cy}`,
      { sw: 1.2, stroke: C.sub, arrow: true, marker: 'arS', kind: 'loop' });
    d.raw(`<circle cx="${d1.left}" cy="${d1.cy}" r="14" fill="none" stroke="${C.red}" stroke-width="1.8" stroke-dasharray="4 3"/>`);
    cross(xL - 22, d1.cy - 4, 6);
    d.cond(px + 46, d1.cy - 26, '回流箭头插进菱形顶点', { size: 10, anchor: 'start', fill: C.red });
    /* 跨列线无标注 */
    cross(px + 560, d1.cy, 6);
    d.label(px + 560, d1.cy + 20, '跨列线没写条件', { size: 10, anchor: 'middle', fill: C.red, weight: 700 });
  }
  return { d1, d2, cx, xL, yFork, yBus };
}

/* ============================================================
 * 左：错法（登记线段，画完立刻跑校验，把问题打出来）
 * ============================================================ */
d.label(40, 96, '❌　原图画法', { size: 15, weight: 700, fill: C.red });
panel(40, PY, false);
d.report(d.validate());

/* ============================================================
 * 右：改法
 * ============================================================ */
const g = panel(1020, PY, true);
d.label(1020, 96, '✅　改后画法', { size: 15, weight: 700, fill: C.green });

/* ⑦ 上入下出、左右判断 的三个绿标 */
d.label(g.cx - 10, g.d1.top - 12, '上入', { size: 9.6, anchor: 'end', fill: C.green, weight: 700 });
d.label(g.cx + 10, g.d1.bottom + 18, '下出（主流程）', { size: 9.6, anchor: 'start', fill: C.green, weight: 700 });
d.label(g.d1.right + 8, g.d1.cy + 18, '右判断', { size: 9.6, anchor: 'start', fill: C.green, weight: 700 });

/* ============================================================
 * 底部：三条修改说明
 * ============================================================ */
const NY = 800;
d.label(40, NY, '三处问题怎么改', { size: 13, weight: 700, fill: C.blue });
[
  ['①  箭头流转处没有执行条件',
    '每条流转线都要写“满足什么才走这条路”。跨列、跨分支、回流的长线尤其不能空着。',
    '写法：d.link(x1, y1, x2, y2, { cond: "NO：未同时按下 → 走自动列" })'],
  ['②  回流箭头指到“条件判断窗口”',
    '回退 / 循环的箭头终点必须落在上游那条流转“线”上（T 接点）。落在菱形顶点会被读成“判断的输入”，逻辑就断了。',
    '写法：d.loopBack({ x0, y0, via, y1, dir: "v", cond: "NO → 回 d 步" })'],
  ['③  存在断线',
    '箭头要正好落在框边或另一条线上，差 8px 就是断线；总线两端必须有来源，不能留悬空线头。',
    '写法：落点直接写目标坐标（y = 框顶 / 总线 y），画完 d.report(d.validate()) 自查'],
].forEach((t, i) => {
  const y = NY + 32 + i * 92;
  d.label(40, y, t[0], { size: 12, weight: 700, fill: C.red });
  d.label(40, y + 22, t[1], { size: 10.8, fill: C.txt });
  d.label(40, y + 44, t[2], { size: 10.2, fill: C.sub });
});

/* 右下：规则⑦ 说明（填掉右栏下方空白，同时把“上入下出、左右判断、≤3 条”讲清楚） */
d.notes([
  '① 只从上顶点进 —— 一个菱形只有一条入线，画在正上方；',
  '② 下顶点出主流程 —— YES 往下走，接下一个动作框；',
  '③ 左右走判断结果 —— NO 从右尖点出，第 3 个结果走左尖点；',
  '④ 出线最多 3 条（下 + 左 + 右）；4 条以上改用规范④',
  '　　的分叉横线 + 每个结果下方的短横线，不要硬塞进菱形。',
], 1020, 800, { title: '规则⑦　条件框怎么引出线' });

/* ---------------- 输出 ---------------- */
const argDir = process.argv.slice(2).find(a => !a.startsWith('--'));
const OUTDIR = argDir ? path.resolve(argDir) : process.cwd();
const out = d.save(OUTDIR, 'demo-link-rules');
if (process.argv.includes('--png')) F.render(out.svgPath, path.join(OUTDIR, 'demo-link-rules.png'), { scale: 2 });
