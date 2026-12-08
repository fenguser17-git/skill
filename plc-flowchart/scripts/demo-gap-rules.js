/* ============================================================
 * 对照图：节点连通与箭头间距（规则 ⑨-b）
 *
 * 起因：2026-12 客户看《木板冲裁》流程图第一版，指出
 *   ① 「S0 与 S10 之间箭头缺失」—— 两个框都画了，中间那段线压根没画；
 *      原校验器的 DANGLING 抓不到，因为两端的线头都没悬空。
 *   ② 「S10 与判断条件框箭头太短」—— 两框只隔 2px，箭头长度被间隙吃光，
 *      打印出来就是一道短杠，看不出方向。
 *
 * 本脚本把这两类缺陷做成最小复现：左栏故意画错，右栏按规范画对，
 * 跑一次 validate，看到报点全部落在左栏、右栏 0 处，即说明检查项有效且不误报。
 *
 * 运行：node demo-gap-rules.js [输出目录] [--png]
 * ============================================================ */
'use strict';
const path = require('path');
const F = require('./flowchart-kit.js');
const { C } = F;

const d = F.page({
  w: 1240, h: 776,
  title: '连线规则 ⑨-b　节点之间必须连通，且留足箭头空间',
  subtitle: '左：两框之间漏画连线 + 间隙只有 0px　·　右：补上连线、间隙 22 / 24px　·　下方为校验器实际输出',
});

/* ---------- 左栏：错法 ---------- */
const LX = 280;
d.label(LX, 108, '❌ 错　漏连线 + 间隙过小', { size: 12, anchor: 'middle', fill: C.red, weight: 700 });
d.term(LX, 148, '开　始');
d.link(LX, 172, LX, 190);
d.step({
  x: LX - 170, y: 190, w: 340, h: 84, no: 'S0',
  act: ['初始化：输出复位、读取参数'],
  exp: ['Y0=0，Y1=0'],
});
/* ✗ 这里漏了 d.link(LX, 274, LX, 298) —— 第一个错点 */
d.step({
  x: LX - 170, y: 298, w: 340, h: 74, no: 'S10',
  act: ['公共①：读输入、取模式'],
  exp: ['M10=1 → 自动回'],
});
/* ✗ 这里又漏了 S10 → 菱形 的连线，且菱形紧贴框底：372 - 372 = 0px —— 第二个错点 */
d.diamond(LX, 416, 130, 44, ['X0 = 1 ？']);
d.link(LX, 460, LX, 502);
d.term(LX, 526, '结　束');

/* ---------- 右栏：改法 ---------- */
const RX = 900;
d.label(RX, 108, '✅ 对　补连线 + 间隙 22 / 24px', { size: 12, anchor: 'middle', fill: C.green, weight: 700 });
d.term(RX, 148, '开　始');
d.link(RX, 172, RX, 190);
const r0 = d.step({
  x: RX - 170, y: 190, w: 340, h: 84, no: 'S0',
  act: ['初始化：输出复位、读取参数'],
  exp: ['Y0=0，Y1=0'],
});
const r10 = d.step({
  x: RX - 170, y: 296, w: 340, h: 74, no: 'S10',     // 274 → 296，间隙 22px
  act: ['公共①：读输入、取模式'],
  exp: ['M10=1 → 自动回'],
});
d.link(RX, r0.bottom, RX, r10.y);                     // ✓ 补上这段
const rD = d.diamond(RX, 438, 130, 44, ['X0 = 1 ？']); // 370 → 394，间隙 24px
d.link(RX, r10.bottom, RX, rD.top);                   // ✓ 补上这段
d.link(RX, rD.bottom, RX, 502);
d.term(RX, 526, '结　束');

/* ---------- 校验 ---------- */
const issues = d.validate();
d.report(issues);

/* 把校验结论画在图上，交付即证据 */
const lines = issues.length
  ? issues.slice(0, 5).map(it => `[${it.code}] ${it.msg}`)
  : ['（无问题）'];
d.notes(
  [
    '校验项 ⑨-b 两条：① 每个框都必须有进线、有出线（NO_IN / NO_OUT / NODE_ORPHAN）；',
    '② 上下相邻两框的间隙必须 ≥16px，否则箭头被两端吃掉（GAP_TIGHT）；有间隙却没连线也要报（GAP_UNLINKED）。',
    `本次左栏被报出 ${issues.length} 处，右栏 0 处：`,
    ...lines.map(t => `　　${t}`),
  ],
  60, 574, { title: '校验器输出（d.validate）', lh: 20, size: 10.6 }
);

const argDir = process.argv.slice(2).find(a => !a.startsWith('--'));
const OUTDIR = argDir ? path.resolve(argDir) : process.cwd();
const out = d.save(OUTDIR, 'demo-gap-rules');
if (process.argv.includes('--png')) F.render(out.svgPath, path.join(OUTDIR, 'demo-gap-rules.png'), { scale: 2 });

/* 自检：报点必须全部落在左栏（x < 600），右栏应为 0 —— 否则是检查项误报 */
const rightHits = issues.filter(it => it.at[0] > 600);
if (rightHits.length) {
  console.log(`❌ 自检失败：右栏（改法）被误报 ${rightHits.length} 处，检查项需要收严`);
  process.exitCode = 1;
} else if (!issues.length) {
  console.log('❌ 自检失败：左栏的错法没有被抓到，检查项失效');
  process.exitCode = 1;
} else {
  console.log(`✅ 自检通过：错法被报 ${issues.length} 处，改法 0 误报`);
}
