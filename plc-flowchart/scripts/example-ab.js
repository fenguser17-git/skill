/* ============================================================
 * example-ab.js —— 范本：电机 A/B 点往返定位 程序流程图
 * 演示 flowchart-kit 的完整用法（客户阅读版）。
 * 运行：node example-ab.js
 * ============================================================ */
'use strict';
const path = require('path');
const F = require('./flowchart-kit.js');
const { C } = F;

const W = 2900, H = 1520;
const CX = 1660;          // 主脊中心
const BUSY = 1180;        // 底部汇合总线
const RX = 2200;          // 右侧优先级链中心
const RY0 = 650, RSTEP = 115;

const d = F.page({
  w: W, h: H,
  title: '电机 A/B 点往返定位　程序流程图',
  subtitle: '单键操作（左侧 4 列并排，互不影响）　·　组合键操作（右侧纵向链，自上而下逐个判断）　·　两者靠“按了几个键”自动区分',
});

/* ---------------- 左上：工艺示意（帮客户建立直觉，非规范要求） ---------------- */
const PX = 40, PY = 100, PW = 840, PH = 272;
d.rect(PX, PY, PW, PH, { fill: '#fff', stroke: '#d3d9e1', sw: 1, rx: 3 });
d.label(PX + 20, PY + 24, '工艺示意：电机在 A 点与 B 点之间往返', { size: 11.5, weight: 700, fill: C.blue });

const RAILY = PY + 110, RLX = PX + 50, RRX = PX + PW - 50, PA = PX + 210, PB = PX + 620;
d.line(RLX, RAILY, RRX, RAILY, { sw: 2.4, stroke: '#a2adbb', record: false });
[[RLX, '上限位 X0', C.red], [PA, 'A 点', C.green], [PB, 'B 点', C.green], [RRX, '下限位 X6', C.red]].forEach(([x, lb, col]) => {
  d.line(x, RAILY - 10, x, RAILY + 10, { sw: 2.6, stroke: col, record: false });
  d.label(x, RAILY - 26, lb, { size: 10.5, anchor: 'middle', fill: col, weight: 700 });
});
d.path(`M${PA + 8} ${RAILY + 28} L${PB - 10} ${RAILY + 28}`, { sw: 1.3, arrow: true, stroke: C.blue, record: false });
d.label((PA + PB) / 2, RAILY + 15, '正转 Y2=0　按 A→B 时间走 8.0 秒', { size: 10, anchor: 'middle', fill: C.blue });
d.path(`M${PB - 8} ${RAILY + 54} L${PA + 10} ${RAILY + 54}`, { sw: 1.3, arrow: true, stroke: C.green, record: false });
d.label((PA + PB) / 2, RAILY + 71, '反转 Y2=1　按 B→A 时间走 8.0 秒', { size: 10, anchor: 'middle', fill: C.green });
d.label(PX + 20, PY + PH - 58, '· A 点、B 点由“示教”确定：按住 X4 + 按一下 X3 示教 A 点；单独长按 X4 满 15 秒示教 B 点。', { size: 10, fill: C.sub });
d.label(PX + 20, PY + PH - 34, '· 上限位 X0 / 下限位 X6 是机械极限，碰到立即停机，优先级最高。', { size: 10, fill: C.sub });

/* ---------------- 主脊：开始 → S0 → S10 → 判断① ---------------- */
d.term(CX, 70, '开　始');
d.line(CX, 94, CX, 120, { arrow: true });

const s0 = d.step({
  x: CX - 190, y: 120, w: 380, h: 86, no: 'S0',
  act: ['初始化：所有输出复位，装入默认参数', '（A→B、B→A 各 8 秒，最高频率 10kHz）'],
  out: ['Y0~Y5 = 0', 'T_AB = T_BA = 8.0S', 'f = 10kHz'],
});
d.line(CX, s0.bottom, CX, 246, { arrow: true });

const s10 = d.step({
  x: CX - 190, y: 246, w: 380, h: 58, no: 'S10',
  act: ['读取输入，统计有几个键有信号'],
  out: ['D0 = 1 → 单键', 'D0 = 2 → 组合键'],
});
d.line(CX, s10.bottom, CX, 324, { arrow: true });

/* 判断①：极限位（最高优先级） */
const dExt = d.diamond(CX, 372, 132, 48, ['X0=1 或 X6=1 ？', '（上限位 / 下限位）']);
/* YES → 右：S15 急停 */
const S15X = 1870, S15W = 272;
d.line(dExt.right, 372, S15X - 6, 372, { arrow: true });
d.label(dExt.right + 8, 388, 'YES', { size: 10, fill: C.green, weight: 700 });   /* 标在线下方，避开 S15 步进号 */
const s15 = d.step({
  x: S15X, y: 340, w: S15W, h: 66, no: 'S15',
  act: ['立即急停：停脉冲、抱闸', '并把当前位置记下来'],
  out: ['Y0=0，Y5=0', 'D202 ← 当前位置'],
  noColor: C.red, stroke: C.red,
});
d.line(S15X + S15W / 2, s15.bottom, S15X + S15W / 2, BUSY, { sw: 1.2, stroke: C.sub, cond: true, at: 0.35 });
d.cond(S15X + S15W / 2 + 10, 900, '已急停 → 本周期收尾', { anchor: 'start', size: 10, fill: C.red });
/* NO → 下到分叉横线（必须落到横线上，不能停在 452 留 8px 缝） */
d.line(CX, dExt.bottom, CX, 460, { arrow: true });
d.noMark(CX + 10, 446);

/* ④ 分叉横线（结果只有 2 个、互斥 → 每个结果下方各画单条横线） */
d.branchLine({
  y: 460, x1: 180, x2: RX,
  gaps: [[S15X + S15W / 2 - 10, S15X + S15W / 2 + 10]],
  results: [
    { x: 660, text: 'D0 = 1（只按一个键）→ 左侧四列并排判断', lines: 1 },
    { x: 2118, text: 'D0 = 2（同时按两个键）', lines: 1 },
  ],
});

/* ---------------- 左区：单键操作，4 列并排 ---------------- */
/* 每列：菱形① → YES ↓ → 动作框① → 菱形② → YES ↓ → 动作框② → 下行汇入总线
   文字分工（2026-12 客户示例图标准）：框内只写“做什么”，Y/M/D 状态一律写 out，落在框外右侧 */
const cols = [
  {
    x0: 20,
    d1: ['X1 = 1 ？', '（且 X4 = 0）'],
    b1: { no: 'S20', h: 58, act: ['自动正转：A 点 → B 点', '按 A→B 时间走 8.0 秒'], out: 'Y2=0，Y5=1，Y0 发脉冲，8.0S 后停' },
    d2: ['A→B 走完 ？', '（到点即停）'],
    b2: { no: 'S21', h: 58, act: ['停脉冲、抱闸，确认到位', '亮到位灯 2 秒'], out: 'Y0=0，Y5=0，Y1=1，2S 后 Y1=0' },
  },
  {
    x0: 420,
    d1: ['X2 = 1 ？', '（且 X4 = 0）'],
    b1: { no: 'S30', h: 58, act: ['自动反转：B 点 → A 点', '按 B→A 时间走 8.0 秒'], out: 'Y2=1，Y5=1，Y0 发脉冲，8.0S 后停' },
    d2: ['B→A 走完 ？', '（到点即停）'],
    b2: { no: 'S31', h: 58, act: ['停脉冲、抱闸，确认到位', '亮到位灯 2 秒'], out: 'Y0=0，Y5=0，Y1=1，2S 后 Y1=0' },
  },
  {
    x0: 820,
    d1: ['X3 = 1 ？', '（且 X4 = 0）'],
    b1: { no: 'S40', h: 58, act: ['停止运行：停脉冲、抱闸', '亮停止灯 2 秒'], out: 'Y0=0，Y5=0，Y3=1，2S 后 Y3=0' },
    d2: ['已过 2 秒 ？', ''],
    b2: { no: 'S41', h: 40, act: ['熄灭停止灯，等待下一次启动'], out: 'Y3=0' },
  },
  {
    x0: 1220,
    d1: ['X4 = 1 ？', '（其余键都没按）'],
    b1: { no: 'S50', h: 58, act: ['长按计时：示教 B 点', '按住满 15 秒即记录 B 点'], out: 'T4 计时，满 15S 有效' },
    d2: ['按住满 15 秒 ？', ''],
    b2: { no: 'S51', h: 58, act: ['记录 B 点位置，亮灯 2 秒', '表示示教成功'], out: 'D201 ← 当前位置，Y4=1，2S 后 Y4=0' },
  },
];
cols.forEach(c => {
  const cx = c.x0 + 160;
  /* 分叉横线 → 本列菱形：条件已由横线上方“D0 = 1（只按一个键）”统一给出，故 cond:true 不重复写字 */
  d.line(cx, 460, cx, 510, { arrow: true, cond: true });
  d.column({
    cx, noX: c.x0 + 400, boxX: c.x0 + 40, boxW: 240,
    yDia: 556, hw: 122, hh: 46, gapBox: 34, gapDia: 40,
    boxOutW: 80,          /* 框右到下一列步号只有 100px，状态串按逗号折行，绝不压到下一列步号 */
    d1: c.d1, b1: c.b1, d2: c.d2, b2: c.b2, busyY: BUSY,
  });
});

/* ---------------- 右区：组合键，优先级纵链 ---------------- */
d.line(RX, 460, RX, 510, { arrow: true, cond: true });
const s70 = d.step({ x: RX - 150, y: 510, w: 300, h: 58, no: 'S70', act: ['读取组合键：判断是哪两个键同时按下'], out: ['M30 ~ M35'] });
d.line(RX, s70.bottom, RX, RY0 - 40, { arrow: true });

d.chain({
  cx: RX, y0: RY0, step: RSTEP, yesX: 2375, yesW: 280, busyY: BUSY, diaHW: 132, diaHH: 40,
  items: [
    { cond: ['X4=1 且 X1=1 ？', ''], no: 'S71', act: ['点动正转：按住就走', '松开任一键立即停'], out: 'Y2=0，Y5=1，Y0 连续脉冲，松开 → Y0=0' },
    { cond: ['X4=1 且 X2=1 ？', ''], no: 'S72', act: ['点动反转：按住就走', '松开任一键立即停'], out: 'Y2=1，Y5=1，Y0 连续脉冲，松开 → Y0=0' },
    { cond: ['X4=1 且 X3=1 ？', ''], no: 'S73', act: ['示教 A 点', '把当前位置记为 A 点'], out: 'D200 ← 当前位置，Y4=1，2S 后 Y4=0' },
    { cond: ['X5=1 且 X1↑ ？', '（按一下 X1）'], no: 'S74', act: ['A→B 时间加 0.5 秒', '10 秒后自动恢复默认'], out: 'T_AB +0.5S，10S 后回 8.0S' },
    { cond: ['X5=1 且 X2↑ ？', '（按一下 X2）'], no: 'S75', act: ['A→B 时间减 0.5 秒', '10 秒后自动恢复默认'], out: 'T_AB −0.5S，10S 后回 8.0S' },
  ],
});

/* ---------------- 汇合 → 结束 ---------------- */
d.bus(180, 2375 + 140, BUSY);
d.line(CX, BUSY, CX, 1252, { arrow: true });
d.term(CX, 1276, '结　束');
d.label(CX + 96, 1276, '（下一扫描周期回到 S10，重新读取输入）', { size: 10.5, fill: C.sub });

/* ---------------- 出图前静态校验（⑥⑦⑧⑨ 四条连线规则） ---------------- */
d.report(d.validate());

/* ---------------- 说明 + 图例 ---------------- */
d.notes([
  '1. 方框左侧的 S 号是步进号，同一时刻只执行一个步。框内只写“这一步做什么”，框外右侧写这一步的 X/Y 状态与时间：例如“Y3=1，2S 后 Y3=0”＝输出 Y3，2 秒后自动关闭。',
  '2. 框内不写 Y3=1 这类状态——那属于框外右侧。先读框内知道做什么，再看框外知道会输出什么，两件事分开就不会混。',
  '3. 菱形是判断，同一个菱形只能走 YES 或 NO 一条路。YES 向下或向右去执行动作；NO 沿竖线继续往下，代表“这个条件不成立，看下一个”。',
  '4. 判断的先后顺序就是优先级：极限位急停 ＞ 单键 ＞ 组合键。急停放在最前面，运行途中碰到上限位或下限位都能马上停下。',
  '5. 单键与组合键靠“按了几个键”自动分开：只按 1 个键走左边四列，同时按 2 个键走右边纵向链，所以点动（X4+X1）不会被当成自动启动（X1）。',
  '6. 各列走到最下面汇成一条横线再到“结束”，本周期就结束了；下一扫描周期重新从 S10 读输入，因此“松开即停”“到点即停”都是自动实现的。',
], 40, 1332, { lh: 21 });

d.legend([
  ['term', '椭圆：开始 / 结束'],
  ['box', '方框：执行的动作'],
  ['dia', '菱形：判断条件'],
  ['line', '实线：顺序往下走'],
], 1560, 1356);

/* ---------------- 输出 ---------------- */
/* 输出目录：node example-ab.js <目录> [--png]；默认写到当前工作目录 */
const argDir = process.argv.slice(2).find(a => !a.startsWith('--'));
const OUTDIR = argDir ? path.resolve(argDir) : process.cwd();
const out = d.save(OUTDIR, 'flowchart-example');
if (process.argv.includes('--png')) F.render(out.svgPath, path.join(OUTDIR, 'flowchart-example.png'), { scale: 2 });
