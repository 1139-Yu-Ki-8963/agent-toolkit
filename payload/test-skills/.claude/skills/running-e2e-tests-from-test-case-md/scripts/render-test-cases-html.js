#!/usr/bin/env node
// テストケースの md 1 つから、テスト仕様書の画面と網羅表の画面を持つ 1 ファイルの HTML を書く。
// 使い方: node render-test-cases-html.js <書く HTML のパス> <テストケースの md のパス>
// 終了コード: 0 は書けた、1 は md を読めないか形が違うか書けない(標準エラーに「失敗:」)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');

const HEADER = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', '準備', '手順', '期待結果', '結果(合格、不合格、未実施)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const KEYS = ['id', 'target', 'viewpoint', 'check', 'technique', 'precondition', 'preparation', 'steps', 'expected', 'result', 'actual', 'date', 'tester', 'evidence'];
const HEADS = {
  '網羅': ['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'],
  '今回の状態': ['項目', '値'],
  '仕様のトレーサビリティ': ['行', '原文', '扱い', '決まり', '挙げた人', 'テストケース', '期待結果の導き方か理由'],
  'テスト技法の選定': ['テスト条件', '境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表'],
  '仮に決めた点': ['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘の番号'],
};
const REQUIRED = ['網羅', '仮に決めた点'];
const STAGES = ['単体', '結合', '総合'];
const QUALITIES = ['機能性', '相互運用性', 'セキュリティ', '信頼性', '使用性', '効率性', '保守性', '移植性'];
const AREAS = ['機能', 'データ', '状態', '操作'];
const AREA_LABEL = { 機能: '機能(働き)', データ: 'データ(値)', 状態: '状態(いつもと違う状況)', 操作: '操作(操作のしかた)' };
const TECHS = HEADS['テスト技法の選定'].slice(1);
const VALUE_KIND = { '境界の値': '境界値分析', '値のグループ(正しい値)': '同値分割法', '値のグループ(誤った値)': '同値分割法', '条件の組み合わせ': 'デシジョンテーブルテスト', '状態の移り変わり': '状態遷移テスト' };
const TESTER = 'テストを行う人';
const STAGE_ROWS = { 単体: ['機能性'], 結合: ['機能性', '相互運用性'], 総合: QUALITIES.filter(q => q !== '保守性') };
const STAGE_NOTE = {
  単体: '単体テストでは、1 つの画面が仕様どおりに動くかを見るので、機能性の行だけを見る。ほかの行は灰色にした。',
  結合: '結合テストでは、つながった画面と API が正しくやり取りするかを見るので、機能性と相互運用性の行を見る。ほかの行は灰色にした。',
  総合: '総合テストでは、システム全体を見るので、保守性を除く 7 つの行を見る。',
};
const TECH_NOTE = { 境界値分析: '境界値分析(境界の両側の 2 値)', 同値分割法: '同値分割法(値のまとまりごとに 1 つ)', デシジョンテーブルテスト: 'デシジョンテーブルテスト(条件の組み合わせの列ごとに 1 つ)', 状態遷移テスト: '状態遷移テスト(決まった移り変わりごとに 1 つ)' };
// 指摘の番号の一覧を、続く番号をまとめて書く(指摘-13〜16)
function joinFindings(list) {
  const ns = [...new Set(list)].map(x => +x.replace('指摘-', '')).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < ns.length;) { let j = i; while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++; out.push(j - i >= 2 ? '指摘-' + ns[i] + '〜' + ns[j] : ns.slice(i, j + 1).map(n => '指摘-' + n).join('、')); i = j + 1; }
  return out.join('、');
}

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(1); }
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function splitRow(line) {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue; }
    if (t[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

function parseMd(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { fail(file + ' を読めない(' + e.code + ')'); }
  const lines = text.split(/\r?\n/);
  const titleLine = lines.find(l => /^# /.test(l));
  if (!titleLine) fail(file + ' が 1 行目の見出し「# <工程>のテストケース」を持たない');
  const stage = titleLine.slice(2).trim().replace(/のテストケース$/, '');
  const meta = {};
  for (const l of lines) {
    const m = l.match(/^- (テストベース|確かめる範囲|テスト環境):\s*(.*)$/);
    if (m && !(m[1] in meta)) meta[m[1]] = m[2];
  }
  const sections = [{ heading: null, tables: [] }];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^## /.test(l)) { sections.push({ heading: l.slice(3).trim(), tables: [] }); i++; continue; }
    if (/^\|/.test(l) && i + 1 < lines.length && /^\|\s*-/.test(lines[i + 1])) {
      const head = splitRow(l);
      const rows = [];
      i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) { rows.push(splitRow(lines[i])); i++; }
      sections[sections.length - 1].tables.push({ head, rows });
      continue;
    }
    i++;
  }
  const main = sections[0].tables[0];
  if (!main || main.head.join('|') !== HEADER.join('|')) fail(file + ' のテストケースの表の見出しの行が 14 列の決まった形でない');
  const cases = main.rows.map(r => {
    if (r.length !== HEADER.length) fail(file + ' の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、14 個でない');
    const o = {};
    KEYS.forEach((k, j) => { o[k] = r[j]; });
    return o;
  });
  const sec = name => sections.find(s => s.heading === name);
  const table = name => {
    const s = sec(name);
    if (!s) { if (REQUIRED.includes(name)) fail(file + ' が、節「' + name + '」を持たない'); return null; }
    const t = s.tables[0];
    const want = HEADS[name];
    if (!t || t.head.join('|') !== want.join('|')) fail(file + ' の節「' + name + '」の表の見出しが「' + want.join('、') + '」でない');
    t.rows.forEach(r => { if (r.length !== want.length) fail(file + ' の節「' + name + '」の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、' + want.length + ' 個でない'); });
    return t.rows;
  };
  const otherTables = name => (sec(name) || { tables: [] }).tables;
  return {
    stage, base: meta['テストベース'] || '', range: meta['確かめる範囲'] || '', env: meta['テスト環境'] || '', cases,
    state: table('今回の状態'), coverage: table('網羅'), trace: table('仕様のトレーサビリティ'), techs: table('テスト技法の選定'),
    tmp: table('仮に決めた点'), missing: otherTables('足りない箇所')[0], outScope: otherTables('テストしない範囲')[0], read: otherTables('読んだ範囲'),
  };
}

// 「TC-001〜TC-004」「指摘-1〜指摘-9」を 1 件ずつに広げる
function expand(s, prefix) {
  const re = new RegExp(prefix + '(\\d+)(?:〜' + prefix + '(\\d+))?', 'g');
  const out = [];
  let m;
  while ((m = re.exec(String(s)))) {
    const a = +m[1], b = m[2] ? +m[2] : a, w = m[1].length;
    for (let n = a; n <= b && out.length < 500; n++) out.push(prefix + (prefix === 'TC-' ? String(n).padStart(w, '0') : n));
  }
  return out;
}
const tcLinks = s => expand(s, 'TC-').map(id => '<a class="mono" href="#' + id.toLowerCase() + '">' + id + '</a>').join(' ');
// 文の中の TC-番号、仮-番号、「画面の外:」に印を付ける
function rich(s) {
  return esc(s)
    .replace(/TC-\d+/g, id => '<a class="mono" href="#' + id.toLowerCase() + '">' + id + '</a>')
    .replace(/仮-\d+/g, t => '<span class="tmp">' + t + '</span>')
    .replace(/画面の外:/g, '<span class="off">画面の外</span>');
}
function numbered(s) {
  const map = new Map();
  const parts = String(s).split(/\s(?=\d+\.\s)/);
  for (const p of parts) { const m = p.match(/^(\d+)\.\s*(.*)$/); if (m) map.set(+m[1], m[2]); }
  return map;
}
const resultOf = c => c.result || '未実施';

function render(doc, out) {
  const st = Object.fromEntries((doc.state || []).map(r => [r[0], r[1]]));
  const tmpRows = doc.tmp;
  const tmpById = Object.fromEntries(tmpRows.map(r => [r[0], r]));
  const others = tmpRows.filter(r => r[3] !== TESTER);
  const byAsk = {};
  others.forEach(r => { byAsk[r[3]] = (byAsk[r[3]] || 0) + 1; });
  const tester = tmpRows.length - others.length;
  const affected = st['この工程に影響のある指摘'] ? expand(st['この工程に影響のある指摘'], '指摘-') : null;
  const resultCounts = {};
  doc.cases.forEach(c => { resultCounts[resultOf(c)] = (resultCounts[resultOf(c)] || 0) + 1; });
  const outDir = path.dirname(path.resolve(out));

  // ---------- 今回の状態 ----------
  let statePanel;
  if (!doc.state) {
    statePanel = '<section class="st"><div class="st-head"><h2>今回の状態</h2><span class="sub">この md は節「今回の状態」を持たない(古い形の md)</span></div></section>';
  } else {
    const first = /^1 回目/.test(st['回'] || '');
    const list = k => (st[k] && st[k] !== 'なし') ? expand(st[k], '指摘-') : [];
    const diff = first ? '<div class="sub">なし(この工程の 1 回目)</div>'
      : '<div><span class="num gone">' + list('消えた指摘').length + '</span> 件 消えた' + (list('消えた指摘').length ? '(' + esc(st['消えた指摘']) + ')' : '') + '</div>'
      + '<div><span class="num new">' + list('増えた指摘').length + '</span> 件 増えた' + (list('増えた指摘').length ? '(' + esc(st['増えた指摘']) + ')' : '') + ' ・ <b>' + list('残った指摘').length + '</b> 件 残った</div>'
      + '<div>仮に決めた点 ' + esc(st['仮に決めた点の件数'] || '') + '</div>';
    statePanel = `<section class="st" aria-label="今回の状態">
<div class="st-head"><h2>今回の状態</h2><span>${esc(st['回'] || '')}</span><span class="sub">${(st['前の回の md'] || 'なし') === 'なし' ? '前の回の md はない。' : '前の回の md は ' + esc(st['前の回の md']) + '。'}調べた候補は、${esc(st['調べた候補'] || '')}。</span></div>
<div class="st-row">
<div class="st-cell"><div class="lbl">前の回との差</div>${diff}</div>
<div class="st-cell"><div class="lbl">終わりの条件 1: この工程に影響のある指摘</div><div class="num">${affected ? affected.length : 0} <small>件</small></div>
<div><a href="テストベースへの指摘.html#${esc(doc.stage)}">${esc(doc.stage)}に影響のある指摘を見る</a></div>
<div class="note">0 件か、残りのすべてを「今回は直さない」と決めたら満たす。「今回は直さない」と決めた分は、スキルが記録しないので、この件数から引かない。影響の欄に「この工程のテストケースは当たらない」と書いた指摘も、この件数に入る。</div></div>
<div class="st-cell"><div class="lbl">終わりの条件 2: 残った仮に決めた点の確かめる相手</div><div class="num">${others.length} <small>件がテストを行う人以外</small></div>
<table class="who"><tbody>${Object.entries(byAsk).map(([k, v]) => '<tr><td>' + esc(k) + '</td><td>' + v + ' 件</td></tr>').join('')}<tr><td>${TESTER}</td><td>${tester} 件</td></tr></tbody></table>
<div class="note">テストを行う人以外が 0 件になったら満たす。</div></div>
</div>
<div class="st-foot">この画面は、確定してよいかを判定しない。2 つの条件を見て、確定とチャットで伝えるかは、確認する人が決める。</div>
</section>`;
  }

  // ---------- テストケースのカード ----------
  const cards = doc.cases.map(c => {
    const steps = numbered(c.steps), exp = numbered(c.expected);
    const nums = [...new Set([...steps.keys(), ...exp.keys()])].sort((a, b) => a - b);
    const rows = nums.length
      ? nums.map(n => '<tr><td class="mono dim">' + n + '</td><td>' + rich(steps.get(n) || '') + '</td><td>' + (exp.has(n) ? rich(exp.get(n)) : '<span class="faint">この手順では見ない</span>') + '</td></tr>').join('')
      : '<tr><td class="mono dim">1</td><td>' + rich(c.steps) + '</td><td>' + rich(c.expected) + '</td></tr>';
    const used = [...new Set([c.precondition, c.preparation, c.steps, c.expected].join(' ').match(/仮-\d+/g) || [])];
    const tmpHtml = used.length ? '<div class="tmpbox"><div class="lbl warn">仕様に書かれていない点(このテストケースで仮に決めたこと)</div><ul>' + used.map(t => {
      const r = tmpById[t];
      return '<li><span class="tmp">' + t + '</span> ' + (r ? esc(r[1]) + '。' + esc(r[2]) + '。<span class="sub">確かめる相手: ' + esc(r[3]) + (r[4] && r[4] !== 'なし' ? '(<a href="テストベースへの指摘.html#' + esc(r[4]) + '">' + esc(r[4]) + '</a>)' : '') + '</span>' : '<span class="sub">節「仮に決めた点」にない</span>') + '</li>';
    }).join('') + '</ul></div>' : '';
    const dash = v => v ? esc(v) : '—';
    return `<article id="${esc(c.id.toLowerCase())}" class="card">
<header><span class="mono">${esc(c.id)}</span><h3>${esc(c.check)}</h3><span class="pill r-${esc(resultOf(c))}">${esc(resultOf(c))}</span></header>
<dl class="grid3"><div><dt>対象</dt><dd>${esc(c.target.split('/').join(' / '))}</dd></div><div><dt>テスト観点</dt><dd>${esc(c.viewpoint)}</dd></div><div><dt>テスト技法</dt><dd>${esc(c.technique)}</dd></div>
<div><dt>1. 準備</dt><dd>${rich(c.preparation)}</dd></div><div class="span2"><dt>2. 前提条件</dt><dd>${rich(c.precondition)}</dd></div></dl>
<table class="tbl"><thead><tr><th style="width:56px">No.</th><th>手順</th><th style="width:48%">期待結果</th></tr></thead><tbody>${rows}</tbody></table>
${tmpHtml}
<dl class="grid4 res"><div><dt>実際の結果</dt><dd>${dash(c.actual)}</dd></div><div><dt>実施日</dt><dd>${dash(c.date)}</dd></div><div><dt>実施者</dt><dd>${dash(c.tester)}</dd></div><div><dt>証跡と不具合の番号</dt><dd>${dash(c.evidence)}</dd></div></dl>
</article>`;
  }).join('\n');

  const spec = `<div class="view" id="v-spec">
<div><h1>${esc(doc.stage)}テスト仕様書</h1><p class="sub">${doc.range ? esc(doc.range) : 'テストベース: ' + esc(doc.base)}</p></div>
${statePanel}
<div class="box grid3 read">
<div><div class="b">読み方 <span class="role">確認する人(くり返しの間)</span></div><ol>
<li>上の「今回の状態」で、前の回との差を見る。</li>
<li><a href="テストベースへの指摘.html">テストベースへの指摘</a>で直し方の案を、<a href="#coverage">網羅表</a>で見送った所と仕様にない所を見る。</li>
<li>テストケースごとに、確かめることと期待結果が仕様のとおりかを見る。</li>
<li>見つけた誤りを分ける。テストベースの誤りは、テストベースを直す。AI の作り方の誤りは、チャットで伝える。今回は直さないものは、そのままにする。</li>
<li>テストベースを直したら、スキルを流し直す。この md は次の回に作り直すので、手で直さない。</li></ol></div>
<div><div class="b">読み方 <span class="role">テストを行う人(確定のあと)</span></div><ol>
<li>「準備」のものを用意する。</li><li>「前提条件」の状態にする。</li><li>手順を 1 から順に行い、同じ番号の期待結果と合うかを見る。</li><li>結果を、テストケースの md の結果の列に書く。</li></ol></div>
<div class="sub legend"><div><span class="tmp">仮-1</span> 仕様に書かれていないので、仮に決めた点。中身と確かめる相手は、各テストケースの下にある。</div><div><span class="off">画面の外</span> 受信箱、API の応答、会員の状態のような、画面でない所で確かめる結果。</div><div>指摘-番号は、<a href="テストベースへの指摘.html">テストベースへの指摘</a>の番号。直し方の案は、そちらにある。</div></div>
</div>
<dl class="facts"><div><dt>テストベース</dt><dd>${esc(doc.base)}</dd></div><div><dt>テスト環境</dt><dd>${doc.env ? esc(doc.env) : '<span class="sub">実施するときに書く</span>'}</dd></div><div><dt>テストケース</dt><dd>${doc.cases.length} 件</dd></div><div><dt>結果</dt><dd>${Object.entries(resultCounts).map(([k, v]) => '<span class="pill r-' + esc(k) + '">' + esc(k) + ' ' + v + '</span>').join(' ') || '—'}</dd></div></dl>
<section class="box0"><div class="scroll"><table class="tbl"><thead><tr><th>ID</th><th>確かめること</th><th>対象</th><th>結果</th></tr></thead><tbody>
${doc.cases.map(c => '<tr><td class="mono"><a href="#' + esc(c.id.toLowerCase()) + '">' + esc(c.id) + '</a></td><td>' + esc(c.check) + '</td><td>' + esc(c.target.split('/').join(' / ')) + '</td><td><span class="pill r-' + esc(resultOf(c)) + '">' + esc(resultOf(c)) + '</span></td></tr>').join('') || '<tr><td colspan="4" class="sub">テストケースはありません</td></tr>'}
</tbody></table></div></section>
${cards}
</div>`;

  // ---------- 網羅表 ----------
  const trace = doc.trace || [];
  const lineKeys = [...new Set(trace.map(r => r[0]))];
  const kindOfLine = {};
  trace.forEach(r => { kindOfLine[r[0]] = r[2]; });
  const kindCount = {};
  Object.values(kindOfLine).forEach(k => { kindCount[k] = (kindCount[k] || 0) + 1; });
  const cells = {};
  doc.coverage.filter(r => r[1] === 'テスト観点').forEach(r => {
    const m = r[0].match(/^(.*)\(([^×()]+?)\s*×\s*([^()]+?)\)$/);
    if (!m) return;
    const key = m[2].trim() + '|' + m[3].trim();
    (cells[key] = cells[key] || []).push({ name: m[1].trim(), cases: r[2], mark: r[3], reason: r[4] });
  });
  const seen = Object.keys(cells).length;
  const okCells = Object.values(cells).filter(v => v.some(x => x.mark === '○')).length;
  const usedTechs = TECHS.filter((t, j) => (doc.techs || []).some(r => /^使った/.test(r[j + 1])));
  // 仕様のカード: 見出しと空の行は、決まりを含まない行に入れる
  const specGroups = {};
  Object.values(kindOfLine).forEach(k => { const g = (k === '見出し' || k === '空の行' || k === '決まりを含まない') ? '決まりを含まない' : k.replace(/^別の工程で扱う.*$/, '別の工程で扱う'); specGroups[g] = (specGroups[g] || 0) + 1; });
  const specOrder = Object.keys(specGroups).sort((a, b) => (a === '決まりを挙げた' ? -1 : b === '決まりを挙げた' ? 1 : a === '決まりを含まない' ? 1 : b === '決まりを含まない' ? -1 : 0));
  const specText = specOrder.map(k => esc(k) + (/候補$/.test(k) ? 'の行 ' : '行 ') + specGroups[k]).join('、');
  const seenRows = QUALITIES.filter(q => AREAS.some(a => cells[q + '|' + a]));
  const rowsText = seenRows.length === 7 && !seenRows.includes('保守性') ? '保守性を除く 7 行' : seenRows.join('と') + 'の行';
  const gapFindings = joinFindings(Object.values(cells).filter(v => !v.some(x => x.mark === '○')).flatMap(v => v.flatMap(x => (x.reason.match(/指摘-\d+/g) || []))));
  const notUsed = TECHS.filter(t => !usedTechs.includes(t) && (doc.techs || []).some(rw => !/^掛けない/.test(rw[TECHS.indexOf(t) + 1])));
  const cantUse = notUsed.filter(t => (doc.techs || []).some(rw => /^使えなかった/.test(rw[TECHS.indexOf(t) + 1])));
  const skipped = notUsed.length - cantUse.length;
  const techRest = [skipped ? '見送った ' + skipped + ' 技法' : '', cantUse.length ? '使えなかった ' + cantUse.length + ' 技法' : ''].filter(Boolean).join('と、');
  const card = (label, big, unit, text) => '<div class="box"><div class="lbl">' + label + '</div><div class="big">' + big + ' <span>' + unit + '</span></div><div>' + text + '</div></div>';
  const traceHtml = (() => {
    if (!doc.trace) return '<p class="sub">この md は節「仕様のトレーサビリティ」を持たない(古い形の md)。</p>';
    const out = [];
    for (let k = 0; k < trace.length;) {
      let n = 1;
      while (k + n < trace.length && trace[k + n][0] === trace[k][0]) n++;
      const grp = trace.slice(k, k + n);
      const [line, src, kind] = grp[0];
      const ln = line.replace(/^.*:(\d+)$/, '$1');
      const cls = kind === '決まりを挙げた' ? 'k-rule' : (kind === '見出し' || kind === '空の行' || kind === '決まりを含まない' || kind === '候補の外') ? 'k-none' : 'k-other';
      grp.forEach((r, j) => {
        const head = j === 0 ? '<td class="ln" rowspan="' + n + '" title="' + esc(line) + '">' + esc(ln) + '</td><td class="src" rowspan="' + n + '">' + esc(src) + '</td><td class="' + cls + '" rowspan="' + n + '">' + esc(kind) + '</td>' : '';
        if (kind === '決まりを挙げた') out.push('<tr>' + head + '<td>' + esc(r[3]) + '</td><td>' + esc(r[4]) + '</td><td>' + (r[5] === 'なし' ? '<span class="miss">なし</span>' : tcLinks(r[5])) + '</td><td>' + rich(r[6]) + '</td></tr>');
        else out.push('<tr>' + head + '<td colspan="4" class="sub">' + rich(r[6]) + '</td></tr>');
      });
      k += n;
    }
    return '<div class="scroll"><table class="mx wide"><thead><tr><th>行</th><th style="width:30%">原文</th><th style="width:13%">扱い</th><th style="width:20%">決まり</th><th>挙げた人</th><th>テストケース</th><th style="width:20%">期待結果の導き方</th></tr></thead><tbody>' + out.join('') + '</tbody></table></div>';
  })();
  const qualityRows = QUALITIES.map(q => {
    const has = AREAS.some(a => cells[q + '|' + a]);
    const later = STAGES.filter(x => x !== doc.stage && STAGE_ROWS[x].includes(q));
    if (!has) return '<tr><th class="offc">' + q + '</th><td class="offc" colspan="4">' + (q === '保守性' ? 'どの工程でも見ない(保守性は、このスキルのブラックボックステストの外)' : 'この工程では見ない' + (later.length ? '(' + later.join('と') + 'で見る)' : '')) + '</td></tr>';
    let prev = null;
    return '<tr><th>' + q + '</th>' + AREAS.map(a => {
      const v = cells[q + '|' + a];
      if (!v) { prev = null; return '<td class="offc">この工程では見ない</td>'; }
      const ok = v.some(x => x.mark === '○');
      const key = ok ? null : v.map(x => x.name + '|' + x.reason).join('/');
      const same = key && key === prev;
      prev = key;
      if (same) return '<td class="nospec">同上(' + joinFindings(v.flatMap(x => x.reason.match(/指摘-\d+/g) || [])) + ')</td>';
      return '<td class="' + (ok ? 'covered' : 'nospec') + '">' + v.map(x => ok ? '<div class="sub">' + esc(x.name) + '</div>' + tcLinks(x.cases) : '<div class="small">' + esc(x.name) + '</div>' + rich(x.reason)).join('') + '</td>';
    }).join('') + '</tr>';
  }).join('');
  const techHtml = (() => {
    if (!doc.techs) return '<p class="sub">この md は節「テスト技法の選定」を持たない(古い形の md)。</p>';
    const rows = doc.techs.map((r, ri) => {
      if (r.slice(1).every(c => /^掛けない/.test(c))) return '<tr><th>' + esc(r[0]) + '</th><td class="skip" colspan="5"><b>技法を掛けない</b>: ' + rich(r[1].replace(/^掛けない:\s*/, '')) + '</td></tr>';
      return '<tr><th>' + esc(r[0]) + '</th>' + r.slice(1).map((c, ci) => {
        const above = ri > 0 ? doc.techs[ri - 1][ci + 1] : null;
        if (above && above === c && !/^(使った|掛けない)/.test(c)) c = c.replace(/^(見送った|使えなかった):.*$/, '$1: 同上');
        const m = c.match(/^(使った|見送った|使えなかった|掛けない):\s*(.*)$/);
        const k = m ? m[1] : '';
        const cls = k === '使った' ? 'use' : k === '使えなかった' ? 'nospec' : 'skip';
        return '<td class="' + cls + '">' + (k === '使った' || k === '使えなかった' ? '<b>' + k + '</b>' : esc(k)) + (m ? ': ' + rich(m[2]) : rich(c)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<div class="scroll"><table class="mx wide"><thead><tr><th style="width:14%">テスト条件</th>' + TECHS.map(t => '<th>' + t + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  })();
  const values = {};
  doc.coverage.filter(r => VALUE_KIND[r[1]]).forEach(r => { (values[VALUE_KIND[r[1]]] = values[VALUE_KIND[r[1]]] || []).push(r); });
  const valuesHtml = Object.keys(values).length ? '<div class="scroll"><table class="mx"><thead><tr><th>技法</th><th>技法が求める値</th><th>テストケース</th></tr></thead><tbody>' + Object.entries(values).map(([t, rs]) => rs.map((r, j) => '<tr>' + (j === 0 ? '<td rowspan="' + rs.length + '">' + (TECH_NOTE[t] || t) + '</td>' : '') + '<td>' + esc(r[0]) + (r[1].startsWith('値のグループ') ? '<span class="sub">' + esc(r[1].replace('値のグループ', '')) + '</span>' : '') + '</td><td>' + (r[3] === '○' ? tcLinks(r[2]) : '<span class="miss">なし</span> ' + rich(r[4])) + '</td></tr>').join('')).join('') + '</tbody></table></div>' : '<p class="sub">技法が求める値はない(技法を掛けていない)。</p>';
  const simple = (t, empty) => t && t.rows.length ? '<div class="scroll"><table class="mx"><thead><tr>' + t.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + t.rows.map(r => '<tr>' + r.map(x => '<td>' + rich(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="sub">' + empty + '</p>';
  const units = doc.missing ? { head: ['単位', '理由'], rows: doc.missing.rows.filter(r => /^工程の単位:/.test(r[0])).map(r => [r[0].replace(/^工程の単位:\s*/, ''), r[1] + (r[3] && r[3] !== 'なし' ? '(' + r[3] + ')' : '')]) } : null;
  const candT = doc.read[1];
  const cands = candT ? { head: ['候補', '書かれている所', '中身の濃さ'], rows: candT.rows.filter(r => /テストケースにしていない/.test(r[3])).map(r => r.slice(0, 3)) } : null;

  const coverage = `<div class="view" id="v-coverage" hidden>
<div><h1>${esc(doc.stage)}テストの網羅表</h1><p class="sub">人が確かめるのは、仕様、テスト観点、テスト技法の 3 つ。どれも全部を並べ、テストケースにしたもの、見送ったものと理由を示す。</p></div>
<div class="grid3">
${card('1. 仕様', lineKeys.length, '行を全部見た', specText || '—')}
${card('2. テスト観点', 32, 'マス(品質特性 8 × 領域 4)', 'この工程で見るのは ' + seen + ' マス(' + rowsText + ')。確かめた ' + okCells + '、仕様に決まりがない ' + (seen - okCells) + (gapFindings ? '(' + gapFindings + ')' : '') + '。見ない ' + (32 - seen))}
${card('3. テスト技法', usedTechs.length, '/ 5 技法を使った', (usedTechs.join('、') || 'なし') + (techRest ? '。' + techRest + 'は、理由つき' : ''))}
</div>
<section><h2>1. 仕様のトレーサビリティ</h2><p class="sub">テストベース ${esc(doc.base)} の全行を、1 行ずつ並べる。行ごとに、挙げた決まり、確かめるテストケース、期待結果の導き方を書く。決まりは 2 人の突き合わせ役がそれぞれ挙げ、2 人とも挙げた決まりに「2 人」と書く。人は、左の原文と見比べて、拾い漏れがないかを確かめる。</p>${traceHtml}</section>
<section><h2>2. テスト観点表(全量)</h2><p class="sub">縦が品質特性の 8 つ、横が領域の 4 つ。マスごとに、観点と、テストケースを書く。${esc(STAGE_NOTE[doc.stage] || '')}緑は確かめたマス、黄色は仕様に決まりがなく作れなかったマス、灰色はこの工程で見ないマス。</p>
<div class="scroll"><table class="mx wide"><thead><tr><th style="width:11%">品質特性 \\ 領域</th>${AREAS.map(a => '<th style="width:22%">' + AREA_LABEL[a] + '</th>').join('')}</tr></thead><tbody>${qualityRows}</tbody></table></div></section>
<section><h2>3. テスト技法の選定</h2><p class="sub">テスト条件ごとに、このスキルが使う 5 つの技法の全部を並べ、使ったか、見送ったか、使えなかったかと、理由を書く。技法の全量は、スキルの章「テスト技法の選び方」が決める。経験ベースの技法(エラー推測など)は、このスキルのテストしない範囲。</p>${techHtml}
<h3>使った技法が求める値と、テストケース</h3>${valuesHtml}</section>
<section><h2>4. テストしない範囲と、テストケースにしていないもの</h2>${simple(doc.outScope, 'なし')}
<h3>テストできなかった単位</h3>${simple(units, 'なし')}
<h3>読んだが、今回テストケースにしていない候補</h3>${simple(cands, 'なし(読んだ候補は、すべてテストケースにした)')}</section>
</div>`;

  const stageNav = STAGES.map(s => '<a href="' + (s === doc.stage ? '#spec' : 'テストケース-' + s + '.html') + '"' + (s === doc.stage ? ' class="on"' : '') + '>' + s + '</a>').join('');
  const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.stage)}テスト仕様書</title>
<style>
:root{--bg:#f5f6f8;--card:#fff;--fg:#1c2430;--muted:#566273;--faint:#8a94a3;--line:#d9dee6;--head:#eef1f5;--accent:#2f5d8a;--accent-bg:#e3ecf6;--ok:#1d7a4a;--ok-bg:#e2f3ea;--warn:#7a4f00;--warn-bg:#fbf0d9;--warn-bg2:#fdf6e7;--ng:#b3261e;--off-bg:#f0f1f4}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#15181d;--card:#1d2127;--fg:#e4e7ec;--muted:#a3acb8;--faint:#7c8694;--line:#343a44;--head:#252a32;--accent:#8db4e2;--accent-bg:#22324a;--ok:#6fd19a;--ok-bg:#1c3328;--warn:#f0c46b;--warn-bg:#3a3018;--warn-bg2:#2f2915;--ng:#ff8a80;--off-bg:#22262d;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#15181d;--card:#1d2127;--fg:#e4e7ec;--muted:#a3acb8;--faint:#7c8694;--line:#343a44;--head:#252a32;--accent:#8db4e2;--accent-bg:#22324a;--ok:#6fd19a;--ok-bg:#1c3328;--warn:#f0c46b;--warn-bg:#3a3018;--warn-bg2:#2f2915;--ng:#ff8a80;--off-bg:#22262d;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.7 "Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,sans-serif}
a{color:var(--accent)}
.page{max-width:1180px;margin:0 auto;padding:24px max(16px,env(safe-area-inset-right,0px)) 64px max(16px,env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:20px}
.view{display:flex;flex-direction:column;gap:20px}.view[hidden]{display:none}
.topnav{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between}
.topnav nav{display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card)}
.topnav a{padding:6px 16px;color:var(--muted);text-decoration:none}.topnav a.on{background:var(--accent);color:#fff;font-weight:500}
h1{margin:0;font-size:28px;line-height:1.3}h2{margin:0 0 8px;font-size:20px}h3{margin:12px 0 6px;font-size:15px}
.sub{color:var(--muted);font-size:14px}.small{font-size:12px}.faint{color:var(--faint)}.dim{color:var(--muted)}.b{font-weight:700;margin-bottom:4px}
.lbl{font-size:12px;color:var(--muted);letter-spacing:.04em}.lbl.warn{color:var(--warn);font-weight:500}
.mono{font-family:ui-monospace,"SF Mono",Menlo,monospace;font-size:13px;white-space:nowrap}
.box,.box0,.card,.st{background:var(--card);border:1px solid var(--line);border-radius:8px}.box{padding:14px 18px}.box0,.card,.st{overflow:hidden}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 28px}.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 24px}
.read ol{margin:0;padding-left:1.4em;font-size:14px}.legend{display:flex;flex-direction:column;gap:6px}
.role{font-size:12px;font-weight:500;color:var(--accent);background:var(--accent-bg);border-radius:4px;padding:1px 8px;white-space:nowrap}
.tmp{font-family:ui-monospace,Menlo,monospace;font-size:12px;background:var(--warn-bg);color:var(--warn);border-radius:4px;padding:0 4px;white-space:nowrap}
.off{font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:0 4px;margin-right:4px;white-space:nowrap}
.pill{display:inline-block;font-size:12px;font-weight:500;padding:1px 10px;border-radius:999px;background:var(--head);color:var(--muted);white-space:nowrap}
.pill.r-合格{background:var(--ok-bg);color:var(--ok)}.pill.r-不合格{background:var(--warn-bg);color:var(--ng)}
.facts{margin:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:8px;overflow:hidden}
.facts>div{background:var(--card);padding:10px 16px}.facts dt,dl dt{font-size:12px;color:var(--muted)}dl dd{margin:2px 0 0}
.scroll{overflow-x:auto}
.tbl{width:100%;border-collapse:collapse;font-size:14px}.tbl th{font-size:12px;font-weight:500;color:var(--muted);text-align:left;background:var(--head);padding:8px 14px;border-bottom:1px solid var(--line)}.tbl td{padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:top}
.card header{display:flex;gap:12px;align-items:baseline;padding:14px 20px;border-bottom:1px solid var(--line)}.card h3{margin:0;font-size:17px;flex:1}
.card>dl{margin:0;padding:14px 20px}.span2{grid-column:span 2}
.tmpbox{background:var(--warn-bg2);border-top:1px solid var(--line);padding:12px 20px;font-size:14px}.tmpbox ul{margin:4px 0 0;padding-left:1.2em}
.res{border-top:1px dashed var(--line);font-size:14px}
.st-head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;padding:12px 18px;border-bottom:1px solid var(--line)}.st-head h2{margin:0;font-size:16px}
.st-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--line)}.st-cell{background:var(--card);padding:12px 18px;display:flex;flex-direction:column;gap:4px;min-width:0;font-size:14px}
.st-foot{padding:10px 18px;border-top:1px solid var(--line);font-size:13px;color:var(--muted)}
.num{font-size:24px;font-weight:700;line-height:1.2}.num small{font-size:14px;font-weight:400;color:var(--muted)}.gone{color:var(--ok)}.new{color:var(--ng)}
.note{font-size:12px;color:var(--muted)}
.who{width:100%;border-collapse:collapse;font-size:13px}.who td{padding:2px 0;border-bottom:1px dashed var(--line)}.who td:last-child{text-align:right}
.big{font-size:26px;font-weight:700}.big span{font-size:15px;font-weight:400;color:var(--muted)}
.mx{border-collapse:collapse;font-size:13.5px;background:var(--card);width:100%}.mx.wide{min-width:1000px}
.mx th,.mx td{border:1px solid var(--line);padding:7px 10px;vertical-align:top;text-align:left}.mx thead th{background:var(--head);font-size:12px;font-weight:500;color:var(--muted)}
.ln{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:var(--muted);text-align:right}.src{font-family:ui-monospace,Menlo,monospace;font-size:12.5px}
.k-rule{color:var(--ok);font-weight:500}.k-other{color:var(--accent)}.k-none{color:var(--faint)}
.covered,.use{background:var(--ok-bg)}.nospec{background:var(--warn-bg);color:var(--warn)}.skip{color:var(--muted)}.offc{background:var(--off-bg);color:var(--faint)}
.miss{color:var(--ng);font-weight:500}
@media (max-width:760px){.grid3,.grid4,.facts,.st-row{grid-template-columns:1fr}.span2{grid-column:auto}}
</style></head><body>
<div class="page">
<div class="topnav"><nav aria-label="工程">${stageNav}</nav>
<nav aria-label="ページ"><a href="テストベースへの指摘.html">テストベースへの指摘</a><a href="#coverage" data-v="coverage">網羅表</a><a href="#spec" data-v="spec">テスト仕様書</a></nav></div>
${spec}
${coverage}
</div>
<script>
function show(){var h=location.hash.slice(1);var cov=h==='coverage';document.getElementById('v-coverage').hidden=!cov;document.getElementById('v-spec').hidden=cov;
document.querySelectorAll('[data-v]').forEach(function(a){a.classList.toggle('on',a.dataset.v===(cov?'coverage':'spec'));});
if(/^tc-/.test(h)){var el=document.getElementById(h);if(el)el.scrollIntoView();}else{window.scrollTo(0,0);}}
window.addEventListener('hashchange',show);show();
</script></body></html>
`;
  try { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(out, html); } catch (e) { fail(out + ' を書けない(' + e.code + ')'); }
}

const args = process.argv.slice(2);
if (args.length !== 2) { process.stderr.write('使い方: node render-test-cases-html.js <書く HTML のパス> <テストケースの md のパス>\n'); process.exit(2); }
const doc = parseMd(args[1]);
render(doc, args[0]);
process.stdout.write('書いた: ' + args[0] + '(テストケース ' + doc.cases.length + ' 件、網羅の行 ' + doc.coverage.length + ' 件)\n');
