#!/usr/bin/env node
// 経験ベースのテストケースの md 1 本から、同じ名前の .html に、テスト仕様書と網羅表の 2 つの画面を持つ 1 ファイルの HTML を書く。
// 使い方: node render-html.js <テストケースの md のパス>
// 終了コード: 0 は書けた、1 は md を読めないか形が違うか HTML を書けない(標準エラーに「失敗:」)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');

const NAME_RE = /^テストケース-(単体|結合|総合)-経験ベース(?:-\d+)?\.md$/;
const HEADER = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', '準備', '手順', '期待結果', '結果(合格、不合格、未実施)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const KEYS = ['id', 'target', 'viewpoint', 'check', 'technique', 'precondition', 'preparation', 'steps', 'expected', 'result', 'actual', 'date', 'tester', 'evidence'];
const HEADS = {
  '今回の状態': ['項目', '値'],
  '網羅': ['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'],
  '仕様のトレーサビリティ': ['行', '原文', '扱い', '決まり', '挙げた人', 'テストケース', '期待結果の導き方か理由'],
  '経験ベースの技法の選定': ['テスト条件', 'エラー推測', 'チェックリストベースのテスト', '探索的テスト'],
  '仮に決めた点': ['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘の番号'],
  '足りない箇所': ['技法と項目', 'テストベースのどこに書かれていなかったか(見た資料と節)', '確かめる相手', '指摘の番号'],
  'テストしない範囲': ['範囲の外と決めたもの', '理由'],
};
const REQUIRED = ['網羅', '仮に決めた点'];
const TECHS = HEADS['経験ベースの技法の選定'].slice(1);
const KINDS = ['誤りの型', 'チェックリストの項目', 'テストチャーター'];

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
  const meta = {};
  for (const l of lines) {
    const m = l.match(/^- (テストベース|確かめる範囲|テスト環境):\s*(.*)$/);
    if (m && !(m[1] in meta)) meta[m[1]] = m[2];
  }
  const sections = [{ heading: null, tables: [] }];
  for (let i = 0; i < lines.length; i++) {
    if (/^## /.test(lines[i])) { sections.push({ heading: lines[i].slice(3).trim(), tables: [] }); continue; }
    if (!(/^\|/.test(lines[i]) && i + 1 < lines.length && /^\|\s*-/.test(lines[i + 1]))) continue;
    const head = splitRow(lines[i]);
    const rows = [];
    for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(splitRow(lines[i]));
    sections[sections.length - 1].tables.push({ head, rows });
    i--;
  }
  const main = sections[0].tables[0];
  if (!main || main.head.join('|') !== HEADER.join('|')) fail(file + ' のテストケースの表の見出しの行が 14 列の決まった形でない');
  const cases = main.rows.map(r => {
    if (r.length !== HEADER.length) fail(file + ' の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、14 個でない');
    return Object.fromEntries(KEYS.map((k, j) => [k, r[j]]));
  });
  const sec = name => sections.find(s => s.heading === name);
  const table = name => {
    const s = sec(name);
    if (!s) { if (REQUIRED.includes(name)) fail(file + ' が、節「' + name + '」を持たない'); return null; }
    const t = s.tables[0];
    const want = HEADS[name];
    if (!t || t.head.join('|') !== want.join('|')) fail(file + ' の節「' + name + '」の表の見出しが「' + want.join('、') + '」でない');
    t.rows.forEach(r => { if (r.length !== want.length) fail(file + ' の節「' + name + '」の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、' + want.length + ' 個でない'); });
    return t;
  };
  const tables = Object.fromEntries(Object.keys(HEADS).map(k => [k, table(k)]));
  const stage = path.basename(file).match(NAME_RE)[1];
  return { stage, file: path.basename(file), base: meta['テストベース'] || '', range: meta['確かめる範囲'] || '', env: meta['テスト環境'] || '', cases, tables, read: (sec('読んだ範囲') || { tables: [] }).tables };
}

// 文の中の TC-番号、仮-番号、「画面の外:」に印を付ける(md にない TC-番号は、リンクにしない)
let CUR_IDS = new Set();
let STAGE = '';
const tcId = id => STAGE + '-' + id.toLowerCase();
const tcA = id => CUR_IDS.has(id) ? '<a class="mono" href="#' + esc(tcId(id)) + '">' + id + '</a>' : '<span class="mono miss" title="この md にないテストケース">' + id + '</span>';
const R = s => esc(s).replace(/TC-\d+/g, tcA).replace(/仮-\d+/g, t => '<span class="tmp">' + t + '</span>').replace(/画面の外:/g, '<span class="off">画面の外</span>');
function numbered(s) {
  const map = new Map();
  for (const p of String(s).split(/\s(?=\d+\.\s)/)) { const m = p.match(/^(\d+)\.\s*(.*)$/); if (m) map.set(+m[1], m[2]); }
  return map;
}
const resultOf = c => c.result || '未実施';
const splitBases = s => String(s || '').split('、').map(x => x.trim()).filter(Boolean);
const simple = (t, empty, wide) => t && t.rows.length ? '<div class="scroll"><table class="mx' + (wide ? ' wide' : '') + '"><thead><tr>' + t.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + t.rows.map(r => '<tr>' + r.map(x => '<td>' + R(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="sub">' + empty + '</p>';

function renderSpec(doc) {
  const S = doc.stage;
  const tmpById = Object.fromEntries(((doc.tables['仮に決めた点'] || {}).rows || []).map(r => [r[0], r]));
  const counts = {};
  doc.cases.forEach(c => { counts[resultOf(c)] = (counts[resultOf(c)] || 0) + 1; });
  const st = doc.tables['今回の状態'];
  const statePanel = st ? '<section class="st" aria-label="今回の状態"><div class="st-head"><h2>今回の状態</h2></div><dl class="facts">' + st.rows.map(r => '<div><dt>' + esc(r[0]) + '</dt><dd>' + R(r[1]) + '</dd></div>').join('') + '</dl></section>' : '<p class="sub">この md は節「今回の状態」を持たない。</p>';
  const cards = doc.cases.map(c => {
    const steps = numbered(c.steps), exp = numbered(c.expected);
    const nums = [...new Set([...steps.keys(), ...exp.keys()])].sort((a, b) => a - b);
    const rows = nums.length ? nums.map(k => '<tr><td class="mono dim">' + k + '</td><td>' + R(steps.get(k) || '') + '</td><td>' + (exp.has(k) ? R(exp.get(k)) : '<span class="faint">この手順では見ない</span>') + '</td></tr>').join('') : '<tr><td class="mono dim">1</td><td>' + R(c.steps) + '</td><td>' + R(c.expected) + '</td></tr>';
    const used = [...new Set([c.precondition, c.preparation, c.steps, c.expected].join(' ').match(/仮-\d+/g) || [])];
    const tmpHtml = used.length ? '<div class="tmpbox"><div class="lbl warn">仕様に書かれていない点(このテストケースで仮に決めたこと)</div><ul>' + used.map(t => '<li><span class="tmp">' + t + '</span> ' + (tmpById[t] ? esc(tmpById[t][1]) + '。' + esc(tmpById[t][2]) + '。<span class="sub">確かめる相手: ' + esc(tmpById[t][3]) + '</span>' : '<span class="sub">節「仮に決めた点」にない</span>') + '</li>').join('') + '</ul></div>' : '';
    const dash = v => v ? esc(v) : '—';
    return '<article id="' + esc(tcId(c.id)) + '" class="card"><header><span class="mono">' + esc(c.id) + '</span><h3>' + esc(c.check) + '</h3><span class="pill r-' + esc(resultOf(c)) + '">' + esc(resultOf(c)) + '</span></header>'
      + '<dl class="grid3"><div><dt>対象</dt><dd>' + esc(c.target.split('/').join(' / ')) + '</dd></div><div><dt>テスト観点</dt><dd>' + esc(c.viewpoint) + '</dd></div><div><dt>テスト技法</dt><dd>' + esc(c.technique) + '</dd></div><div><dt>1. 準備</dt><dd>' + R(c.preparation) + '</dd></div><div class="span2"><dt>2. 前提条件</dt><dd>' + R(c.precondition) + '</dd></div></dl>'
      + '<table class="tbl"><thead><tr><th style="width:56px">No.</th><th>手順</th><th style="width:48%">期待結果</th></tr></thead><tbody>' + rows + '</tbody></table>' + tmpHtml
      + '<dl class="grid4 res"><div><dt>実際の結果</dt><dd>' + dash(c.actual) + '</dd></div><div><dt>実施日</dt><dd>' + dash(c.date) + '</dd></div><div><dt>実施者</dt><dd>' + dash(c.tester) + '</dd></div><div><dt>証跡と不具合の番号</dt><dd>' + dash(c.evidence) + '</dd></div></dl></article>';
  }).join('\n');
  const list = doc.cases.map(c => '<tr><td class="mono"><a href="#' + esc(tcId(c.id)) + '">' + esc(c.id) + '</a></td><td>' + esc(c.check) + '</td><td>' + esc(c.technique) + '</td><td><span class="pill r-' + esc(resultOf(c)) + '">' + esc(resultOf(c)) + '</span></td></tr>').join('') || '<tr><td colspan="4" class="sub">テストケースはありません</td></tr>';
  return '<div class="view" id="spec-' + esc(S) + '" hidden><div><h1>' + esc(S) + 'の経験ベースのテスト仕様書</h1>' + (doc.range ? '<p class="sub">' + esc(doc.range) + '</p>' : '') + '<p class="sub">md: ' + esc(doc.file) + '</p></div>\n' + statePanel
    + '\n<div class="box grid3 read"><div><div class="b">読み方 <span class="role">テストを行う人</span></div><ol><li>「準備」のものを用意する。</li><li>「前提条件」の状態にする。</li><li>手順を 1 から順に行い、同じ番号の期待結果と合うかを見る。探索的テストは、手順のチャーターの目的と範囲を、時間の枠の中で探索する。</li><li>結果を、テストケースの md の結果の列に書く。</li></ol></div>'
    + '<div class="sub legend span2"><div><span class="tmp">仮-1</span> 仕様に書かれていないので、仮に決めた点。中身と確かめる相手は、各テストケースの下にある。</div><div><span class="off">画面の外</span> 受信箱、API の応答のような、画面でない所で確かめる結果。</div><div>この HTML は、ブラックボックステストの「テスト仕様書.html」に入らない。</div></div></div>'
    + '\n<dl class="facts"><div><dt>テストベース</dt><dd>' + splitBases(doc.base).length + ' ファイル(<a href="#bases">一覧</a>)</dd></div><div><dt>テスト環境</dt><dd>' + (doc.env ? esc(doc.env) : '<span class="sub">実施するときに書く</span>') + '</dd></div><div><dt>テストケース</dt><dd>' + doc.cases.length + ' 件</dd></div><div><dt>結果</dt><dd>' + (Object.entries(counts).map(([k, v]) => '<span class="pill r-' + esc(k) + '">' + esc(k) + ' ' + v + '</span>').join(' ') || '—') + '</dd></div></dl>'
    + '\n<section class="box0"><div class="scroll"><table class="tbl"><thead><tr><th>ID</th><th>確かめること</th><th>テスト技法</th><th>結果</th></tr></thead><tbody>' + list + '</tbody></table></div></section>\n' + cards + '\n</div>';
}

function renderCoverage(doc) {
  const S = doc.stage;
  const cov = doc.tables['網羅'].rows;
  const trace = doc.tables['仕様のトレーサビリティ'];
  const techs = doc.tables['経験ベースの技法の選定'];
  const kinds = [...KINDS, ...new Set(cov.map(r => r[1]).filter(k => !KINDS.includes(k)))];
  const byKind = kinds.map(k => [k, cov.filter(r => r[1] === k)]).filter(([, rs]) => rs.length);
  const ok = cov.filter(r => r[3] === '○').length;
  const used = TECHS.filter((t, j) => techs && techs.rows.some(r => /^使った/.test(r[j + 1])));
  const card = (label, big, unit, text) => '<div class="box"><div class="lbl">' + label + '</div><div class="big">' + big + ' <span>' + unit + '</span></div><div>' + text + '</div></div>';
  const covHtml = byKind.length ? '<div class="scroll"><table class="mx"><thead><tr><th>種類</th><th>確かめるべきもの</th><th>テストケース</th><th>網羅</th><th>確かめていない理由</th></tr></thead><tbody>' + byKind.map(([k, rs]) => rs.map((r, j) => '<tr>' + (j === 0 ? '<th rowspan="' + rs.length + '">' + esc(k) + '</th>' : '') + '<td>' + R(r[0]) + '</td><td>' + R(r[2]) + '</td><td class="' + (r[3] === '○' ? 'covered' : 'nospec') + '">' + esc(r[3]) + '</td><td>' + R(r[4]) + '</td></tr>').join('')).join('') + '</tbody></table></div>' : '<p class="sub">網羅の行はない。</p>';
  const techHtml = techs && techs.rows.length ? '<div class="scroll"><table class="mx wide"><thead><tr>' + techs.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + techs.rows.map(r => '<tr><th>' + esc(r[0]) + '</th>' + r.slice(1).map(c => { const m = c.match(/^(使った|見送った):\s*(.*)$/); return '<td class="' + (m && m[1] === '使った' ? 'use' : 'skip') + '">' + (m ? '<b>' + m[1] + '</b>: ' + R(m[2]) : R(c)) + '</td>'; }).join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="sub">技法の選定の行はない。</p>';
  const read = doc.read.map(t => simple(t, 'なし')).join('');
  return '<div class="view" id="coverage-' + esc(S) + '" hidden><div><h1>' + esc(S) + 'の経験ベースのテストの網羅表</h1><p class="sub">経験ベースの技法(エラー推測、チェックリストベースのテスト、探索的テスト)で確かめるべきものの全部を並べ、テストケースにしたもの、見送ったものと理由を示す。</p></div>'
    + '\n<div class="grid3">' + card('1. 網羅', ok, '/ ' + cov.length + ' 行を確かめた', byKind.map(([k, rs]) => esc(k) + ' ' + rs.length).join('、') || '—') + card('2. 経験ベースの技法', used.length, '/ ' + TECHS.length + ' 技法を使った', esc(used.join('、') || 'なし')) + card('3. 仕様', trace ? trace.rows.length : 0, '行を見た', 'テストベース ' + splitBases(doc.base).length + ' ファイル') + '</div>'
    + '\n<section><h2>1. 網羅</h2>' + covHtml + '</section>\n<section><h2>2. 経験ベースの技法の選定</h2>' + techHtml + '</section>'
    + '\n<section><h2>3. 仕様のトレーサビリティ</h2>' + simple(trace, 'この md は節「仕様のトレーサビリティ」の行を持たない。', true) + '</section>'
    + '\n<section><h2>4. 仮に決めた点、足りない箇所、テストしない範囲、読んだ範囲</h2><h3>仮に決めた点</h3>' + simple(doc.tables['仮に決めた点'], 'なし') + '<h3>足りない箇所</h3>' + simple(doc.tables['足りない箇所'], 'なし') + '<h3>テストしない範囲</h3>' + simple(doc.tables['テストしない範囲'], 'なし') + '<h3>読んだ範囲</h3>' + (read || '<p class="sub">なし</p>') + '</section>\n</div>';
}

const STYLE = ":root{--bg:#f5f6f8;--card:#fff;--fg:#1c2430;--muted:#566273;--faint:#8a94a3;--line:#d9dee6;--head:#eef1f5;--accent:#2f5d8a;--accent-bg:#e3ecf6;--ok:#1d7a4a;--ok-bg:#e2f3ea;--warn:#7a4f00;--warn-bg:#fbf0d9;--warn-bg2:#fdf6e7;--ng:#b3261e;--off-bg:#f0f1f4}\n @media (prefers-color-scheme: dark){:root:not([data-theme=\"light\"]){--bg:#15181d;--card:#1d2127;--fg:#e4e7ec;--muted:#a3acb8;--faint:#7c8694;--line:#343a44;--head:#252a32;--accent:#8db4e2;--accent-bg:#22324a;--ok:#6fd19a;--ok-bg:#1c3328;--warn:#f0c46b;--warn-bg:#3a3018;--warn-bg2:#2f2915;--ng:#ff8a80;--off-bg:#22262d;color-scheme:dark}}\n:root[data-theme=\"dark\"]{--bg:#15181d;--card:#1d2127;--fg:#e4e7ec;--muted:#a3acb8;--faint:#7c8694;--line:#343a44;--head:#252a32;--accent:#8db4e2;--accent-bg:#22324a;--ok:#6fd19a;--ok-bg:#1c3328;--warn:#f0c46b;--warn-bg:#3a3018;--warn-bg2:#2f2915;--ng:#ff8a80;--off-bg:#22262d;color-scheme:dark}\n*{box-sizing:border-box}\nbody{margin:0;background:var(--bg);color:var(--fg);font:15px/1.7 \"Hiragino Sans\",\"Hiragino Kaku Gothic ProN\",\"Noto Sans JP\",\"Yu Gothic\",Meiryo,sans-serif}\na{color:var(--accent)}\n.page{max-width:1180px;margin:0 auto;padding:24px max(16px,env(safe-area-inset-right,0px)) 64px max(16px,env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:20px}\n.view{display:flex;flex-direction:column;gap:20px}.view[hidden]{display:none}\n.topnav{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between}\n.topnav nav{display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card)}\n.topnav a{padding:6px 16px;color:var(--muted);text-decoration:none}.topnav a.on{background:var(--accent);color:#fff;font-weight:500}\nh1{margin:0;font-size:28px;line-height:1.3}h2{margin:0 0 8px;font-size:20px}h3{margin:12px 0 6px;font-size:15px}\n.sub{color:var(--muted);font-size:14px}.small{font-size:12px}.faint{color:var(--faint)}.dim{color:var(--muted)}.b{font-weight:700;margin-bottom:4px}\n.lbl{font-size:12px;color:var(--muted);letter-spacing:.04em}.lbl.warn{color:var(--warn);font-weight:500}\n.mono{font-family:ui-monospace,\"SF Mono\",Menlo,monospace;font-size:13px;white-space:nowrap}\n.box,.box0,.card,.st{background:var(--card);border:1px solid var(--line);border-radius:8px}.box{padding:14px 18px}.box0,.card,.st{overflow:hidden}\n.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 28px}.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 24px}\n.read ol{margin:0;padding-left:1.4em;font-size:14px}.legend{display:flex;flex-direction:column;gap:6px}\n.role{font-size:12px;font-weight:500;color:var(--accent);background:var(--accent-bg);border-radius:4px;padding:1px 8px;white-space:nowrap}\n.tmp{font-family:ui-monospace,Menlo,monospace;font-size:12px;background:var(--warn-bg);color:var(--warn);border-radius:4px;padding:0 4px;white-space:nowrap}\n.off{font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:0 4px;margin-right:4px;white-space:nowrap}\n.pill{display:inline-block;font-size:12px;font-weight:500;padding:1px 10px;border-radius:999px;background:var(--head);color:var(--muted);white-space:nowrap}\n.pill.r-合格{background:var(--ok-bg);color:var(--ok)}.pill.r-不合格{background:var(--warn-bg);color:var(--ng)}\n.facts{margin:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:8px;overflow:hidden}\n.facts>div{background:var(--card);padding:10px 16px}.facts dt,dl dt{font-size:12px;color:var(--muted)}dl dd{margin:2px 0 0}\n.scroll{overflow-x:auto}\n.tbl{width:100%;border-collapse:collapse;font-size:14px}.tbl th{font-size:12px;font-weight:500;color:var(--muted);text-align:left;background:var(--head);padding:8px 14px;border-bottom:1px solid var(--line)}.tbl td{padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:top}\n.card header{display:flex;gap:12px;align-items:baseline;padding:14px 20px;border-bottom:1px solid var(--line)}.card h3{margin:0;font-size:17px;flex:1}\n.card>dl{margin:0;padding:14px 20px}.span2{grid-column:span 2}\n.tmpbox{background:var(--warn-bg2);border-top:1px solid var(--line);padding:12px 20px;font-size:14px}.tmpbox ul{margin:4px 0 0;padding-left:1.2em}\n.res{border-top:1px dashed var(--line);font-size:14px}\n.st-head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;padding:12px 18px;border-bottom:1px solid var(--line)}.st-head h2{margin:0;font-size:16px}\n.st-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--line)}.st-cell{background:var(--card);padding:12px 18px;display:flex;flex-direction:column;gap:4px;min-width:0;font-size:14px}\n.st-foot{padding:10px 18px;border-top:1px solid var(--line);font-size:13px;color:var(--muted)}\n.num{font-size:24px;font-weight:700;line-height:1.2}.num small{font-size:14px;font-weight:400;color:var(--muted)}.gone{color:var(--ok)}.new{color:var(--ng)}\n.note{font-size:12px;color:var(--muted)}\n.who{width:100%;border-collapse:collapse;font-size:13px}.who td{padding:2px 0;border-bottom:1px dashed var(--line)}.who td:last-child{text-align:right}\n.big{font-size:26px;font-weight:700}.big span{font-size:15px;font-weight:400;color:var(--muted)}\n.mx{border-collapse:collapse;font-size:13.5px;background:var(--card);width:100%}.mx.wide{min-width:1000px}\n.mx th,.mx td{border:1px solid var(--line);padding:7px 10px;vertical-align:top;text-align:left}.mx thead th{background:var(--head);font-size:12px;font-weight:500;color:var(--muted)}\n.ln{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:var(--muted);text-align:right}.src{font-family:ui-monospace,Menlo,monospace;font-size:12.5px}\n.k-rule{color:var(--ok);font-weight:500}.k-other{color:var(--accent)}.k-none{color:var(--faint)}\n.covered,.use{background:var(--ok-bg)}.nospec{background:var(--warn-bg);color:var(--warn)}.skip{color:var(--muted)}.offc{background:var(--off-bg);color:var(--faint)}\n.miss{color:var(--ng);font-weight:500}\n @media (max-width:760px){.grid3,.grid4,.facts,.st-row{grid-template-columns:1fr}.span2{grid-column:auto}}";
const CSS_EXTRA = '\n.page,.page *{overflow-wrap:anywhere}\n.pill,.mono,.tmp,.off,.role{white-space:normal}\n.topnav nav{flex-wrap:wrap}.topnav a{white-space:nowrap}\n.bases summary{cursor:pointer}.bases ul{margin:6px 0 0;padding-left:1.2em;max-height:16em;overflow:auto;font-family:ui-monospace,Menlo,monospace;font-size:12.5px}\n.mx tbody th{text-align:left;font-weight:500;background:var(--head)}\n @media (max-width:760px){.topnav{flex-direction:column}.topnav a{flex:1 1 auto;text-align:center;padding:6px 8px;font-size:13px}h1{font-size:24px}}';
const CLIENT = "var S=%STAGE%;function show(){var h=decodeURIComponent(location.hash.slice(1));var v='spec',t=null;if(h==='coverage'||h==='coverage-'+S)v='coverage';else if(h==='bases'){document.getElementById('bases').open=true;t='bases';}else if(h.indexOf(S+'-tc-')===0)t=h;document.querySelectorAll('.view').forEach(function(e){e.hidden=e.id!==v+'-'+S;});document.querySelectorAll('[data-v]').forEach(function(a){a.classList.toggle('on',a.dataset.v===v);});var e=t&&document.getElementById(t);if(e)e.scrollIntoView();else window.scrollTo(0,0);}window.addEventListener('hashchange',show);show();";

function renderPage(doc) {
  STAGE = doc.stage;
  CUR_IDS = new Set(doc.cases.map(c => c.id));
  const bases = splitBases(doc.base);
  const summary = { stage: doc.stage, file: doc.file, cases: doc.cases.length, coverage: doc.tables['網羅'].rows.length, ids: doc.cases.map(c => c.id) };
  const json = v => JSON.stringify(v).replace(/</g, '\\u003c');
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(doc.stage) + 'の経験ベースのテスト仕様書</title>\n<style>\n' + STYLE + CSS_EXTRA + '\n</style></head><body>\n<div class="page">'
    + '\n<div class="topnav"><nav aria-label="画面"><a href="#spec-' + esc(doc.stage) + '" data-v="spec">経験ベースのテスト仕様書</a><a href="#coverage-' + esc(doc.stage) + '" data-v="coverage">網羅表</a></nav></div>'
    + '\n<details class="bases box" id="bases"><summary><b>テストベース ' + bases.length + ' ファイル</b> <span class="sub">(押すと一覧を開く)</span></summary><ul>' + bases.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul></details>'
    + '\n' + renderSpec(doc) + '\n' + renderCoverage(doc) + '\n</div>\n<script id="summary" type="application/json">' + json(summary) + '</script>\n<script>' + CLIENT.replace('%STAGE%', json(doc.stage)) + '</script></body></html>\n';
}

const args = process.argv.slice(2);
if (args.length !== 1) { process.stderr.write('使い方: node render-html.js <テストケースの md のパス>\n'); process.exit(2); }
const mdPath = args[0];
if (!NAME_RE.test(path.basename(mdPath))) fail(mdPath + ' の名前が「テストケース-<工程>-経験ベース.md」か「テストケース-<工程>-経験ベース-<番号>.md」の形でない');
const out = mdPath.replace(/\.md$/, '.html');
const doc = parseMd(mdPath);
try { fs.writeFileSync(out, renderPage(doc)); } catch (e) { fail(out + ' を書けない(' + e.code + ')'); }
process.stdout.write('書いた: ' + out + '(' + doc.stage + ' ' + doc.cases.length + ' 件。網羅 ' + doc.tables['網羅'].rows.length + ' 行)\n');
