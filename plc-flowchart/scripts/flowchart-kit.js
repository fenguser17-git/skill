/* ============================================================
 * flowchart-kit.js
 * 三菱 PLC 程序流程图绘制工具（严格按《流程图制作方式》规范）
 *
 * 规范要点（与 references/01-流程图制作标准.md 对应）：
 *   ① 开始 / 结束     → 圆角矩形或椭圆
 *   ② 方框（步骤）    → 左侧写步进号、框内写执行内容、右侧写 x/y 状态
 *                        （框内禁止出现 Y2=0 这类赋值；状态一律走 out 放到框外右侧）
 *   ③ 菱形（判断）    → 框内只写条件、只有 YES/NO、不可单独标步进号
 *                        框外上方可用 inp 标注“进入本判断的输入状态”（X0=1）
 *   ④ 条件            → 写在方框下方；输出结果 >2 时，在结果下方加横线标注
 *                        （单条横线＝只有一个正确结果；双条横线＝可有多个正确结果）
 *   ⑤ 其他框          → 平行四边形＝输入、圆＝连接符/跨页、梯形＝子流程
 *
 * 连线四规则（references/05-连线与条件标注.md，2026-12 补充）：
 *   ⑥ 箭头必带条件    → 每条流转线旁标“满足什么才走这条线”，用 cond / link / arrowDown
 *   ⑦ 条件框上入下出  → 菱形只从上顶点进、下顶点出主流程，其余结果走左右；出线 ≤3
 *   ⑧ 回流汇入流转线  → 回退/循环箭头终点落在上游“线”上（T 接点），不得落在菱形顶点
 *   ⑨ 不许断线        → 线头必须搭在框边或另一条线上；总线必须贯通
 *
 * 用法：
 *   const F = require('./flowchart-kit');
 *   const d = F.page({ w: 2900, h: 1520, title: '…', subtitle: '…' });
 *   d.term(1450, 70, '开　始');
 *   d.step({ x: 1260, y: 120, w: 380, no: 'S0', act: ['初始化：输出复位'], out: 'Y0=0，Y1=0' });
 *   // 框内只写执行内容；out（旧名 exp）写框外右侧的 X/Y 状态，超长自动按逗号折行
 *   d.step({ ..., out: 'Y0=1，15S 后，Y0=0，15S 后', outMaxW: 200 });
 *   d.diamond(cx, cy, 130, 44, ['X0 = 0 ？'], { inp: 'X0=1' });   // 框外上方标输入态
 *   d.link(x1, y1, x2, y2, { cond: 'D0=1 → 走左侧四列' });   // 带条件的流转线
 *   d.loopBack({ x0, y0, via: 1450, y1: 210, cond: 'NO → 回 d 步' });
 *   d.report(d.validate());                                  // 出图前静态校验
 *   d.save(__dirname, 'flowchart');
 *   F.render(svgPath, pngPath, { scale: 2 });     // 需要 Edge / Chrome
 * ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/* ---------------- 配色与字体 ---------------- */
const C = {
  ink: '#3a3f47',      // 线条 / 框线
  txt: '#1a1a1a',      // 正文
  sub: '#5b6472',      // 次级文字、NO 支线
  blue: '#1f4e79',     // 标题、步进号
  green: '#2e6b45',    // YES
  red: '#a63a2e',      // 急停 / 极限位
  grid10: '#eff1f4',
  grid50: '#e3e7ec',
};
const FAM = 'Microsoft YaHei, PingFang SC, Source Han Sans SC, sans-serif';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------------- 数值工具 ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* 估算中文串宽度（用于判断是否需要换行） */
const textW = (s, size) => {
  let w = 0;
  for (const ch of String(s)) w += /[\u4e00-\u9fa5\uff00-\uffef]/.test(ch) ? size : size * 0.56;
  return w;
};
/* 按标点折行：框外状态列很窄（框右到下一列步号只有 130～170px），
   一行放不下就断在“，”处，绝不切断 'Y0=Y1=1' 这种不可分的片段 */
const wrapText = (s, maxW, size) => {
  const str = String(s);
  if (textW(str, size) <= maxW) return [str];
  const parts = str.split(/(?<=[，；,;])/).filter(Boolean);
  const lines = [];
  let cur = '';
  parts.forEach(p => {
    if (cur && textW(cur + p, size) > maxW) { lines.push(cur); cur = p; }
    else cur += p;
  });
  if (cur) lines.push(cur);
  return lines.length ? lines : [str];
};

/* ---------------- 几何工具（validate 用） ---------------- */
/* 点到线段距离 */
function pointSegDist(px, py, s) {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((px - s.x1) * dx + (py - s.y1) * dy) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
}
/* 从只含 M/L 的 path 字符串里取出线段（闭合图形如菱形/平行四边形不参与连线校验） */
function pathSegments(d) {
  if (/[zZ]\s*$/.test(d)) return [];
  const out = [], re = /([ML])\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/g;
  let m, cur = null;
  while ((m = re.exec(d))) {
    const p = [+m[2], +m[3]];
    if (m[1] === 'M') cur = p;
    else if (cur) { out.push([cur[0], cur[1], p[0], p[1]]); cur = p; }
  }
  return out;
}

/* ============================================================
 * Page：一页画布
 * ============================================================ */
class Page {
  constructor(o = {}) {
    this.W = o.w || 2900;
    this.H = o.h || 1520;
    this.s = '';
    this.defs = Page.defs();
    this.cursor = o.y0 || 0;
    this._nodes = [];   // 框体登记（validate 用）
    this._segs = [];    // 线段登记（validate 用）
  }

  static defs(ink = C.ink, sub = C.sub) {
    return `<defs>
<marker id="ar" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0.9 L9,5 L0,9.1 z" fill="${ink}"/></marker>
<marker id="arS" viewBox="0 0 10 10" refX="8.4" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,1 L8.6,5 L0,9 z" fill="${sub}"/></marker>
<marker id="arR" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0.9 L9,5 L0,9.1 z" fill="${C.red}"/></marker>
<pattern id="g10" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0 H0 V10" fill="none" stroke="${C.grid10}" stroke-width="0.55"/></pattern>
<pattern id="g50" width="50" height="50" patternUnits="userSpaceOnUse"><rect width="50" height="50" fill="url(#g10)"/><path d="M50 0 H0 V50" fill="none" stroke="${C.grid50}" stroke-width="0.85"/></pattern>
</defs>`;
  }

  /* ---------- 底层图元 ---------- */
  raw(str) { this.s += str; return this; }

  rect(x, y, w, h, o = {}) {
    const { fill = '#fff', stroke = C.ink, sw = 1.35, rx = 3, dash = '' } = o;
    this.s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
    return this;
  }

  label(x, y, str, o = {}) {
    const { size = 12, anchor = 'start', fill = C.txt, weight = 400, op = 1, id = '' } = o;
    this.s += `<text${id ? ` id="${id}"` : ''} x="${x}" y="${y}" font-family="${FAM}" font-size="${size}" font-weight="${weight}" fill="${fill}" fill-opacity="${op}" text-anchor="${anchor}" dominant-baseline="middle">${esc(str)}</text>`;
    return this;
  }

  line(x1, y1, x2, y2, o = {}) {
    const { stroke = C.ink, sw = 1.3, dash = '', arrow = false, marker = 'ar' } = o;
    this.s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}${arrow ? ` marker-end="url(#${marker})"` : ''}/>`;
    if (o.record !== false) this._segs.push({ x1, y1, x2, y2, kind: o.kind || 'flow', cond: !!o.cond, arrow });
    return this;
  }

  path(d, o = {}) {
    const { fill = 'none', stroke = C.ink, sw = 1.3, dash = '', arrow = false, marker = 'ar' } = o;
    this.s += `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}${arrow ? ` marker-end="url(#${marker})"` : ''}/>`;
    if (o.record !== false) {
      pathSegments(d).forEach(([a, b, c, e]) =>
        this._segs.push({ x1: a, y1: b, x2: c, y2: e, kind: o.kind || 'flow', cond: !!o.cond, arrow }));
    }
    return this;
  }

  /* 折线：points = [[x,y],...] */
  poly(points, o = {}) {
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ');
    return this.path(d, o);
  }

  /* ---------- 背景与标题 ---------- */
  background() {
    this.s += `<rect x="0" y="0" width="${this.W}" height="${this.H}" fill="#fff"/>`;
    this.s += `<rect x="0" y="0" width="${this.W}" height="${this.H}" fill="url(#g50)"/>`;
    return this;
  }

  title(t, sub) {
    this.label(40, 40, t, { size: 19, weight: 700, fill: C.blue });
    if (sub) this.label(40, 68, sub, { size: 11, fill: C.sub });
    return this;
  }

  /* ---------- ① 起止：椭圆（或圆角矩形） ---------- */
  term(cx, cy, label, o = {}) {
    const w = o.w || 146, h = o.h || 48;
    this.rect(cx - w / 2, cy - h / 2, w, h, { rx: o.rx != null ? o.rx : h / 2, sw: 1.5 });
    this.label(cx, cy, label, { size: 14, anchor: 'middle', weight: 700 });
    this._nodes.push({ kind: 'term', x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, tag: label });
    return this;
  }

  /* ---------- ⑤ 平行四边形：输入 ---------- */
  input(cx, cy, label, o = {}) {
    const w = o.w || 220, h = o.h || 48, k = 16;
    this.path(`M${cx - w / 2 + k} ${cy - h / 2} L${cx + w / 2} ${cy - h / 2} L${cx + w / 2 - k} ${cy + h / 2} L${cx - w / 2} ${cy + h / 2} z`, { sw: 1.4 });
    this.label(cx, cy, label, { size: 11.5, anchor: 'middle' });
    return this;
  }

  /* ---------- ⑤ 梯形：子流程 ---------- */
  sub(cx, cy, label, o = {}) {
    const w = o.w || 220, h = o.h || 48, k = 16;
    this.path(`M${cx - w / 2 + k} ${cy - h / 2} L${cx + w / 2 - k} ${cy - h / 2} L${cx + w / 2} ${cy + h / 2} L${cx - w / 2} ${cy + h / 2} z`, { sw: 1.4 });
    this.label(cx, cy, label, { size: 11.5, anchor: 'middle' });
    return this;
  }

  /* ---------- ⑤ 圆：连接符（跨页/续接） ---------- */
  conn(cx, cy, label, o = {}) {
    const r = o.r || 17;
    this.s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${C.ink}" stroke-width="1.4"/>`;
    this.label(cx, cy, label, { size: 11, anchor: 'middle', weight: 700 });
    return this;
  }

  /* ============================================================
   * ② 方框：左步进号 + 框内“执行内容” + 框外右侧“x/y 状态”
   *
   * 两段文字的分工（2026-12 按客户示例图固化，最容易做错的一条）：
   *   框内 act  → 只写“这一步要做什么”：动作 + 对象 + 工艺参数（多长时间、走到哪）
   *                例：'气缸1：开，超时 15S，关，超时 15S'
   *                禁止出现 X0=1 / Y2=0 / D202 ← 这类软元件赋值
   *   框右 out  → 只写“这一步的输入/输出状态 + 时间节点”
   *                例：'Y0=1，15S 后，Y0=0，15S 后'
   *   out 过长时按逗号自动折行（outMaxW，默认 200），避免压到下一列的步进号
   *
   * o = { x,y,w,h,no,act:[],out|exp,noColor,stroke,ac,size,outSize,outMaxW,lh }
   * ============================================================ */
  step(o) {
    const { x, w, no, act = [], noColor = C.blue, stroke = C.ink, ac = C.txt } = o;
    const out = o.out != null ? o.out : (o.exp || []);          // exp 为旧名，等价
    const lh = o.lh || 19;
    const h = o.h || 20 + act.length * lh;
    const y = o.y;
    const outSize = o.outSize || o.expSize || 9.8;
    this.rect(x, y, w, h, { stroke, sw: 1.4, rx: 3 });
    act.forEach((t, j) => this.label(x + w / 2, y + h / 2 + (j - (act.length - 1) / 2) * lh, t,
      { size: o.size || 11.2, anchor: 'middle', fill: ac }));
    if (no != null && no !== '') this.label(x - 9, y + 15, no, { size: 12.5, anchor: 'end', fill: noColor, weight: 700 });
    const outLines = (Array.isArray(out) ? out : [out])
      .filter(t => t != null && String(t).length)
      .flatMap(t => wrapText(t, o.outMaxW || 200, outSize));
    const outX = x + w + 12;
    const outW = Math.max(0, ...outLines.map(t => textW(t, outSize)));
    outLines.forEach((t, j) => this.label(outX, y + h / 2 + (j - (outLines.length - 1) / 2) * 16.4, t,
      { size: outSize, fill: C.sub }));
    this._nodes.push({
      kind: 'step', x, y, w, h, cx: x + w / 2, cy: y + h / 2, tag: no,
      act, out: outLines, outX, outW,
    });
    return { x, y, w, h, cx: x + w / 2, bottom: y + h, right: x + w, outX, outW, out: outLines };
  }

  /* ---------- ③ 菱形：框内只写判断条件 ---------- */
  /* o = { stroke, inp:'X0=1' }  inp = 框外上方标注“进入本判断的输入状态” */
  diamond(cx, cy, hw, hh, lines, o = {}) {
    this.path(`M${cx} ${cy - hh} L${cx + hw} ${cy} L${cx} ${cy + hh} L${cx - hw} ${cy} z`, { sw: 1.4, stroke: o.stroke || C.ink });
    const arr = lines.filter(t => t && String(t).length);
    arr.forEach((t, j) => this.label(cx, cy + (j - (arr.length - 1) / 2) * 19, t,
      { size: j === 0 ? 11.6 : 10, anchor: 'middle', weight: j === 0 ? 600 : 400, fill: j === 0 ? C.txt : C.sub }));
    if (o.inp) this.inpMark(cx - 8, cy - hh - 13, o.inp);
    this._nodes.push({ kind: 'dia', cx, cy, hw, hh, tag: arr[0] || '' });
    return { cx, cy, hw, hh, top: cy - hh, bottom: cy + hh, left: cx - hw, right: cx + hw };
  }

  /* 框外“输入状态”标注：菱形左上外侧写 X0=1 / X4=1、X1=1 这类，
     表示“本支路由哪几个输入触发”。右对齐到竖线左侧，白底衬，不压箭头。 */
  inpMark(x, y, text, o = {}) {
    const size = o.size || 10, txt = String(text);
    const w = textW(txt, size) + 6;
    this.s += `<rect x="${x - w + 3}" y="${y - size / 2 - 2}" width="${w}" height="${size + 4}" rx="2" fill="#fff" fill-opacity="0.9"/>`;
    this.label(x, y, txt, { size, anchor: 'end', fill: o.fill || C.blue, weight: 600 });
    return this;
  }

  /* ---------- YES / NO 标注 ---------- */
  /* 向下走的 YES：标在竖线左侧 */
  yesDown(x, y) { return this.label(x - 9, y, 'YES', { size: 10, anchor: 'end', fill: C.green, weight: 700 }); }
  /* 向右走的 YES：标在横线下方（避免压住菱形右尖点或步进号） */
  yesRight(x, y) { return this.label(x, y + 17, 'YES', { size: 10, fill: C.green, weight: 700 }); }
  /* NO：标在竖线右侧，或横线上方 */
  noMark(x, y, anchor = 'start') { return this.label(x, y, 'NO', { size: 10, anchor, fill: C.sub, weight: 700 }); }

  /* ============================================================
   * ⑥ 箭头条件标注
   * 每条流转线旁边写"满足什么才走这条线"。白底衬，压在线上也不遮字。
   * o = { size, fill, bg, pad, anchor:'middle'|'start'|'end', weight }
   * ============================================================ */
  cond(x, y, text, o = {}) {
    const size = o.size || 10.2, pad = o.pad == null ? 4 : o.pad;
    const w = textW(text, size) + pad * 2, h = size + pad * 2;
    const anchor = o.anchor || 'middle';
    const rx = anchor === 'start' ? x - pad : anchor === 'end' ? x - w + pad : x - w / 2;
    if (o.bg !== false) {
      this.s += `<rect x="${rx}" y="${y - h / 2}" width="${w}" height="${h}" rx="2" fill="#fff" fill-opacity="0.95"/>`;
    }
    this.label(x, y, text, { size, anchor, fill: o.fill || C.blue, weight: o.weight == null ? 700 : o.weight });
    return this;
  }

  /* ⑥ 带条件的流转线：line + cond 一体，避免"画了线忘了写条件" */
  /* o = { cond, at:0.5, side:'above'|'below'|'left'|'right', off, stroke, sw, arrow, kind, condSize }
     cond: true 表示"条件已由上游分叉横线统一给出"，只登记不写字（不会渲染出 "true"） */
  link(x1, y1, x2, y2, o = {}) {
    this.line(x1, y1, x2, y2, { stroke: o.stroke, sw: o.sw, arrow: o.arrow !== false, kind: o.kind, cond: !!o.cond, record: o.record });
    if (o.cond && o.cond !== true) {
      const t = o.at == null ? 0.5 : o.at;
      const mx = x1 + (x2 - x1) * t, my = y1 + (y2 - y1) * t;
      const off = o.off == null ? 12 : o.off;
      const vertical = Math.abs(x2 - x1) < Math.abs(y2 - y1);
      const side = o.side || (vertical ? 'right' : 'above');
      const px = side === 'left' ? mx - off : side === 'right' ? mx + off : mx;
      const py = side === 'above' ? my - off : side === 'below' ? my + off : my;
      const anchor = side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle';
      this.cond(px, py, o.cond, { size: o.condSize, anchor });
    }
    return this;
  }

  /* ⑥ 竖向下行 + 右侧条件（分叉横线 → 各列入口的标准写法） */
  arrowDown(x, y1, y2, o = {}) { return this.link(x, y1, x, y2, Object.assign({ side: 'right' }, o)); }

  /* ============================================================
   * ⑧ 回流箭头：终点必须落在上游"流转线"上，不得落在菱形顶点
   *   dir='v'  → 终点是水平流转线上的一点，最后一段竖直落下/抬起
   *   dir='h'  → 终点是竖直流转线上的一点，最后一段水平接入
   * o = { x0, y0, via, y1, dir, cond, condSide }
   * ============================================================ */
  loopBack(o) {
    const { x0, y0, via, y1, dir = 'v', cond, condAt } = o;
    const d = dir === 'v'
      ? `M${x0} ${y0} L${via} ${y0} L${via} ${y1}`
      : `M${x0} ${y0} L${x0} ${y1} L${via} ${y1}`;
    this.path(d, { sw: 1.2, stroke: C.sub, arrow: true, marker: 'arS', kind: 'loop', cond: !!cond });
    if (cond && cond !== true) {
      /* condAt = [x, y, anchor] 可精确指定位置；不传则按走向自动摆放 */
      const [px, py, an] = condAt || (dir === 'v'
        ? [via + 9, (y0 + y1) / 2, 'start']
        : [(x0 + via) / 2, y1 - 13, 'middle']);
      this.cond(px, py, cond, { size: 10, anchor: an });
    }
    return this;
  }

  /* ============================================================
   * ⑦⑧⑨ 静态校验：出图前跑一遍，把"断线 / 箭头接菱形顶点 / 出线超 3 / 长线无条件"揪出来
   * ============================================================ */
  _onBoundary(n, x, y, tol) {
    if (n.kind === 'dia') {
      const dx = Math.abs(x - n.cx) / n.hw, dy = Math.abs(y - n.cy) / n.hh;
      return Math.abs(dx + dy - 1) * Math.min(n.hw, n.hh) <= tol + 1;
    }
    const x1 = n.x, y1 = n.y, x2 = n.x + n.w, y2 = n.y + n.h;
    if (x < x1 - tol || x > x2 + tol || y < y1 - tol || y > y2 + tol) return false;
    return Math.min(Math.abs(x - x1), Math.abs(x - x2), Math.abs(y - y1), Math.abs(y - y2)) <= tol;
  }

  /* 声明一个“故意断开点”：规范④ 要求在无关竖线处断开，局部放大图/片段图的边界也算。
     登记后 validate 不再把它报成断线。 */
  cut(x, y) { (this._cuts = this._cuts || []).push([x, y]); return this; }

  validate(o = {}) {
    const tol = o.tol == null ? 6 : o.tol;
    const longFlow = o.longFlow == null ? 240 : o.longFlow;
    const issues = [];
    const N = this._nodes, S = this._segs;
    const onNode = (x, y) => N.some(n => this._onBoundary(n, x, y, tol));
    const onSeg = (x, y, ex) => S.some(s => s !== ex && pointSegDist(x, y, s) <= tol);

    /* ⑨ 断线 / 悬空线头 */
    const cuts = this._cuts || [];
    const atCut = (x, y) => cuts.some(c => Math.hypot(c[0] - x, c[1] - y) <= tol + 2);
    S.forEach(s => {
      if (s.kind === 'mark') return;                       // 结果下横线是标注，不是连线
      if (!onNode(s.x1, s.y1) && !onSeg(s.x1, s.y1, s) && !atCut(s.x1, s.y1)) {
        issues.push({ code: 'DANGLING', msg: '线段起点悬空（断线 / 线头没搭上）', at: [s.x1, s.y1] });
      }
      if (!onNode(s.x2, s.y2) && !onSeg(s.x2, s.y2, s) && !atCut(s.x2, s.y2)) {
        issues.push({ code: 'DANGLING', msg: '线段终点悬空（断线 / 箭头没落到框或线上）', at: [s.x2, s.y2] });
      }
    });

    /* ⑦⑧ 菱形：上入下出、出线 ≤3、箭头不得接在顶点 */
    N.filter(n => n.kind === 'dia').forEach(n => {
      const port = { top: [n.cx, n.cy - n.hh], bottom: [n.cx, n.cy + n.hh], left: [n.cx - n.hw, n.cy], right: [n.cx + n.hw, n.cy] };
      const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;
      let out = 0;
      S.forEach(s => {
        const a = [s.x1, s.y1], b = [s.x2, s.y2];
        Object.values(port).forEach(p => { if (near(a, p)) out++; });
        ['left', 'right'].forEach(k => {
          if (near(b, port[k])) issues.push({ code: 'ARROW_ON_DIAMOND', msg: `箭头接在判断框${k === 'left' ? '左' : '右'}顶点（应汇入上方流转线，或从下顶点出）`, at: b });
        });
        if (near(b, port.top)) {
          const fromAbove = Math.abs(s.x1 - s.x2) < 1 && s.y1 < s.y2 - 1;
          if (!fromAbove) issues.push({ code: 'ARROW_ON_DIAMOND', msg: '箭头接在判断框上顶点但不是自上而下进入（违反“上入”）', at: b });
        }
      });
      if (out > 3) issues.push({ code: 'DIA_EXITS', msg: `判断框有 ${out} 条出线（规范上限 3：下 + 左 + 右）`, at: [n.cx, n.cy] });
      if (out === 0) issues.push({ code: 'DIA_DEAD', msg: '判断框没有任何出线（漏画）', at: [n.cx, n.cy] });
    });

    /* ⑥ 长流转线缺条件 */
    S.forEach(s => {
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      if (s.kind === 'flow' && len > longFlow && !s.cond) {
        issues.push({ code: 'NO_COND', msg: `长 ${Math.round(len)}px 的流转线没有条件标注`, at: [s.x1, s.y1] });
      }
    });

    /* ============================================================
     * ⑩ 框内 / 框外文字分工（2026-12 按客户示例图固化）
     *
     * 客户示例图的标准：矩形框内只写“执行的内容”，框外右侧写“x / y 的状态”。
     * 最常见的错法是把 'Y2=0'、'D202 ← 当前位置' 写进框里 —— 框一挤，
     * 动作和状态混成一团，编程人员照着框内文字分不清哪句是动作、哪句是输出。
     * ============================================================ */
    const reState = o.stateRe || /(?:^|[^A-Za-z0-9_])([XYMSTCDL]\d+(?:\.\d+)?\s*(?:=|←))/;
    N.filter(n => n.kind === 'step').forEach(n => {
      (n.act || []).forEach(t => {
        const m = String(t).match(reState);
        if (m) {
          const dev = m[1].replace(/\s*[=←]$/, '');
          issues.push({
            code: 'STATE_IN_BOX',
            msg: `方框「${n.tag || ''}」框内写了状态「${dev}」——框内只写执行内容，X/Y 状态挪到框外右侧 out`,
            at: [n.cx, n.cy],
          });
        }
      });
      if (n.outW && n.outX + n.outW > this.W - 16) {
        issues.push({
          code: 'OUT_OVERFLOW',
          msg: `方框「${n.tag || ''}」框外状态串右端超出画布（压到边线，或已侵入下一列）`,
          at: [n.outX, n.cy],
        });
      }
    });

    /* ============================================================
     * ⑨-b 连通性 + 箭头可视间距（2026-12 新增）
     * 起因：客户反馈「S0 与 S10 之间箭头缺失」「S10 与判断框箭头太短」。
     * 这两类缺陷原来的 DANGLING 抓不到 —— 线头没悬空，只是"这一段根本没画线"；
     * 或者两框只隔 2px，箭头长度被间隙吃光，图上只剩一道短线。
     * ============================================================ */
    const minGap = o.minGap == null ? 16 : o.minGap;     // 两框最小间隙（箭头要看得见）
    const nearGap = o.nearGap == null ? 120 : o.nearGap; // 超过这个距离视为两区，不算"上下串联"
    const mute = o.mute || [];
    const frames = N.filter(n => (n.kind === 'step' || n.kind === 'dia' || n.kind === 'term') && !mute.includes(n.tag));
    const boxOf = n => n.kind === 'dia'
      ? { x1: n.cx - n.hw, y1: n.cy - n.hh, x2: n.cx + n.hw, y2: n.cy + n.hh }
      : { x1: n.x, y1: n.y, x2: n.x + n.w, y2: n.y + n.h };

    /* 每个框的进线数 / 出线数：只认端点落在框边界上的线段 */
    const deg = new Map();
    frames.forEach(n => {
      let din = 0, dout = 0;
      S.forEach(s => {
        if (s.kind === 'mark') return;
        if (this._onBoundary(n, s.x1, s.y1, tol)) dout++;
        if (this._onBoundary(n, s.x2, s.y2, tol)) din++;
      });
      deg.set(n, { din, dout });
    });

    frames.forEach(n => {
      const { din, dout } = deg.get(n);
      const kindCN = n.kind === 'dia' ? '判断框' : n.kind === 'term' ? '起止框' : '方框';
      const tag = n.tag ? `「${n.tag}」` : '';
      if (!din && !dout) {
        issues.push({ code: 'NODE_ORPHAN', msg: `${kindCN}${tag}没有任何进线或出线（孤立节点，漏连）`, at: [n.cx, n.cy] });
      } else if (n.kind !== 'term') {
        if (!din) issues.push({ code: 'NO_IN', msg: `${kindCN}${tag}没有进线（上游漏连线）`, at: [n.cx, n.cy] });
        if (!dout) issues.push({ code: 'NO_OUT', msg: `${kindCN}${tag}没有出线（下游漏连线）`, at: [n.cx, n.cy] });
      }
    });

    /* 上下紧邻的两个框：间隙太小 → 箭头被两端吃光；间隙里有空白却没线 → 漏画 */
    for (let i = 0; i < frames.length; i++) {
      for (let j = 0; j < frames.length; j++) {
        if (i === j) continue;
        const A = frames[i], B = frames[j];
        const a = boxOf(A), b = boxOf(B);
        const ovl = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        if (ovl < Math.min(a.x2 - a.x1, b.x2 - b.x1) * 0.7) continue;  // 不同列，不构成上下串联
        const gap = b.y1 - a.y2;
        if (gap < 0 || gap > nearGap) continue;
        /* 只比"最近的下一个"：A 与 B 之间若还夹着同列节点 C，就不是相邻关系，跳过（避免越级配对噪声） */
        const hasMiddle = frames.some(C => {
          if (C === A || C === B) return false;
          const c = boxOf(C);
          const covl = Math.min(a.x2, c.x2) - Math.max(a.x1, c.x1);
          if (covl < Math.min(a.x2 - a.x1, c.x2 - c.x1) * 0.7) return false;
          return c.y1 >= a.y2 - 1 && c.y1 < b.y1;
        });
        if (hasMiddle) continue;
        const mx = (Math.max(a.x1, b.x1) + Math.min(a.x2, b.x2)) / 2;
        if (gap < minGap) {
          issues.push({
            code: 'GAP_TIGHT',
            msg: `上下两框之间只隔 ${Math.round(gap)}px（应 ≥${minGap}px），箭头会被两端吃掉、看不出流向`,
            at: [mx, a.y2 + gap / 2],
          });
        }
        /* 这段通道上有没有竖直连线把两框接起来 */
        const linked = S.some(s => {
          if (s.kind === 'mark' || Math.abs(s.x1 - s.x2) > 2) return false;
          const t = Math.min(s.y1, s.y2), bt = Math.max(s.y1, s.y2);
          return s.x1 >= Math.min(a.x1, b.x1) - 8 && s.x1 <= Math.max(a.x2, b.x2) + 8
            && t <= a.y2 + 3 && bt >= b.y1 - 3;
        });
        if (!linked && gap >= minGap) {
          /* 只在"确实断链"时报告：上框没有任何出线，或下框没有任何进线。
             并排的旁路框（如急停框 / 停止框叠放，各自从右侧引出）两边都有进出线，不误报。 */
          const doutA = deg.get(A).dout, dinB = deg.get(B).din;
          if (!doutA || !dinB) {
            issues.push({
              code: 'GAP_UNLINKED',
              msg: `上下两框之间空了 ${Math.round(gap)}px 却没有连线（漏画流转线）`,
              at: [mx, a.y2 + gap / 2],
            });
          }
        }
      }
    }
    return issues;
  }

  report(issues) {
    if (!issues.length) {
      console.log('✅ 连线校验通过：无线头悬空、无箭头接菱形顶点、判断框出线 ≤3、长流转线均带条件、每个框都有进线且都有出线、框间距足够画出箭头、框内无状态赋值、框外状态串未越界');
      return [];
    }
    console.log(`⚠️  连线校验发现 ${issues.length} 处问题：`);
    issues.forEach((it, i) => console.log(`  ${i + 1}. [${it.code}] ${it.msg}　@ (${Math.round(it.at[0])}, ${Math.round(it.at[1])})`));
    return issues;
  }

  /* ---------- ④ 分叉横线 + 结果下方横线标注 ---------- */
  /* o = { y, x1, x2, results:[{x,text,lines:1|2,color}], gaps:[[a,b],...] } */
  branchLine(o) {
    const { y, x1, x2, results = [], gaps = [] } = o;
    let cursor = x1;
    const cuts = gaps.slice().sort((a, b) => a[0] - b[0]);
    this._cuts = this._cuts || [];
    cuts.forEach(([a, b]) => {
      if (a > cursor) this.line(cursor, y, a, y, { sw: 1.4, kind: 'bus' });
      /* 规范④要求“无关竖线处断开”，这是故意的断口，登记后校验器不会误判为断线 */
      this._cuts.push([a, y], [b, y]);
      cursor = b;
    });
    if (cursor < x2) this.line(cursor, y, x2, y, { sw: 1.4, kind: 'bus' });
    results.forEach(r => {
      this.label(r.x, y - 18, r.text, { size: 11, anchor: 'middle', fill: r.color || C.blue, weight: 700 });
      /* 结果下方加横线：单条＝唯一正确；双条＝可有多个正确 */
      const n = r.lines || 1, w = r.markW || Math.max(40, textW(r.text, 11) * 0.95);
      for (let i = 0; i < n; i++) {
        this.line(r.x - w / 2, y - 8 + i * 4.5, r.x + w / 2, y - 8 + i * 4.5, { sw: 1.2, stroke: r.color || C.blue, kind: 'mark' });
      }
    });
    return y;
  }

  /* ---------- 汇合总线 ---------- */
  bus(x1, x2, y, opt = {}) { return this.line(x1, y, x2, y, { sw: opt.sw || 1.5, kind: 'bus' }); }

  /* ---------- 说明 / 图例 ---------- */
  notes(list, x, y, o = {}) {
    const lh = o.lh || 23, size = o.size || 11.6;
    if (o.title !== false) this.label(x, y, o.title || '说　明', { size: 12.5, weight: 700, fill: C.blue });
    list.forEach((t, i) => this.label(x, y + 28 + i * lh, t, { size, fill: C.sub }));
    return y + 28 + list.length * lh;
  }

  legend(items, x, y, o = {}) {
    this.label(x, y, o.title || '图　例', { size: 12.5, weight: 700, fill: C.blue });
    let cx = x + (o.dx || 100);
    const cy = y;
    items.forEach(it => {
      const k = it.k || it[0], label = it.label || it[1];
      if (k === 'term') this.rect(cx, cy - 10, 48, 20, { rx: 10, sw: 1.3 });
      else if (k === 'box') this.rect(cx, cy - 10, 48, 20, { sw: 1.3, rx: 2 });
      else if (k === 'dia') this.path(`M${cx + 24} ${cy - 11} L${cx + 48} ${cy} L${cx + 24} ${cy + 11} L${cx} ${cy} z`, { sw: 1.3 });
      else if (k === 'line') this.line(cx, cy, cx + 48, cy, { sw: 1.3, arrow: true, record: false });
      else if (k === 'dash') this.line(cx, cy, cx + 48, cy, { sw: 1.3, dash: '6 4', stroke: C.sub, record: false });
      else if (k === 'no') this.line(cx + 20, cy - 10, cx + 20, cy + 10, { sw: 1.3, stroke: C.sub, record: false });
      this.label(cx + 58, cy, label, { size: 10.5, fill: C.sub });
      cx += 58 + textW(label, 10.5) + (o.gap || 60);
    });
    return this;
  }

  /* ---------- 输出 ---------- */
  svg() { return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.W}" height="${this.H}" viewBox="0 0 ${this.W} ${this.H}">${this.defs}${this.s}</svg>`; }

  save(dir, name = 'flowchart', o = {}) {
    fs.mkdirSync(dir, { recursive: true });
    const svgPath = path.join(dir, `${name}.svg`);
    fs.writeFileSync(svgPath, this.svg());
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}img{display:block}</style><img src="${name}.svg" width="${this.W}" height="${this.H}">`;
    fs.writeFileSync(path.join(dir, `_wrap-${name}.html`), html);
    console.log(`OK ${this.W}x${this.H} -> ${svgPath}`);
    return { svgPath, htmlPath: path.join(dir, `_wrap-${name}.html`), W: this.W, H: this.H };
  }
}

/* ============================================================
 * 复合版式：单键并行列
 * 菱形① →（YES 向下）动作框① → 菱形② →（YES 向下）动作框② → 汇入总线
 * NO 从菱形右尖点向右引出，沿列的右侧下行 —— 放左侧会穿过下一列的步进号
 * ============================================================ */
Page.prototype.column = function (o) {
  const {
    cx,            // 本列菱形中心 x
    noX,           // NO 竖线 x（建议 = 列右缘，不要压在下一列步号上）
    d1, b1, d2, b2,
    yDia = 556, hw = 122, hh = 46,
    gapBox = 34,   // 菱形底 → 动作框顶
    gapDia = 40,   // 动作框底 → 下一菱形顶
    busyY,         // 总线 y（NO 与末端都落到这里）
    boxW, boxX,    // 动作框左缘与宽度
  } = o;
  const bx = boxX != null ? boxX : cx - hw + 18;
  const bw = boxW || (hw * 2 - 36);

  /* 判断一 */
  this.diamond(cx, yDia, hw, hh, d1, { inp: o.inp1 });
  /* NO：右尖点 → 右侧竖线 */
  this.path(`M${cx + hw} ${yDia} L${noX} ${yDia} L${noX} ${busyY}`, { sw: 1.2, stroke: C.sub, arrow: true, kind: 'no' });
  this.noMark(cx + hw + 8, yDia - 15);
  /* YES：向下（必须落到框顶，不许留 6px 缝 —— 那正是“断线”的来源） */
  const b1Top = yDia + hh + gapBox;
  this.link(cx, yDia + hh, cx, b1Top, { cond: o.yes1Cond, side: 'right', off: 10 });
  this.yesDown(cx, yDia + hh + 16);
  const r1 = this.step({
    x: bx, y: b1Top, w: bw, h: b1.h, no: b1.no, act: b1.act, out: b1.out != null ? b1.out : b1.exp,
    outMaxW: b1.outMaxW != null ? b1.outMaxW : o.boxOutW, stroke: b1.stroke, noColor: b1.noColor,
  });

  /* 判断二 */
  const yDia2 = r1.bottom + gapDia + hh;
  this.line(cx, r1.bottom, cx, yDia2 - hh + 2, { arrow: true });
  this.diamond(cx, yDia2, hw, hh - 2, d2, { inp: o.inp2 });
  this.path(`M${cx + hw} ${yDia2} L${noX} ${yDia2}`, { sw: 1.2, stroke: C.sub, kind: 'no' });
  this.noMark(cx + hw + 8, yDia2 - 14);
  const b2Top = yDia2 + hh - 2 + gapBox;
  this.link(cx, yDia2 + hh - 2, cx, b2Top, { cond: o.yes2Cond, side: 'right', off: 10 });
  this.yesDown(cx, yDia2 + hh + 14);
  const r2 = this.step({
    x: bx, y: b2Top, w: bw, h: b2.h, no: b2.no, act: b2.act, out: b2.out != null ? b2.out : b2.exp,
    outMaxW: b2.outMaxW != null ? b2.outMaxW : o.boxOutW, stroke: b2.stroke, noColor: b2.noColor,
  });

  /* 末端 → 总线（汇合段默认“本步做完即汇合”，不必再写条件） */
  this.line(cx, r2.bottom, cx, busyY, { sw: 1.2, arrow: true, kind: 'busdrop' });
  return { dia1: yDia, box1: r1, dia2: yDia2, box2: r2, bottom: busyY };
};

/* ============================================================
 * 复合版式：优先级纵链（组合键逐个判断）
 * 菱形 →（YES 向右）动作框 → 动作框出口向下折回主竖线
 * 菱形 →（NO 向下）下一个菱形
 * 判断顺序 ＝ 优先级顺序
 * ============================================================ */
Page.prototype.chain = function (o) {
  const {
    cx, y0, step = 115, items = [],
    yesX, yesW = 280, busyY,
    diaHW = 132, diaHH = 40, boxH = 66,
    entryW = 280, entryH = 34, entryGap = 20,
  } = o;
  const geo = [];
  /* 每级可选“入口框”（图中 S80 / S90 那种「输入信号处理」小框）。
     上一级的 NO 要落到它的顶边，所以先算出本级的入口顶距。 */
  const topOf = it => it.entry ? (it.entry.h || entryH) + entryGap + diaHH : diaHH;
  items.forEach((it, i) => {
    const cy = y0 + i * step;
    if (it.entry) {
      const eh = it.entry.h || entryH, ew = it.entry.w || entryW;
      const eb = this.step({
        x: cx - ew / 2, y: cy - diaHH - entryGap - eh, w: ew, h: eh,
        no: it.entry.no, act: it.entry.act, out: it.entry.out,
        outMaxW: it.entry.outMaxW, size: it.entry.size || 10.6,
      });
      this.link(cx, eb.bottom, cx, cy - diaHH);
    }
    this.diamond(cx, cy, diaHW, diaHH, it.cond, { inp: it.inp });
    /* YES → 右动作框（YES 本身就是条件，长横线不再重复标注） */
    this.line(cx + diaHW, cy, yesX, cy, { arrow: true, cond: true, kind: 'flow' });
    this.yesRight(cx + diaHW + 4, cy);
    this.step({
      x: yesX, y: cy - boxH / 2, w: yesW, h: boxH, no: it.no, act: it.act, out: it.out,
      outMaxW: it.outMaxW, stroke: it.stroke, noColor: it.noColor,
    });
    /* 动作框底部 → 总线 */
    this.path(`M${yesX + yesW / 2} ${cy + boxH / 2} L${yesX + yesW / 2} ${busyY}`, { sw: 1.2, stroke: C.sub, arrow: true, kind: 'busdrop' });
    /* NO → 下一级的入口框 / 下一菱形 / 总线 */
    const last = i === items.length - 1;
    const nextIt = items[i + 1];
    const endY = last ? busyY : cy + step - topOf(nextIt);
    if (endY < cy + diaHH + 8) {
      throw new Error(`chain 级距太小：step=${step} 放不下入口框，建议 ≥ ${diaHH * 2 + (nextIt && nextIt.entry ? (nextIt.entry.h || entryH) + entryGap : 0) + 26}`);
    }
    this.line(cx, cy + diaHH, cx, endY, { sw: 1.2, arrow: true, kind: 'no' });
    this.noMark(cx + 10, cy + diaHH + 18);
    geo.push({ cy, box: { x: yesX, y: cy - boxH / 2, w: yesW, h: boxH } });
  });
  return geo;
};

/* ============================================================
 * 渲染：SVG → PNG（Edge / Chrome 无头模式）
 * o = { scale=2, exe }
 * ============================================================ */
const EXE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];
function findBrowser(exe) {
  if (exe) return exe;
  for (const p of EXE) if (fs.existsSync(p)) return p;
  throw new Error('找不到 Edge / Chrome，可传入 { exe: "浏览器路径" }');
}
function render(svgPath, pngPath, o = {}) {
  const scale = o.scale || 2;
  const dir = path.dirname(path.resolve(svgPath));
  const svg = fs.readFileSync(svgPath, 'utf8');
  const m = svg.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  const W = Math.round(m ? +m[1] : o.w), H = Math.round(m ? +m[2] : o.h);
  const html = path.join(dir, '_render.html');
  fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}img{display:block}</style><img src="${path.basename(svgPath)}" width="${W}" height="${H}">`);
  execFileSync(findBrowser(o.exe), [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
    `--force-device-scale-factor=${scale}`, `--window-size=${W},${H}`,
    `--screenshot=${path.resolve(pngPath)}`, 'file:///' + html.replace(/\\/g, '/'),
  ], { stdio: 'ignore' });
  if (!fs.existsSync(pngPath)) throw new Error('截图失败：' + pngPath);
  console.log(`PNG ${W * scale}x${H * scale} -> ${pngPath}`);
  return pngPath;
}

/* ---------------- 导出 ---------------- */
function page(o) { const p = new Page(o); p.background(); if (o.title) p.title(o.title, o.subtitle); return p; }
module.exports = { Page, page, render, findBrowser, C, FAM, textW, wrapText, esc };
