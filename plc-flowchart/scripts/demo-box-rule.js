/* ============================================================
 * demo-box-rule.js —— 方框的两段文字：框内执行内容 / 框外 X、Y 状态
 *
 * 依据：客户 2026-12 给的示例图
 *   框内：气缸1：开，超时 15S，关，超时 15S        ← 只写“做什么”
 *   框右：Y0=1，15S 后，Y0=0，15S 后               ← 只写“状态 + 时间”
 *   菱形：YES 从右尖点向右进动作框，NO 从下顶点往下（状态列在框外右侧，不会被 NO 竖线穿过）
 *
 * 左栏故意把状态塞进框内（客户返工前的画法），右栏按标准画。
 * 末尾分别校验两栏：左栏应被抓 3 处 STATE_IN_BOX，右栏应 0 处新增。
 *   node demo-box-rule.js --png
 * ============================================================ */
'use strict';
const path = require('path');
const F = require('./flowchart-kit.js');
const { C } = F;

const W = 1800, H = 980;
const BUSY = 620;                 // 两栏共用的汇合总线高度
const d = F.page({
  w: W, h: H,
  title: '方框的两段文字：框内写执行内容，框外写 X / Y 状态',
  subtitle: '同一步骤的两种画法对比　·　左栏是客户返工前的画法，右栏按客户示例图的标准',
});

/* 两栏之间的分隔虚线（两张图并排，不是同一张图的两支） */
d.line(870, 120, 870, 740, { stroke: '#d3d9e1', sw: 1, dash: '7 6', record: false });

/* ============================================================
 * 左栏：❌ 状态写进框内
 * ============================================================ */
const LX = 280, ABX = 490, ABW = 340;
d.label(110, 152, '✗ 错法：状态写进框内', { size: 13, weight: 700, fill: C.red });
d.term(LX, 190, '开　始');
d.line(LX, 214, LX, 240, { arrow: true });

const a70 = d.step({ x: LX - 170, y: 240, w: 340, h: 48, no: 'S70', act: ['输入信号处理，X0=1'] });
d.link(LX, a70.bottom, LX, 330);
const aD = d.diamond(LX, 374, 130, 44, ['X0 = 1 ？']);
d.link(aD.right, aD.cy, ABX, aD.cy, { cond: true });   /* YES 向右：条件就是 YES 本身 */
d.yesRight(aD.right + 4, aD.cy);
const a71 = d.step({
  x: ABX, y: 340, w: ABW, h: 76, no: 'S71',
  act: ['气缸1 开，Y0=1', '超时 15S，关，Y0=0', '再超时 15S'],
});
/* NO：下顶点往下 */
d.line(LX, aD.bottom, LX, BUSY, { sw: 1.2, arrow: true, kind: 'no' });
d.noMark(LX + 10, aD.bottom + 16);
/* 动作框底 → 总线 → 结束 */
d.line(ABX + ABW / 2, a71.bottom, ABX + ABW / 2, BUSY, { sw: 1.2, arrow: true, kind: 'busdrop' });
d.bus(LX, ABX + ABW / 2, BUSY);
d.line(LX, BUSY, LX, 666, { arrow: true });
d.term(LX, 690, '结　束');

/* 红虚线：整框标记“这一框把状态混进了动作”（内缩 4px，不压在框线上） */
d.rect(ABX + 4, 344, ABW - 8, 68, { stroke: C.red, sw: 1, dash: '5 4', fill: 'none', rx: 2 });
d.label(ABX + 5, 440, '✗ 状态混在框内', { size: 10, fill: C.red, weight: 600 });

const v1 = d.report(d.validate());

/* ============================================================
 * 右栏：✅ 框内执行内容 / 框外状态（客户示例图标准）
 * ============================================================ */
const RX = 1060, BBX = 1270, BBW = 340;
d.label(890, 152, '✓ 标准：框内执行内容，框外 X / Y 状态', { size: 13, weight: 700, fill: C.green });
d.term(RX, 190, '开　始');
d.line(RX, 214, RX, 240, { arrow: true });

const b70 = d.step({ x: RX - 170, y: 240, w: 340, h: 48, no: 'S70', act: ['输入信号处理'], out: ['X0=1'] });
d.link(RX, b70.bottom, RX, 330);
const bD = d.diamond(RX, 374, 130, 44, ['X0 = 1 ？']);
d.link(bD.right, bD.cy, BBX, bD.cy, { cond: true });
d.yesRight(bD.right + 4, bD.cy);
const b71 = d.step({
  x: BBX, y: 340, w: BBW, h: 76, no: 'S71',
  act: ['气缸1：开，超时 15S', '关，超时 15S'],
  out: 'Y0=1，15S 后，Y0=0，15S 后',
  outMaxW: 200,
});
d.line(RX, bD.bottom, RX, BUSY, { sw: 1.2, arrow: true, kind: 'no' });
d.noMark(RX + 10, bD.bottom + 16);
d.line(BBX + BBW / 2, b71.bottom, BBX + BBW / 2, BUSY, { sw: 1.2, arrow: true, kind: 'busdrop' });
d.bus(RX, BBX + BBW / 2, BUSY);
d.line(RX, BUSY, RX, 666, { arrow: true });
d.term(RX, 690, '结　束');

/* 灰虚线框住“框外状态列”，并标注它的身份 */
const OUTW = Math.max(120, b71.outW + 16);
d.rect(b71.outX - 8, 352, OUTW, 52, { stroke: '#9fb0c4', sw: 1, dash: '5 4', fill: 'none', rx: 2 });
d.label(b71.outX - 6, 428, '框外：状态列（不属于框内）', { size: 10, fill: C.blue, weight: 600 });

const v2 = d.validate();
const added = v2.length - v1.length;

/* ============================================================
 * 结论区
 * ============================================================ */
d.label(110, 790, '错法读起来', { size: 11.5, weight: 700, fill: C.red });
d.label(110, 814, '框内 3 行有 2 行是状态，动作被切碎；框外空着，编程人员不知道', { size: 11, fill: C.sub });
d.label(110, 836, '“Y0 什么时候置位、什么时候复位”。', { size: 11, fill: C.sub });

d.label(960, 790, '标准读起来', { size: 11.5, weight: 700, fill: C.green });
d.label(960, 814, '框内 2 行只讲“做什么 + 多久”；框外一行给出完整时序，', { size: 11, fill: C.sub });
d.label(960, 836, '一眼看出什么时候有输出、什么时候复位。', { size: 11, fill: C.sub });

d.line(110, 862, 1700, 862, { stroke: '#e3e7ec', sw: 1, record: false });
d.label(110, 884, `校验器输出：左栏 ${v1.length} 处 [STATE_IN_BOX]（逐行定位到框内那几处），右栏新增 ${added} 处 —— 检查项有效，且不误报。`,
  { size: 11, fill: added === 0 ? C.blue : C.red, weight: 600 });
d.label(110, 910, '灰色小字＝框外状态列：写 X / Y 的取值与时间节点；框内只写动作、对象、工艺时间。', { size: 10.5, fill: C.sub });
d.label(110, 934, '一句话记法：框内回答“做什么”，框外回答“输出什么、什么时候”。', { size: 10.5, fill: C.sub });

/* ============================================================
 * 自检：左栏必须被抓，右栏必须 0 处新增
 * ============================================================ */
const bad = v1.filter(it => it.code !== 'STATE_IN_BOX');
if (bad.length) {
  console.error(`⚠️ 左栏除 STATE_IN_BOX 外还有 ${bad.length} 处连线问题（对照图自身不干净）：`);
  bad.forEach(it => console.error(`   [${it.code}] ${it.msg}`));
}
if (added !== 0) {
  console.error(`⚠️ 右栏（标准写法）被误报 ${added} 处，检查 STATE_IN_BOX 正则或右栏坐标`);
  process.exitCode = 1;
} else {
  console.log(`✅ 自检通过：错法被抓 ${v1.length} 处，标准写法 0 处误报`);
}

/* ---------------- 输出 ---------------- */
const argDir = process.argv.slice(2).find(a => !a.startsWith('--'));
const OUTDIR = argDir ? path.resolve(argDir) : __dirname;
const out = d.save(OUTDIR, 'demo-box-rule');
if (process.argv.includes('--png')) F.render(out.svgPath, path.join(OUTDIR, 'demo-box-rule.png'), { scale: 2 });
